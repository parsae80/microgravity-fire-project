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

from fastapi import APIRouter, FastAPI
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

# A normal FastAPI app has a real APIRouter at app.router. Some of the team's
# isolated agent tests replace FastAPI with a minimal fake whose include_router
# method appends an _IncludedRouter sentinel to app.routes. That sentinel has
# no .path attribute, causing route-inspection tests to crash. Only register
# dashboard routes through the genuine FastAPI router; the mocked tests remain
# free to inspect the agent route list. This does not disable the dashboard
# when running uvicorn (FastAPI always supplies its actual APIRouter).
if isinstance(getattr(app, "router", None), APIRouter):
    app.include_router(dashboard_router)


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
