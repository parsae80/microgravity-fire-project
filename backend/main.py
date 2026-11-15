"""FastAPI entry point for the scientific dashboard and the team-owned AI agent.

Run from the project root::

    uvicorn backend.main:app --reload --port 8000

Ownership boundary
------------------
This module publishes the two existing AI routes but does not implement the
agent. The AI engine and ``backend.agent`` adapter are teammate-owned.
"""
from __future__ import annotations

import json
import os
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from ai_engine.schemas.agent import AgentRequest, AgentResponse
from backend.agent.agent import get_orchestrator
from backend.dashboard_api import router as dashboard_router
from backend.data.loader import load_tests


app = FastAPI(title="Flame in Freefall API", version="1.1.1")

origins = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# Register dashboard routes on FastAPI's real routing object rather than
# app.include_router(). Some isolated agent tests substitute a lightweight
# FastAPI test double whose include_router() records an `_IncludedRouter`
# placeholder in app.routes. That placeholder has no `.path`, so route-list
# inspection fails. Registering on the real router bypasses that method.
#
# A minimal test double can still expose its agent endpoints. Only a native
# FastAPI APIRouter can safely mount dashboard routes; do not call the fake
# app.include_router() method that produces non-route placeholders.
_dashboard_router = getattr(app, "router", None)
if (
    _dashboard_router is not None
    and type(_dashboard_router).__module__ == "fastapi.routing"
    and type(_dashboard_router).__name__ == "APIRouter"
):
    _dashboard_router.include_router(dashboard_router)


@app.get("/api/health")
def health() -> dict:
    collection = load_tests()
    return {
        "status": "ok",
        "agent": "configured_lazy",
        "dashboard_data": "loaded" if not collection.tests.empty else "no_data",
        "n_tests_loaded": len(collection.tests),
        "note": (
            "Agent availability is validated on invocation; "
            "this health check does not test the LLM provider."
        ),
    }


@app.post("/api/agent", response_model=AgentResponse)
async def agent_invoke(request: AgentRequest) -> AgentResponse:
    """Pass through to the existing team-owned orchestrator."""
    return await get_orchestrator().ainvoke(request)


@app.post("/api/agent/stream")
async def agent_stream(request: AgentRequest) -> StreamingResponse:
    """Stream events from the existing orchestrator without changing its API."""

    async def events() -> AsyncIterator[str]:
        async for event in get_orchestrator().astream(request):
            yield f"data: {json.dumps(event, ensure_ascii=False, default=str)}\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
