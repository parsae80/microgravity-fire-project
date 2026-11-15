"""Smoke tests for the real server and an isolated agent-test FastAPI fake."""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import app


def test_real_fastapi_dashboard_and_agent_routes() -> None:
    paths = [route.path for route in app.routes]
    assert paths.count('/api/agent') == 1
    assert paths.count('/api/agent/stream') == 1
    assert '/api/habitats' in paths
    assert '/api/rank' in paths
    assert '/api/model-card' in paths

    client = TestClient(app)
    for url in ('/api/health', '/api/habitats', '/api/investigations',
                '/api/tests', '/api/rank', '/api/model-card'):
        response = client.get(url)
        assert response.status_code == 200, (url, response.text)


def test_minimal_fastapi_test_double_has_no_included_router_sentinel() -> None:
    # Run in a subprocess to avoid mutating the real FastAPI import for other tests.
    code = r'''
import importlib
from types import SimpleNamespace
from unittest.mock import patch

class FakeFastAPI:
    def __init__(self, *args, **kwargs):
        self.routes = []
    def add_middleware(self, *args, **kwargs):
        pass
    def include_router(self, router):
        self.routes.append(type("_IncludedRouter", (), {})())
    def get(self, path, **kwargs):
        def decorate(fn):
            self.routes.append(SimpleNamespace(path=path))
            return fn
        return decorate
    post = get

import backend.main as main
with patch('fastapi.FastAPI', FakeFastAPI):
    importlib.reload(main)
paths = {route.path for route in main.app.routes}
assert '/api/agent' in paths
assert '/api/agent/stream' in paths
assert '/api/health' in paths
assert all(hasattr(route, 'path') for route in main.app.routes)
'''
    root = Path(__file__).resolve().parents[2]
    env = dict(os.environ, PYTHONPATH=str(root))
    completed = subprocess.run(
        [sys.executable, '-c', code], cwd=root, env=env,
        text=True, capture_output=True, timeout=30, check=False,
    )
    assert completed.returncode == 0, completed.stdout + completed.stderr
