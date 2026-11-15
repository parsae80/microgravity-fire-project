"""Single FastAPI entry point for dashboard and the team-owned AI orchestrator.

Run from project root: uvicorn backend.main:app --reload --port 8000
"""
from __future__ import annotations
import json
import os
from collections.abc import AsyncIterator
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from backend.dashboard_api import router as dashboard_router
from ai_engine.schemas.agent import AgentRequest, AgentResponse
from backend.agent.agent import get_orchestrator
from backend.data.loader import load_tests

app=FastAPI(title='Flame in Freefall API',version='1.1.0')
origins=[s.strip() for s in os.getenv('FRONTEND_ORIGINS','http://localhost:3000,http://127.0.0.1:3000').split(',') if s.strip()]
app.add_middleware(CORSMiddleware,allow_origins=origins,allow_methods=['GET','POST','OPTIONS'],allow_headers=['*'])
app.include_router(dashboard_router)

@app.get('/api/health')
def health() -> dict:
    coll=load_tests()
    return {'status':'ok','agent':'configured_lazy','dashboard_data':'loaded' if not coll.tests.empty else 'no_data',
            'n_tests_loaded':len(coll.tests), 'note':'Agent availability is validated on invocation; this health check does not test the LLM provider.'}

@app.post('/api/agent',response_model=AgentResponse)
async def agent_invoke(req: AgentRequest) -> AgentResponse:
    return await get_orchestrator().ainvoke(req)

@app.post('/api/agent/stream')
async def agent_stream(req: AgentRequest) -> StreamingResponse:
    async def events() -> AsyncIterator[str]:
        async for event in get_orchestrator().astream(req):
            yield f'data: {json.dumps(event,ensure_ascii=False,default=str)}\n\n'
    return StreamingResponse(events(),media_type='text/event-stream',headers={'Cache-Control':'no-cache','X-Accel-Buffering':'no'})
