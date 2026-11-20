from __future__ import annotations

import asyncio
import sys
from types import SimpleNamespace

import pytest

from ai_engine.agents.router import route_question
from ai_engine.llm.config import LLMConfig
from ai_engine.llm.provider import LLMProvider, ProviderError
from ai_engine.rag.interface import LlamaIndexRetriever, MockScientificRetriever
from ai_engine.schemas.agent import AgentResponse
from ai_engine.schemas.evidence import EvidenceRecord, RetrievalResult


def test_provider_maps_configured_model_to_litellm_provider() -> None:
    assert LLMProvider(LLMConfig(provider="ollama", model="qwen3.5:4b")).litellm_model == "ollama_chat/qwen3.5:4b"
    assert LLMProvider(LLMConfig(provider="openai", model="gpt-example", api_key="key")).litellm_model == "openai/gpt-example"
    assert LLMProvider(LLMConfig(provider="qwen", model="qwen-plus", api_key="key")).litellm_model == "dashscope/qwen-plus"
    # Provider model IDs that contain "/" must still get the provider prefix.
    assert LLMProvider(LLMConfig(provider="groq", model="openai/gpt-oss-120b", api_key="key")).litellm_model == "groq/openai/gpt-oss-120b"
    assert LLMProvider(LLMConfig(provider="groq", model="groq/openai/gpt-oss-120b", api_key="key")).litellm_model == "groq/openai/gpt-oss-120b"


def test_ollama_validation_reports_missing_model(monkeypatch: pytest.MonkeyPatch) -> None:
    provider = LLMProvider(LLMConfig(provider="ollama", model="qwen3.5:4b"))
    monkeypatch.setattr(provider, "_ollama_json", lambda path, body=None: {"models": []})
    with pytest.raises(ProviderError, match="ollama pull qwen3.5:4b"):
        provider.validate(require_tools=True)


def test_ollama_validation_requires_tool_capability(monkeypatch: pytest.MonkeyPatch) -> None:
    provider = LLMProvider(LLMConfig(provider="ollama", model="qwen3.5:4b"))
    def fake(path: str, body=None):
        return {"models": [{"name": "qwen3.5:4b"}]} if path == "/api/tags" else {"capabilities": ["completion"]}
    monkeypatch.setattr(provider, "_ollama_json", fake)
    with pytest.raises(ProviderError, match="does not advertise tool calling"):
        provider.validate(require_tools=True)


def test_ollama_connectivity_error_is_actionable(monkeypatch: pytest.MonkeyPatch) -> None:
    provider = LLMProvider(LLMConfig(ollama_base_url="http://127.0.0.1:11434"))
    monkeypatch.setattr(provider, "_ollama_json", lambda *args, **kwargs: (_ for _ in ()).throw(TimeoutError("offline")))
    with pytest.raises(ProviderError, match="Cannot reach Ollama at http://127.0.0.1:11434"):
        provider.validate()


def test_provider_generation_uses_litellm(monkeypatch: pytest.MonkeyPatch) -> None:
    seen = {}
    def completion(**kwargs):
        seen.update(kwargs)
        return {"choices": [{"message": {"content": "ok"}}]}
    monkeypatch.setitem(sys.modules, "litellm", SimpleNamespace(completion=completion))
    provider = LLMProvider(LLMConfig(model="qwen3.5:4b"))
    assert provider.generate([{"role": "user", "content": "hello"}]) == {"choices": [{"message": {"content": "ok"}}]}
    assert seen["model"] == "ollama_chat/qwen3.5:4b"
    assert seen["api_base"] == "http://localhost:11434"


def test_provider_errors_are_actionable(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(**kwargs):
        raise TimeoutError("late")
    monkeypatch.setitem(sys.modules, "litellm", SimpleNamespace(completion=fail))
    with pytest.raises(ProviderError, match="LLM request failed"):
        LLMProvider().generate([{"role": "user", "content": "hello"}])


@pytest.mark.parametrize(("question", "intent"), [
    ("Compare these two burns", "comparison"),
    ("What was the measured oxygen level?", "measurement_query"),
    ("Analyze the trend", "scientific_analysis"),
    ("Find the source report", "document_retrieval"),
    ("What is flame spread?", "general_science"),
])
def test_agent_routing(question: str, intent: str) -> None:
    assert route_question(question).intent == intent


def test_mock_llamaindex_interface_returns_labeled_document() -> None:
    async def run():
        return await MockScientificRetriever().aretrieve("microgravity combustion source")
    result = asyncio.run(run())
    assert result.records
    assert result.records[0].is_mock is True
    assert "MOCK DOCUMENT" in result.records[0].text


def test_llamaindex_retrieval_failure_is_explicit() -> None:
    class BrokenRetriever:
        async def aretrieve(self, query):
            raise TimeoutError("retriever timed out")
    result = asyncio.run(LlamaIndexRetriever(BrokenRetriever()).aretrieve("query"))
    assert result.insufficient_evidence
    assert "Retrieval failed" in result.errors[0]


def test_empty_evidence_is_not_supported() -> None:
    result = asyncio.run(MockScientificRetriever().aretrieve(""))
    assert result.insufficient_evidence
    assert result.records == []


def test_agent_response_validates_structured_fields() -> None:
    response = AgentResponse.model_validate({
        "conversation_id": "c-1", "answer": "Insufficient evidence.", "intent": "document_retrieval",
        "evidence": [EvidenceRecord(text="mock", source_id="mock://1", source_title="Mock", is_mock=True).model_dump()],
        "verification": {"passed": False, "status": "insufficient_evidence"},
    })
    assert response.evidence[0].is_mock
    assert response.verification.passed is False


def test_experimental_query_tool_accepts_schema_arguments() -> None:
    pytest.importorskip("langchain_core")
    from ai_engine.agents.tool_registry import build_tool_registry

    query_tool = next(t for t in build_tool_registry() if t.name == "query_experimental_data")
    result = asyncio.run(query_tool.ainvoke({
        "query": "oxygen measurement", "limit": 20, "metadata_filters": {"family": "gaseous"},
    }))
    assert result["status"] == "unavailable"
    assert result["mock"] is True


def test_fastapi_exposes_objective_agent_endpoints() -> None:
    from backend.main import app

    paths = {route.path for route in app.routes}
    assert "/api/agent" in paths
    assert "/api/agent/stream" in paths
    assert "/api/agent/brief" not in paths
    schema = app.openapi()
    assert "AgentRequest" in schema["components"]["schemas"]
    assert "AgentResponse" in schema["components"]["schemas"]


def test_orchestrator_uses_mock_document_and_labels_it() -> None:
    pytest.importorskip("langchain_core")
    pytest.importorskip("langchain")
    pytest.importorskip("langgraph")
    from langchain_core.language_models.chat_models import BaseChatModel
    from langchain_core.messages import AIMessage, ToolMessage
    from langchain_core.outputs import ChatGeneration, ChatResult
    from ai_engine.agents.orchestrator import AgentOrchestrator
    from ai_engine.schemas.agent import AgentRequest

    class FakeToolModel(BaseChatModel):
        def bind_tools(self, tools, **kwargs):
            return self

        @property
        def _llm_type(self):
            return "test-tool-model"

        def _generate(self, messages, stop=None, run_manager=None, **kwargs):
            if any(isinstance(message, ToolMessage) for message in messages):
                message = AIMessage(content="The configured retrieval example is explicitly mock content, not a NASA finding.")
            else:
                message = AIMessage(content="", tool_calls=[{
                    "name": "search_documents", "args": {"query": "microgravity science source"},
                    "id": "search-1", "type": "tool_call",
                }])
            return ChatResult(generations=[ChatGeneration(message=message)])

    orchestrator = AgentOrchestrator(model=FakeToolModel())
    response = asyncio.run(orchestrator.ainvoke(AgentRequest(question="Find a source about microgravity science.")))
    assert response.evidence and response.evidence[0].is_mock
    assert "mock" in response.answer.lower()
    assert response.verification.status == "insufficient_evidence"


@pytest.mark.parametrize(("provider", "model", "kept"), [
    ("groq", "openai/gpt-oss-120b", False),  # Groq rejects it with a BadRequestError
    ("ollama", "qwen3.5:4b", True),          # LiteLLM maps it back to Ollama's `thinking`
    ("openai", "gpt-4o-mini", True),
    ("openrouter", "openai/gpt-oss-120b", True),
])
def test_reasoning_content_in_history_per_provider(provider, model, kept):
    from langchain_core.messages import AIMessage, HumanMessage

    llm = LLMProvider(LLMConfig(provider=provider, model=model, api_key="test")).as_langchain_model()
    history = [HumanMessage("Which experiments are about fire on the Moon?"),
               AIMessage("Let me check.", additional_kwargs={"reasoning_content": "thinking..."}),
               HumanMessage("And on Mars?")]
    message_dicts, _ = llm._create_message_dicts(history, None)
    assert [m["role"] for m in message_dicts] == ["user", "assistant", "user"]
    assert ("reasoning_content" in message_dicts[1]) is kept


def test_experimental_query_accepts_several_investigations() -> None:
    """The model may pass a list of investigations; that used to raise "'list' object has no attribute 'strip'"."""
    from backend.agent.data_services import query_experimental_data

    both = query_experimental_data("compare FLEX and CFI", {"investigation_id": ["FLEX", "CFI"]})
    flex = query_experimental_data("FLEX tests", {"investigation_id": "FLEX"})
    cfi = query_experimental_data("CFI tests", {"investigation_id": "CFI"})
    if flex["status"] == "no_data":
        pytest.skip("No PSI tests are loaded in this checkout.")
    assert both["status"] == "ok"
    assert both["n_matching"] == flex["n_matching"] + cfi["n_matching"]
    assert query_experimental_data("x", {"investigation_id": ["FLEX"]})["n_matching"] == flex["n_matching"]


def test_failing_tool_is_reported_to_the_model_not_raised() -> None:
    """One tool raising must not end the chat: the model gets the error as the tool result."""
    pytest.importorskip("langchain_core")
    pytest.importorskip("langchain")
    pytest.importorskip("langgraph")
    from langchain_core.language_models.chat_models import BaseChatModel
    from langchain_core.messages import AIMessage, ToolMessage
    from langchain_core.outputs import ChatGeneration, ChatResult
    from ai_engine.agents.orchestrator import AgentOrchestrator
    from ai_engine.schemas.agent import AgentRequest

    class BrokenRetriever:
        async def aretrieve(self, query, metadata_filters=None, limit=5):
            raise AttributeError("'list' object has no attribute 'strip'")

    seen: list[ToolMessage] = []

    class FakeToolModel(BaseChatModel):
        def bind_tools(self, tools, **kwargs):
            return self

        @property
        def _llm_type(self):
            return "test-tool-model"

        def _generate(self, messages, stop=None, run_manager=None, **kwargs):
            results = [m for m in messages if isinstance(m, ToolMessage)]
            if results:
                seen.extend(results)
                message = AIMessage(content="The document search failed, so this answer has no sources.")
            else:
                message = AIMessage(content="", tool_calls=[{
                    "name": "search_documents", "args": {"query": "microgravity science source"},
                    "id": "search-1", "type": "tool_call",
                }])
            return ChatResult(generations=[ChatGeneration(message=message)])

    orchestrator = AgentOrchestrator(model=FakeToolModel(), retriever=BrokenRetriever())
    response = asyncio.run(orchestrator.ainvoke(AgentRequest(question="Find a source about microgravity science.")))
    assert "search failed" in response.answer
    assert seen and seen[0].status == "error"
    assert "AttributeError" in str(seen[0].content)
