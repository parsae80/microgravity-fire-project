"""Compatibility module for older deployments. Use `backend.main:app` exclusively.

The prior file created a second FastAPI application and imported nonexistent
`ai_engine.pipeline`. It is intentionally replaced by a re-export.
"""
from backend.main import app
