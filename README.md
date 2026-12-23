# Prometheus: AI-Powered Fire Safety Insights for Space Habitats

[![NASA Space Apps 2026](https://img.shields.io/badge/NASA%20Space%20Apps-2026-0b3d91)](https://www.spaceappschallenge.org/)
[![Live demo](https://img.shields.io/badge/demo-prometheus--project.si-ff7a3d)](https://prometheus-project.si/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Next.js](https://img.shields.io/badge/Next.js-14-black)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-009688)
![LangGraph](https://img.shields.io/badge/LangGraph-AI%20agent-1c3c3c)

**Fire doesn't rise in space.** Prometheus turns decades of NASA microgravity combustion experiments into fire-safety evidence for the spacecraft, Moon bases and Mars habitats we are about to build. It is an open-source research dashboard with an evidence-grounded AI agent, built for the NASA Space Apps Challenge 2026 challenge *Flame in Freefall*.

**Live demo: [prometheus-project.si](https://prometheus-project.si/)**

![Prometheus story page: "Fire doesn't rise in space."](docs/images/prometheus-home.png)

## What it does

- **Explores NASA PSI data:** 28 combustion investigations from NASA's Physical Sciences Informatics (PSI) database (FLEX, FLEX-2, CFI, BASS, SPICE, ACME, Saffire and more), with 1,939 cleaned test records grouped by the hardware that produced them.
- **Fire-safety insights:** measured evidence for the three steps of spacecraft fire safety: prevention, detection and suppression.
- **Mission relevance ranking:** ranks investigations for the ISS, a lunar base, a pressurized rover or a Mars base, using each habitat's oxygen level and pressure, and shows where no evidence exists yet.
- **Prometheus AI:** a scientific chat agent (LangChain, LangGraph, LiteLLM) that searches the PSI data and research documents and cites its sources.
- **Data for modeling:** extracts PSI tables or analyzes your own uploaded data, and checks predictions against real tests.
- **Interactive story:** a scroll-driven explainer with a live 3D flame, real NASA droplet-flame footage from the International Space Station and an animated night sky.

**Keywords:** microgravity combustion, spacecraft fire safety, NASA Space Apps Challenge, NASA PSI, flame in microgravity, lunar habitat, Mars habitat, space exploration, AI agent, retrieval-augmented generation (RAG), scientific data visualization.

## Structure

| Path | Contents |
|---|---|
| `frontend/` | Next.js 14 (React 18, TypeScript, Tailwind, Three.js, Plotly) user interface. |
| `backend/` | FastAPI service: dashboard data routes, ranking, predictions, document search and agent tools. |
| `backend/microgravity_combustion_toolkit/` | Bundled calculation toolkit (unit conversions, d²-law, input checks) used by the agent. |
| `ai_engine/` | The scientific agent (LangChain, LangGraph, LiteLLM) and its LLM provider configuration. |
| `data/nasa_psi/` | NASA PSI experiment tables (`experiments/raw` and `experiments/cleaned`) and investigation documents. |
| `data/research/` | Source-attributed research documents for the agent's document search. |
| `artifacts/` | Prebuilt files the backend loads: trained models, model card and the document index (`research.sqlite`). |
| `tests/`, `backend/tests/` | Python tests (`pytest`). Frontend checks are in `frontend/tests/`. |
| `setup.sh`, `dev.sh` | One-command install and local run scripts. |
| `Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml` | Container images for the backend and frontend. |

Python dependencies are in `backend/requirements.txt`; frontend dependencies are in `frontend/package.json`.

## Quickstart

Requirements: Python 3.10+ and Node.js 18+. From the repository root:

```bash
./setup.sh   # installs everything and creates .env (safe to re-run)
./dev.sh     # starts the API (localhost:8000) and the frontend (localhost:3000)
```

Open `http://localhost:3000`. `./setup.sh backend` or `./setup.sh frontend` sets up one side only; `./dev.sh backend` or `./dev.sh frontend` runs one side only. Press `Ctrl+C` to stop.

The dashboard works without an LLM. The AI chat needs a provider configured in `.env`; see [AI chat provider](#ai-chat-provider).

### Manual setup

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
cp .env.example .env
(cd frontend && npm install)
```

Run the two services in separate terminals:

```bash
uvicorn backend.main:app --reload --port 8000
cd frontend && npm run dev
```

In development the browser calls same-origin `/api/*`, and `frontend/next.config.mjs` forwards those requests to `http://127.0.0.1:8000` (override with `API_PROXY_TARGET`). Set `NEXT_PUBLIC_API_BASE` only when the browser should call a backend at a different address.

## AI chat provider

`.env` (created from `.env.example`) selects the model:

- **Ollama (default, local, no key):** install [Ollama](https://ollama.com), then `ollama pull qwen3.5:4b`.
- **Cloud:** set `LLM_PROVIDER` (`openai`, `groq`, `qwen` or `openrouter`), `LLM_MODEL` and `LLM_API_KEY`.

Details are in [AI_AGENT.md](AI_AGENT.md).

## Running with Docker

```bash
docker compose up --build
```

This builds both images and serves the frontend at `http://localhost:3000` and the API at `http://localhost:8000`. The backend container reads `.env`, and reaches an Ollama server on the host through `host.docker.internal`.

### Deploying (e.g. Cloud Run)

Both images listen on `$PORT` (default 8080).

| Image | Setting | Purpose |
|---|---|---|
| Backend (`Dockerfile`) | `FRONTEND_ORIGINS` | Comma-separated frontend URLs allowed by CORS. Without it, only `localhost:3000` is allowed and the deployed site's API calls are blocked. |
| Backend | `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY` | AI chat provider. `.env` is not copied into the image; set these on the service (the API key as a secret). |
| Backend | `GROQ_API_KEYS`, `GROQ_MODEL`, `POLICY_PRIMARY_MESSAGES`, `USER_MESSAGE_LIMIT`, `IP_MESSAGE_LIMIT`, `USAGE_STORE` | Chat model policy: each user's first 5 messages use the `LLM_*` model, later ones Groq (each comma-separated key in turn), falling back on any error; 20 messages per user. See `.env.example`. |
| Frontend (`frontend/Dockerfile`) | `NEXT_PUBLIC_API_BASE` (build argument) | Backend URL, built into the browser bundle. Defaults to the team's Cloud Run backend; pass `--build-arg NEXT_PUBLIC_API_BASE=...` for any other backend. |

## API

The backend serves the dashboard routes (`/api/habitats`, `/api/investigations`, `/api/tests`, `/api/rank`, `/api/predict`, `/api/envelope`, `/api/compare`, `/api/model-card`, `/api/provenance`, `/api/datasets`, `/api/safety-evidence`, `/api/figures`, `/api/telemetry`), the health check (`/api/health`) and the agent endpoints (`/api/agent`, `/api/agent/stream`). See [backend/docs/API.md](backend/docs/API.md). Interactive docs are at `http://localhost:8000/docs`.

The cleaned PSI tables in `data/nasa_psi/experiments/cleaned/` load at startup (1,939 tests). Two droplet models are trained; the other model targets report `insufficient_skill` or `not_trained`. `/api/telemetry` returns `not_configured`: there is no telemetry processing pipeline.

## Tests

```bash
.venv/bin/python -m pytest -q
cd frontend && npm run typecheck && npm run test:uploads && npm run test:api
```
