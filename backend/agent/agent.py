"""Backend access to the shared AI agent orchestrator."""

from functools import lru_cache

from ai_engine.agents.orchestrator import AgentOrchestrator
from backend.agent.data_services import SERVICES
from backend.agent.toolkit_tools import build_toolkit_tools
from backend.rag.retriever import LocalCorpusRetriever


@lru_cache(maxsize=1)
def get_orchestrator() -> AgentOrchestrator:
    """Return the process-wide orchestrator used by the FastAPI routes.

    - Document search: the local research corpus in data/research/.
    - Data tools: the cleaned NASA PSI tests in data/nasa_psi/experiments/cleaned/ (backend.agent.data_services).
    - Calculation tools: the Microgravity Combustion Toolkit (backend.agent.toolkit_tools).
    """
    return AgentOrchestrator(retriever=LocalCorpusRetriever(), services=SERVICES,
                             extra_tools=build_toolkit_tools())
