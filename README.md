# Flame in Freefall: AI-Powered Fire Safety Insights

Research dashboard for NASA microgravity combustion investigations, with a Next.js frontend and FastAPI backend.

## Structure

- `frontend/`: Next.js user interface.
- `backend/`: FastAPI service and supporting Python modules.
- `data/mock_telemetry.csv`: Synthetic telemetry for ignition/extinction behavior.

## Quickstart

Install the backend's Python dependencies from the repository root:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
```

Run the API from the repository root:

```bash
uvicorn backend.main:app --reload --port 8000
```

The available backend routes are health and scientific-agent endpoints. Dashboard data routes need their missing data/model services restored before those frontend panels can run.

Run the frontend in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. The frontend uses `http://localhost:8000` for the API by default.

The earlier standalone telemetry heuristic has been removed. The dashboard and frontend remain in the repository, along with the telemetry sample data for future use.

AI agent architecture, technology choices, setup, and API examples are documented in [AI_AGENT.md](AI_AGENT.md).
