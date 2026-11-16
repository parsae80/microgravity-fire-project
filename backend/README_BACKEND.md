# Flame in Freefall — backend-only update (2026-11-14)

This directory contains the **scientific dashboard backend only**. It is designed
as an overlay on your existing project, **not** a complete standalone checkout.

**Excluded on purpose:** `ai_engine/` and `backend/agent/`. Those directories
are owned by your teammate and **must not be overwritten** by this update.
The existing agent endpoint delegates to their current
`backend.agent.agent.get_orchestrator()` and `ai_engine.schemas.agent` types.

## What changed in this update

- Fixed a unit-test compatibility issue in `backend/main.py`:
  `AttributeError: '_IncludedRouter' object has no attribute 'path'`.
  The dashboard router is included for **real FastAPI instances** and skipped
  for an isolated FastAPI test double that records `include_router()` as a
  non-route sentinel. A normal uvicorn server still gets all dashboard routes.
- Preserved `/api/agent`, `/api/agent/stream`, `/api/health`, and the scientific
  dashboard endpoints. This update **does not change the agent implementation**.
- Bundled backend-focused tests and backend API, ingestion, RAG, and scientific
  limitation documentation.

## Install safely

1. Commit or back up your current project first.
2. Extract this archive at your project root, e.g. `nchatbutton/`, so that
   `backend/main.py` is in the correct location. The ZIP has **only** `backend/`.
3. Keep your existing `ai_engine/` and `backend/agent/` directories unchanged.
4. Existing `data/nasa_psi/experiments/cleaned/*.csv`, `data/research/`, and `artifacts/`
   also remain outside the ZIP. No NASA datasets, model artifacts or keys are
   included or altered.
5. From the project root, run:

   ```bash
   source .venv/bin/activate
   python -m pytest -q backend/tests
   python -m pytest -q  # run the full team suite, including tests/test_ai_engine.py
   uvicorn backend.main:app --reload --port 8000
   ```

6. With the backend running, check:

   ```bash
   curl -i http://127.0.0.1:8000/api/health
   curl -i http://127.0.0.1:8000/api/habitats
   curl -i http://127.0.0.1:8000/api/investigations
   curl -i http://127.0.0.1:8000/openapi.json
   ```

7. When the Next.js dev server is running, verify its proxy:

   ```bash
   curl -i http://127.0.0.1:3000/api/habitats
   ```

**If your agent teammate has changed request or response types**, coordinate
any necessary adjustment to `backend/main.py`; do not copy an older
`ai_engine/` version over their work.

## Backend components

- `dashboard_api.py`: Dashboard REST routes; no agent route registered here.
- `data/loader.py`, `data/registry.py`: source-attributed test loading and catalogue.
- `science_tools/physics.py`, `physics.py`: deterministic physical calculations.
- `ranking.py`, `compare.py`, `envelope.py`, `gravity.py`: evidence-oriented services.
- `models/`: guarded predictions, training scripts and model card.
- `rag/index.py`: **lexical** source-attributed report and original-caption index.
  This is not yet a visual embedding model or complete multimodal RAG system.
- `tests/`: backend route and test-double regression tests.
- `docs/`: API contract, curated data workflow, RAG ingestion, scientific limitations.

## Expected missing-data states

Without curated PSI CSV files, `/api/tests` returns `[]`, `/api/envelope`
returns `no_data`, and untrained predictive models return `not_trained`.
These are deliberate scientific safeguards, not proof the server is broken.

This archive was tested with a copy of the previously supplied `ai_engine/`
package, solely as a **test fixture**. It does not include or update that package,
and a real LLM provider, browser UI, and the team's external `tests/test_ai_engine.py`
are **not** covered by those tests.
