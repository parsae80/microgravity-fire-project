"""Compatibility adapter for callers of the backend's former agent service."""

from __future__ import annotations

from ai_engine.agents.orchestrator import AgentOrchestrator
from ai_engine.schemas.agent import AgentRequest
from ai_engine.schemas.agent import AgentResponse

_orchestrator: AgentOrchestrator | None = None


def get_orchestrator() -> AgentOrchestrator:
    global _orchestrator
    if _orchestrator is None:
        _orchestrator = AgentOrchestrator()
    return _orchestrator


def invoke_agent(request: AgentRequest | dict) -> AgentResponse:
    return get_orchestrator().invoke(request)


async def ainvoke_agent(request: AgentRequest | dict) -> AgentResponse:
    return await get_orchestrator().ainvoke(request)


async def stream_agent(request: AgentRequest | dict):
    async for event in get_orchestrator().astream(request):
        yield event
