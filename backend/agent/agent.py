"""Backend access to the shared AI agent orchestrator."""

from functools import lru_cache

from ai_engine.agents.orchestrator import AgentOrchestrator


@lru_cache(maxsize=1)
def get_orchestrator() -> AgentOrchestrator:
    """Return the process-wide orchestrator used by the FastAPI routes."""
    return AgentOrchestrator()
