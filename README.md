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

Install frontend dependencies once:

```bash
cd frontend
npm install
cd ..
```

The available backend routes are health and scientific-agent endpoints. Dashboard data routes need their missing data/model services restored before those frontend panels can run.

Start both services from the repository root:

```bash
./dev.sh
```

Choose one service when needed:

```bash
./dev.sh frontend
./dev.sh backend
```

The script runs the API at `http://localhost:8000` and the frontend at `http://localhost:3000`. Press `Ctrl+C` to stop both when they are running together. The backend uses `.venv/bin/python` when available; otherwise it uses `python3`.

To start the API manually:

```bash
uvicorn backend.main:app --reload --port 8000
```

To start the frontend manually:

```bash
cd frontend
npm run dev
```

Open `http://localhost:3000`. The frontend uses `http://localhost:8000` for the API by default.

The earlier standalone telemetry heuristic has been removed. The dashboard and frontend remain in the repository, along with the telemetry sample data for future use.

AI agent architecture, technology choices, setup, and API examples are documented in [AI_AGENT.md](AI_AGENT.md).
