"""Application entry point for the dashboard and the team-owned AI agent.

Start from the repository root::

    uvicorn backend.main:app --reload --port 8000

This file contains no agent implementation.  The existing agent request/response
schemas and endpoints remain under the ownership of the AI developer.
"""
from __future__ import annotations

import json
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import StreamingResponse
from fastapi.routing import APIRoute, APIRouter
from starlette.routing import BaseRoute

from ai_engine.schemas.agent import AgentRequest, AgentResponse
from ai_engine.llm.policy import MODEL_CHAIN, model_chain
from backend import usage
from backend.agent.agent import get_orchestrator
from backend.dashboard_api import router as dashboard_router
from backend.data.loader import load_tests


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Parse the PSI tables once at startup so the first request after a (cold) start is not slowed down.
    load_tests()
    yield


app = FastAPI(title="Prometheus API", version="1.1.2", lifespan=lifespan)
# Compress JSON responses (e.g. /api/envelope is ~200 KB uncompressed). Starlette skips
# text/event-stream, so /api/agent/stream is still sent unbuffered.
app.add_middleware(GZipMiddleware, minimum_size=1000)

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


def _register_dashboard_routes() -> None:
    """Register already-defined /api routes without a second include_router call.

    APIRouter(prefix='/api') creates actual APIRoute objects with their full
    paths.  Keeping these route objects also retains their metadata and
    OpenAPI information. This avoids third-party/test doubles that implement
    include_router() by inserting an `_IncludedRouter` non-route sentinel.

    Do not silently register fake route objects or mutate the team-owned
    /api/agent endpoints.
    """
    native_router = getattr(app, "router", None)
    if not isinstance(native_router, APIRouter):
        # An isolated fake FastAPI app may expose only @get/@post decorators.
        # There is no real router on which to register dashboard endpoints.
        return

    if not isinstance(dashboard_router, APIRouter):
        raise TypeError("Dashboard router must be a FastAPI APIRouter")

    if not all(isinstance(route, BaseRoute) for route in dashboard_router.routes):
        raise TypeError("Dashboard router contains a non-route object")

    existing = {
        (route.path, frozenset(getattr(route, "methods", ()) or ()))
        for route in native_router.routes
        if isinstance(route, BaseRoute)
    }
    for route in dashboard_router.routes:
        identity = (route.path, frozenset(getattr(route, "methods", ()) or ()))
        if identity not in existing:
            native_router.routes.append(route)
            existing.add(identity)


_register_dashboard_routes()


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


def _start_message(request: Request) -> tuple[usage.Caller, usage.Usage]:
    """Count this chat message against the user's limit and pick its model fallback chain."""
    who = usage.caller(request)
    try:
        used = usage.store().reserve(who)
    except usage.LimitReached as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    MODEL_CHAIN.set(model_chain(used.used_before))
    return who, used


def _usage_info(used: usage.Usage) -> dict:
    return {"used": used.used_before + 1, "limit": used.limit, "remaining": used.remaining}


@app.post("/api/agent", response_model=AgentResponse)
async def agent_invoke(body: AgentRequest, request: Request) -> AgentResponse:
    """Answer one chat message, within the user's message limit."""
    who, used = _start_message(request)
    response = await get_orchestrator().ainvoke(body)
    if response.metadata.get("failed"):
        usage.store().release(who)  # every model failed: do not count it
    else:
        response.metadata["usage"] = _usage_info(used)
    return response


@app.post("/api/agent/stream")
async def agent_stream(body: AgentRequest, request: Request) -> StreamingResponse:
    """Stream one chat message's events, within the user's message limit."""
    who, used = _start_message(request)
    chain = MODEL_CHAIN.get()

    async def events() -> AsyncIterator[str]:
        MODEL_CHAIN.set(chain)  # the stream runs outside the route's context
        yield f"data: {json.dumps({'event': 'usage', **_usage_info(used)})}\n\n"
        async for event in get_orchestrator().astream(body):
            if event.get("event") == "error":
                usage.store().release(who)  # every model failed: do not count it
            yield f"data: {json.dumps(event, ensure_ascii=False, default=str)}\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
