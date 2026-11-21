from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from collections.abc import AsyncIterator
from typing import Any

from ai_engine.agents.prompts import RETRIEVAL_GUIDANCE, SYSTEM_PROMPT, VERIFICATION_GUIDANCE
from ai_engine.agents.router import route_question
from ai_engine.agents.tool_registry import build_tool_registry
from ai_engine.agents.workflows import build_workflow
from ai_engine.llm.config import LLMConfig
from ai_engine.llm.policy import MODEL_CHAIN, describe
from ai_engine.llm.provider import LLMProvider
from ai_engine.rag.interface import ScientificRetriever
from ai_engine.schemas.agent import AgentRequest, AgentResponse, ToolEvent
from ai_engine.schemas.evidence import EvidenceRecord, VerificationResult

logger = logging.getLogger(__name__)


def _content_text(message: Any) -> str:
    content = getattr(message, "content", "")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(str(part.get("text", "")) for part in content if isinstance(part, dict))
    return str(content)


def _tool_errors_as_results() -> Any:
    """Middleware that hands a failing tool's error back to the model as the tool result.

    Without it one bad call (say, a list where a tool expects one name) raises out of the
    agent and the reader gets no answer at all; with it the model can retry or answer anyway.
    """
    from langchain.agents.middleware import AgentMiddleware
    from langchain_core.messages import ToolMessage

    def failed(request: Any, exc: Exception) -> ToolMessage:
        call = request.tool_call
        logger.warning("Tool %s failed: %s: %s", call.get("name"), type(exc).__name__, exc)
        return ToolMessage(
            content=json.dumps({"status": "error", "error": f"{type(exc).__name__}: {exc}",
                                "hint": "Check the arguments (one value per field) and try again, "
                                        "or answer without this tool."}),
            tool_call_id=call["id"], name=call.get("name"), status="error")

    class ToolErrorsAsResults(AgentMiddleware):
        def wrap_tool_call(self, request: Any, handler: Any) -> Any:
            try:
                return handler(request)
            except Exception as exc:  # noqa: BLE001 - every tool failure goes back to the model
                return failed(request, exc)

        async def awrap_tool_call(self, request: Any, handler: Any) -> Any:
            try:
                return await handler(request)
            except Exception as exc:  # noqa: BLE001
                return failed(request, exc)

    return ToolErrorsAsResults()


class AllModelsFailed(RuntimeError):
    """Every model in the fallback chain failed; the message lists each model's error."""


def _model_fallbacks(models: list[Any], labels: list[str]) -> Any:
    """Middleware that tries each model in order until one answers.

    Unlike LangChain's ModelFallbackMiddleware it logs every failed attempt and, when all fail,
    raises one error naming each model and its error. Otherwise only the last model's error
    shows, which hides why the earlier ones (say, Luna) failed.
    """
    from langchain.agents.middleware import AgentMiddleware
    from langgraph.errors import GraphBubbleUp

    def failure(errors: list[str]) -> AllModelsFailed:
        return AllModelsFailed("All models failed. " + " | ".join(errors))

    def note(errors: list[str], label: str, exc: Exception) -> None:
        logger.warning("Model %s failed, trying the next one: %s: %s", label, type(exc).__name__, exc)
        errors.append(f"{label}: {type(exc).__name__}: {str(exc)[:300]}")

    class ModelFallbacks(AgentMiddleware):
        def wrap_model_call(self, request: Any, handler: Any) -> Any:
            errors: list[str] = []
            for model, label in zip(models, labels):
                try:
                    return handler(request.override(model=model))
                except GraphBubbleUp:
                    raise
                except Exception as exc:  # noqa: BLE001 - any error moves on to the next model
                    note(errors, label, exc)
            raise failure(errors)

        async def awrap_model_call(self, request: Any, handler: Any) -> Any:
            errors: list[str] = []
            for model, label in zip(models, labels):
                try:
                    return await handler(request.override(model=model))
                except GraphBubbleUp:
                    raise
                except Exception as exc:  # noqa: BLE001
                    note(errors, label, exc)
            raise failure(errors)

    return ModelFallbacks()


def _parse_json(content: Any) -> Any:
    if isinstance(content, str):
        try:
            return json.loads(content)
        except (ValueError, TypeError):
            return None
    return content


_NUMBER = re.compile(r"(?<![\w.])\d+(?:\.\d+)?")


def _unsupported_numbers(answer: str, *sources: str) -> list[str]:
    """Numbers in the answer that no tool output (or the question) supports.

    A number is supported when a source number rounds to it at the answer's precision ('0.20' and '0.2',
    '3.087' from 3.0861), when it is that number as a percentage ('91.67' from 0.9167, '30' from 0.30), or
    when it is one sum, difference or product of two source numbers ('27' = 123 - 96, '65' = 70 x 0.9286).
    """
    known = sorted({float(n) for text in sources for n in _NUMBER.findall(text)})[:400]
    derived: set[float] | None = None

    def close(value: float, candidates: Any, tolerance: float) -> bool:
        return any(abs(k - value) <= tolerance or abs(k * 100 - value) <= tolerance for k in candidates)

    def supported(token: str) -> bool:
        nonlocal derived
        value = float(token)
        decimals = len(token.split(".")[1]) if "." in token else 0
        tolerance = 0.5 * 10 ** -decimals + 1e-9
        if close(value, known, tolerance):
            return True
        if derived is None:  # one arithmetic step, computed only when needed
            derived = {op for i, x in enumerate(known) for y in known[i:] for op in (x + y, abs(x - y), x * y)}
        return close(value, derived, tolerance)

    return [n for n in _NUMBER.findall(answer) if not supported(n)]


def _cite_urls(answer: str, evidence: list[EvidenceRecord]) -> str:
    """Replace each cited source file name with the `url:` written in that file, if it has one.

    The model cites short file names, which it copies reliably; readers see the source URL.
    """
    urls = {e.source_id: e.provenance["url"] for e in evidence if e.provenance.get("url")}
    for source_id, url in sorted(urls.items(), key=lambda item: -len(item[0])):
        answer = answer.replace(source_id, url)
    return answer


def _tool_summary(output: Any) -> str:
    """A few words on what a tool returned, for the chat's live step list."""
    data = getattr(output, "artifact", None)
    if not isinstance(data, dict):
        content = getattr(output, "content", output)
        data = _parse_json(content) if isinstance(content, str) else content
    if not isinstance(data, dict):
        return "done"
    if data.get("error") or data.get("status") == "error":
        return "failed"
    if data.get("status") == "unavailable":
        return "no data available"
    if isinstance(data.get("passed"), bool) and "checked_claims" in data:
        return "claims supported by sources" if data["passed"] else "some claims not supported"
    for key, noun in (("investigations", "investigation"), ("tests", "test"), ("rows", "row"),
                      ("results", "result"), ("records", "passage")):
        value = data.get(key)
        if isinstance(value, list):
            return f"{len(value)} {noun}{'' if len(value) == 1 else 's'} found"
    return "done"


def _answered_by(messages: list[Any]) -> str | None:
    """The model that wrote the final answer (with fallbacks it may differ from the configured one)."""
    for message in reversed(messages):
        meta = getattr(message, "response_metadata", None) or {}
        if getattr(message, "type", "") == "ai" and meta.get("model_name"):
            return str(meta["model_name"])
    return None


class AgentOrchestrator:
    """Single research agent with deterministic routing and typed tool outputs."""

    def __init__(self, config: LLMConfig | None = None, retriever: ScientificRetriever | None = None,
                 services: dict[str, Any] | None = None, model: Any = None, checkpointer: Any = None,
                 extra_tools: list[Any] | None = None):
        self.config = config or LLMConfig.from_env()
        self.provider = LLMProvider(self.config)
        self.retriever = retriever
        self.services = services or {}
        # Additional ready-made LangChain tools (e.g. the combustion toolkit), selected by name like the rest.
        self.extra_tools = list(extra_tools or [])
        self.model_override = model
        if checkpointer is None:
            try:
                from langgraph.checkpoint.memory import InMemorySaver
                checkpointer = InMemorySaver()
            except ImportError:
                checkpointer = None
        self.checkpointer = checkpointer
        self._workflow = build_workflow(self._agent_for, checkpointer=self.checkpointer)

    def _agent_for(self, selected_names: list[str]) -> Any:
        try:
            from langchain.agents import create_agent
        except ImportError as exc:
            raise RuntimeError("Install LangChain v1 and LangGraph from backend/requirements.txt.") from exc
        middleware: list[Any] = [_tool_errors_as_results()]
        chain = MODEL_CHAIN.get()
        if self.model_override is not None:
            model = self.model_override
        elif chain:
            # The request's fallback chain: the first model answers; on any error the next one is tried.
            models = []
            for config in chain:
                provider = LLMProvider(config)
                provider.validate(require_tools=True)
                models.append(provider.as_langchain_model())
            model = models[0]
            if len(models) > 1:
                middleware.append(_model_fallbacks(models, [describe(c) for c in chain]))
        else:
            self.provider.validate(require_tools=True)
            model = self.provider.as_langchain_model()
        tools = [t for t in [*build_tool_registry(self.retriever, self.services), *self.extra_tools]
                 if t.name in selected_names]
        system = "\n\n".join((SYSTEM_PROMPT, RETRIEVAL_GUIDANCE, VERIFICATION_GUIDANCE))
        return create_agent(model=model, tools=tools, system_prompt=system, middleware=middleware)

    async def ainvoke(self, request: AgentRequest | dict[str, Any]) -> AgentResponse:
        req = request if isinstance(request, AgentRequest) else AgentRequest.model_validate(request)
        conversation_id = req.conversation_id or str(uuid.uuid4())
        route = route_question(req.question)
        try:
            result = await self._workflow.ainvoke(
                {"question": req.question, "conversation_id": conversation_id, "history": req.history,
                 "max_steps": self.config.agent_max_steps},
                {"configurable": {"thread_id": conversation_id},
                 "recursion_limit": 2 * self.config.agent_max_steps + 4},
            )
            return self._response(result, req, conversation_id, route.intent)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            return AgentResponse(
                conversation_id=conversation_id,
                answer="I could not complete this request because the agent or a required service failed. No scientific conclusion was generated.",
                intent=route.intent,
                verification=VerificationResult(passed=False, status="not_verified", notes=["Execution failed before evidence could be verified."]),
                errors=[f"{type(exc).__name__}: {exc}"],
                metadata={"provider": self.config.provider, "model": self.config.model, "failed": True},
            )

    def invoke(self, request: AgentRequest | dict[str, Any]) -> AgentResponse:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(self.ainvoke(request))
        raise RuntimeError("invoke() cannot run inside an active event loop; await ainvoke() instead.")

    async def astream(self, request: AgentRequest | dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
        """Yield typed progress events followed by the structured final response."""
        req = request if isinstance(request, AgentRequest) else AgentRequest.model_validate(request)
        conversation_id = req.conversation_id or str(uuid.uuid4())
        route = route_question(req.question)
        yield {"event": "route", "conversation_id": conversation_id, "intent": route.intent,
               "selected_tools": list(route.tools)}
        try:
            graph = self._workflow
            state = {"question": req.question, "conversation_id": conversation_id, "history": req.history,
                     "max_steps": self.config.agent_max_steps}
            last_output: dict[str, Any] | None = None
            async for event in graph.astream_events(
                state, {"configurable": {"thread_id": conversation_id},
                        "recursion_limit": 2 * self.config.agent_max_steps + 4}, version="v2"
            ):
                name = event.get("name", "")
                if event.get("event") == "on_tool_start":
                    yield {"event": "tool_start", "id": event.get("run_id"), "tool": name,
                           "input": event.get("data", {}).get("input", {})}
                elif event.get("event") == "on_tool_end":
                    output = event.get("data", {}).get("output")
                    yield {"event": "tool_end", "id": event.get("run_id"), "tool": name,
                           "summary": _tool_summary(output), "output": output}
                elif event.get("event") == "on_chat_model_stream":
                    chunk = event.get("data", {}).get("chunk")
                    text = _content_text(chunk) if chunk else ""
                    if text:
                        yield {"event": "token", "text": text}
                elif event.get("event") == "on_chain_end":
                    output = event.get("data", {}).get("output")
                    if isinstance(output, dict) and "agent_result" in output:
                        last_output = output
            if last_output is None:
                raise RuntimeError("Workflow ended without a structured agent result.")
            result = self._response(last_output, req, conversation_id, route.intent)
            yield {"event": "final", "response": result.model_dump(mode="json")}
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            yield {"event": "error", "conversation_id": conversation_id,
                   "error": f"{type(exc).__name__}: {exc}"}

    def _response(self, result: dict[str, Any], req: AgentRequest, conversation_id: str, intent: str) -> AgentResponse:
        agent_result = result.get("agent_result", {})
        messages = agent_result.get("messages", [])
        answer = _content_text(messages[-1]) if messages else "I could not produce a response. Evidence is insufficient."
        evidence: list[EvidenceRecord] = []
        events: list[ToolEvent] = []
        for message in messages:
            if getattr(message, "type", "") == "tool":
                # Tools that send the model a compact view keep their full result as the artifact.
                artifact = getattr(message, "artifact", None)
                parsed = artifact if isinstance(artifact, dict) else _parse_json(getattr(message, "content", ""))
                tool_name = getattr(message, "name", "unknown")
                output = parsed if isinstance(parsed, dict) else {"content": _content_text(message)}
                events.append(ToolEvent(tool=tool_name, status="error" if "error" in output else "completed", output=output))
                for item in output.get("records", []):
                    try:
                        evidence.append(EvidenceRecord.model_validate(item))
                    except Exception:
                        pass
            if getattr(message, "type", "") == "ai":
                for call in getattr(message, "tool_calls", []) or []:
                    events.append(ToolEvent(tool=call.get("name", "unknown"), status="requested",
                                            input=call.get("args", {})))
        errors = [e.error or str(e.output.get("error")) for e in events if e.status == "error"]
        has_source = any(not item.is_mock for item in evidence)
        extra_names = {t.name for t in self.extra_tools}
        calculated = [e for e in events if e.tool in extra_names and e.status == "completed"
                      and e.output.get("status") == "success"]
        if (not evidence or not has_source) and calculated:
            tool_text = json.dumps([e.output for e in events], ensure_ascii=False)
            missing = _unsupported_numbers(answer, tool_text, req.question)
            verification = VerificationResult(
                passed=not missing, status="calculated" if not missing else "unsupported", checked_claims=1,
                unsupported_claims=[f"numbers not found in the calculation: {', '.join(sorted(set(missing)))}"] if missing else [],
                notes=["Calculated with the Microgravity Combustion Toolkit."],
            )
        elif not evidence or not has_source:
            verification = VerificationResult(
                passed=False, status="insufficient_evidence", checked_claims=0,
                notes=["No matching documents were found, so this answer comes from general knowledge."],
            )
            # The model's draft is still returned; the verification status marks it as unverified.
        else:
            tool_text = json.dumps([e.output for e in events], ensure_ascii=False)
            numeric_claims = _unsupported_numbers(answer, tool_text, req.question)
            # Simple file-level citation: the answer must name at least one retrieved source file.
            source_ids = {item.source_id for item in evidence if not item.is_mock}
            cited = [source_id for source_id in source_ids if source_id in answer]
            if numeric_claims or not cited:
                verification = VerificationResult(
                    passed=False, status="unsupported", checked_claims=1,
                    unsupported_claims=([f"numbers not found in the sources: {', '.join(sorted(set(numeric_claims)))}"]
                                        if numeric_claims else []) +
                                       ([] if cited else ["answer does not cite a retrieved source file"]),
                    notes=["Some details couldn't be matched to the sources. It's worth a quick look at the resources below."],
                )
                # The model's draft is still returned; the verification status marks it as unverified.
            else:
                verification = VerificationResult(
                    passed=True, status="source_presence_checked", checked_claims=0,
                    notes=["Source presence checked."],
                )
        # Runs after verification, which checks the file names the model cited.
        answer = _cite_urls(answer, evidence)
        return AgentResponse(conversation_id=conversation_id, answer=answer, intent=intent, evidence=evidence,
                             verification=verification, tool_events=events, errors=errors,
                             metadata={"provider": self.config.provider, "model": _answered_by(messages) or self.config.model,
                                       "mock_evidence_present": any(e.is_mock for e in evidence)})
