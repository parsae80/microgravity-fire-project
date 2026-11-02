"""FastAPI entry point for the available scientific-agent services.

Run from the repository root with:
    .venv/bin/python -m uvicorn backend.main:app --reload --port 8000

Dashboard data services are not present in this checkout and are intentionally
not registered here; they must be restored before those frontend panels can work.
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


app = FastAPI(title="Flame in Freefall API", version="1.0.0")
origins = [origin.strip() for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:3000").split(",") if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"])


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "agent": "available", "dashboard_data": "not_configured"}


@app.post("/api/agent", response_model=AgentResponse)
async def agent_invoke(req: AgentRequest) -> AgentResponse:
    """Run one scientific-agent turn and return its structured answer and evidence."""
    return await get_orchestrator().ainvoke(req)


@app.post("/api/agent/stream")
async def agent_stream(req: AgentRequest) -> StreamingResponse:
    """Stream route, tool, token, and final response events as server-sent events."""
    async def events() -> AsyncIterator[str]:
        async for event in get_orchestrator().astream(req):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream")
