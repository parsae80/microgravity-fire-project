"""LLM fallback order and the per-user chat message limit."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from ai_engine.llm.config import LLMConfig
from ai_engine.llm.policy import MODEL_CHAIN, model_chain
from ai_engine.schemas.agent import AgentResponse
from ai_engine.schemas.evidence import VerificationResult
from backend import usage

BASE = LLMConfig(provider="openai", model="gpt-6-luna", api_key="sk-test")


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEYS", "gsk_one, gsk_two")
    monkeypatch.setenv("GROQ_MODEL", "openai/gpt-oss-120b")
    monkeypatch.setenv("POLICY_PRIMARY_MESSAGES", "5")
    monkeypatch.setenv("USER_MESSAGE_LIMIT", "20")
    monkeypatch.setenv("IP_MESSAGE_LIMIT", "60")
    monkeypatch.setenv("USAGE_STORE", "memory")
    usage.store.cache_clear()
    yield
    usage.store.cache_clear()


def labels(chain):
    return [(c.provider, c.api_key) for c in chain]


def test_first_five_messages_use_primary_then_groq_keys():
    for used in range(5):
        assert labels(model_chain(used, BASE)) == [("openai", "sk-test"), ("groq", "gsk_one"), ("groq", "gsk_two")]


def test_later_messages_use_groq_keys_then_primary():
    assert labels(model_chain(5, BASE)) == [("groq", "gsk_one"), ("groq", "gsk_two"), ("openai", "sk-test")]
    assert all(c.max_retries == 0 for c in model_chain(5, BASE))


def test_no_groq_keys_means_primary_only(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEYS", "")
    assert labels(model_chain(9, BASE)) == [("openai", "sk-test")]


def test_user_limit_and_refund():
    store = usage.MemoryStore()
    who = usage.Caller(client="c:browser-1", ip="i:abc")
    for n in range(20):
        assert store.reserve(who).used_before == n
    with pytest.raises(usage.LimitReached):
        store.reserve(who)
    store.release(who)
    assert store.reserve(who).remaining == 0


def test_ip_backstop_stops_new_browser_ids(monkeypatch):
    monkeypatch.setenv("IP_MESSAGE_LIMIT", "3")
    store = usage.MemoryStore()
    for n in range(3):
        store.reserve(usage.Caller(client=f"c:browser-{n}", ip="i:same"))
    with pytest.raises(usage.LimitReached) as exc:
        store.reserve(usage.Caller(client="c:browser-new", ip="i:same"))
    assert exc.value.by_ip


class FakeOrchestrator:
    def __init__(self, fail: bool = False):
        self.fail, self.chains = fail, []

    async def ainvoke(self, body):
        self.chains.append(labels(MODEL_CHAIN.get()))
        return AgentResponse(conversation_id="x", answer="ok", intent="general",
                             verification=VerificationResult(passed=True, status="verified"),
                             metadata={"failed": True} if self.fail else {})

    async def astream(self, body):
        self.chains.append(labels(MODEL_CHAIN.get()))
        if self.fail:
            yield {"event": "error", "error": "all models failed"}
        else:
            yield {"event": "token", "text": "ok"}


def client_for(monkeypatch, orchestrator):
    import backend.main as main
    monkeypatch.setattr(main, "get_orchestrator", lambda: orchestrator)
    return TestClient(main.app)


def test_endpoint_switches_models_and_enforces_limit(monkeypatch):
    fake = FakeOrchestrator()
    client = client_for(monkeypatch, fake)
    headers = {"X-Client-Id": "browser-abcdef"}
    for _ in range(20):
        assert client.post("/api/agent", json={"question": "hello"}, headers=headers).status_code == 200
    blocked = client.post("/api/agent", json={"question": "hello"}, headers=headers)
    assert blocked.status_code == 429 and "20" in blocked.json()["detail"]
    assert [chain[0][0] for chain in fake.chains] == ["openai"] * 5 + ["groq"] * 15


def test_stream_reports_usage_and_refunds_failures(monkeypatch):
    client = client_for(monkeypatch, FakeOrchestrator(fail=True))
    headers = {"X-Client-Id": "browser-ghijkl"}
    for _ in range(25):  # failures are refunded, so they never reach the limit
        res = client.post("/api/agent/stream", json={"question": "hello"}, headers=headers)
        assert res.status_code == 200 and '"event": "usage"' in res.text


class _Request:
    def __init__(self, model=None):
        self.model = model

    def override(self, model):
        return _Request(model)


def test_fallback_skips_failed_models_and_reports_each_error():
    import asyncio
    from ai_engine.agents.orchestrator import AllModelsFailed, _model_fallbacks

    tried = []

    async def handler(request):
        tried.append(request.model)
        if request.model != "luna":
            raise RuntimeError(f"{request.model} rate limited")
        return "answer"

    middleware = _model_fallbacks(["groq1", "groq2", "luna"], ["groq …1", "groq …2", "openai/luna"])
    assert asyncio.run(middleware.awrap_model_call(_Request(), handler)) == "answer"
    assert tried == ["groq1", "groq2", "luna"]

    everyone_fails = _model_fallbacks(["groq1", "groq2"], ["groq …1", "groq …2"])
    with pytest.raises(AllModelsFailed) as exc:
        asyncio.run(everyone_fails.awrap_model_call(_Request(), handler))
    assert "groq …1: RuntimeError: groq1 rate limited" in str(exc.value)
    assert "groq …2: RuntimeError: groq2 rate limited" in str(exc.value)
