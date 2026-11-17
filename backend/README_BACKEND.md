# Flame in Freefall — backend

FastAPI service for the scientific dashboard and the AI agent endpoints. The entry point is `backend/main.py`, run from the repository root.

## Install and run

From the repository root:

```bash
./setup.sh backend   # creates .venv, installs backend/requirements.txt, creates .env
./dev.sh backend     # uvicorn backend.main:app --reload --port 8000
```

Or manually:

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

Check it is running:

```bash
curl -i http://127.0.0.1:8000/api/health        # dashboard_data: "loaded", n_tests_loaded
curl -i http://127.0.0.1:8000/api/habitats
curl -i http://127.0.0.1:8000/api/investigations
```

Interactive API docs: `http://127.0.0.1:8000/docs`. With the frontend dev server running, `curl -i http://127.0.0.1:3000/api/habitats` checks its proxy.

### Docker

The root `Dockerfile` builds this service (Python 3.12, listens on `$PORT`, default 8080). `docker compose up --build` from the repository root runs it on `localhost:8000` together with the frontend. Environment variables the service reads:

| Variable | Default | Purpose |
|---|---|---|
| `FRONTEND_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | CORS allow-list (comma-separated). Set to the deployed frontend URL in production. |
| `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `OLLAMA_BASE_URL`, ... | see `.env.example` | AI agent provider; see [AI_AGENT.md](../AI_AGENT.md). |

## Tests

```bash
.venv/bin/python -m pytest -q             # full suite (tests/ and backend/tests/)
```

## Components

- `main.py`: app, CORS, `/api/health`, `/api/agent`, `/api/agent/stream`; registers the dashboard routes.
- `dashboard_api.py`: dashboard REST routes (see [docs/API.md](docs/API.md)).
- `data/loader.py`, `data/registry.py`: source-attributed PSI test loading and the investigation catalogue.
- `data/psi_import.py`: rebuilds `data/nasa_psi/experiments/cleaned/` from `raw/` (`python -m backend.data.psi_import`).
- `science_tools/physics.py`, `physics.py`: deterministic physical calculations.
- `ranking.py`, `compare.py`, `envelope.py`, `gravity.py`, `safety_evidence.py`: evidence-oriented services.
- `models/`: guarded predictions and model card; `python -m backend.models.train` retrains into `artifacts/`.
- `rag/index.py`, `rag/retriever.py`: **lexical** source-attributed document and caption index (`artifacts/research.sqlite`); `python -m backend.rag.index` rebuilds it. This is not a visual embedding model or complete multimodal RAG system.
- `agent/`: connects the `ai_engine` orchestrator to the document index, PSI data services and the calculation toolkit.
- `microgravity_combustion_toolkit/`: bundled calculation toolkit, loaded from this folder (no separate install).
- `tests/`: backend route and test-double regression tests.
- `docs/`: API contract, curated data workflow, RAG ingestion, scientific limitations.

## Expected states

- `/api/health` reports `dashboard_data: "loaded"` and the number of PSI tests read from `data/nasa_psi/experiments/cleaned/`. If that folder is empty, it reports `no_data`, `/api/tests` returns `[]` and `/api/envelope` returns `no_data`.
- Model targets without enough data or skill report `not_trained` or `insufficient_skill` instead of predicting.
- `/api/telemetry` reports `not_configured`: there is no telemetry processing pipeline.

These are deliberate scientific safeguards, not signs the server is broken.
