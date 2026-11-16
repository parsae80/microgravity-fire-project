from __future__ import annotations

import asyncio
import json
import re
import uuid
from collections.abc import AsyncIterator
from typing import Any

from ai_engine.agents.prompts import RETRIEVAL_GUIDANCE, SYSTEM_PROMPT, VERIFICATION_GUIDANCE
from ai_engine.agents.router import route_question
from ai_engine.agents.tool_registry import build_tool_registry
from ai_engine.agents.workflows import build_workflow
from ai_engine.llm.config import LLMConfig
from ai_engine.llm.provider import LLMProvider
from ai_engine.rag.interface import ScientificRetriever
from ai_engine.schemas.agent import AgentRequest, AgentResponse, ToolEvent
from ai_engine.schemas.evidence import EvidenceRecord, VerificationResult


def _content_text(message: Any) -> str:
    content = getattr(message, "content", "")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(str(part.get("text", "")) for part in content if isinstance(part, dict))
    return str(content)


def _parse_json(content: Any) -> Any:
    if isinstance(content, str):
        try:
            return json.loads(content)
        except (ValueError, TypeError):
            return None
    return content


def _cite_urls(answer: str, evidence: list[EvidenceRecord]) -> str:
    """Replace each cited source file name with the `url:` written in that file, if it has one.

    The model cites short file names, which it copies reliably; readers see the source URL.
    """
    urls = {e.source_id: e.provenance["url"] for e in evidence if e.provenance.get("url")}
    for source_id, url in sorted(urls.items(), key=lambda item: -len(item[0])):
        answer = answer.replace(source_id, url)
    return answer


class AgentOrchestrator:
    """Single research agent with deterministic routing and typed tool outputs."""

    def __init__(self, config: LLMConfig | None = None, retriever: ScientificRetriever | None = None,
                 services: dict[str, Any] | None = None, model: Any = None, checkpointer: Any = None):
        self.config = config or LLMConfig.from_env()
        self.provider = LLMProvider(self.config)
        self.retriever = retriever
        self.services = services or {}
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
        if self.model_override is None:
            self.provider.validate(require_tools=True)
            model = self.provider.as_langchain_model()
        else:
            model = self.model_override
        tools = [t for t in build_tool_registry(self.retriever, self.services) if t.name in selected_names]
        system = "\n\n".join((SYSTEM_PROMPT, RETRIEVAL_GUIDANCE, VERIFICATION_GUIDANCE))
        return create_agent(model=model, tools=tools, system_prompt=system)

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
                metadata={"provider": self.config.provider, "model": self.config.model},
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
                    yield {"event": "tool_start", "tool": name, "input": event.get("data", {}).get("input", {})}
                elif event.get("event") == "on_tool_end":
                    yield {"event": "tool_end", "tool": name, "output": event.get("data", {}).get("output")}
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
        if not evidence or not has_source:
            verification = VerificationResult(
                passed=False, status="insufficient_evidence", checked_claims=0,
                notes=["No research source was retrieved, so this answer is not grounded in the documents."],
            )
            # The model's draft is still returned; the verification status marks it as unverified.
        else:
            tool_text = json.dumps([e.output for e in events], ensure_ascii=False)
            numeric_claims = [n for n in re.findall(r"(?<![\w.])\d+(?:\.\d+)?", answer)
                              if n not in tool_text]
            # Simple file-level citation: the answer must name at least one retrieved source file.
            source_ids = {item.source_id for item in evidence if not item.is_mock}
            cited = [source_id for source_id in source_ids if source_id in answer]
            if numeric_claims or not cited:
                verification = VerificationResult(
                    passed=False, status="unsupported", checked_claims=1,
                    unsupported_claims=([f"numbers not found in the sources: {', '.join(sorted(set(numeric_claims)))}"]
                                        if numeric_claims else []) +
                                       ([] if cited else ["answer does not cite a retrieved source file"]),
                    notes=["Not verified: the answer failed the grounding checks. Check it against the sources."],
                )
                # The model's draft is still returned; the verification status marks it as unverified.
            else:
                verification = VerificationResult(
                    passed=True, status="source_presence_checked", checked_claims=0,
                    notes=["Source presence checked; this does not guarantee scientific correctness."],
                )
        # Runs after verification, which checks the file names the model cited.
        answer = _cite_urls(answer, evidence)
        return AgentResponse(conversation_id=conversation_id, answer=answer, intent=intent, evidence=evidence,
                             verification=verification, tool_events=events, errors=errors,
                             metadata={"provider": self.config.provider, "model": self.config.model,
                                       "mock_evidence_present": any(e.is_mock for e in evidence)})
