# Flame in Freefall: AI-Powered Fire Safety Insights

Production-ready scaffold for a NASA Space Apps concept that analyzes synthetic microgravity combustion telemetry with a Streamlit dashboard, FastAPI backend, and modular AI analysis pipeline.

## Structure

- `web_app/`: Streamlit UI, visualization components, human validation controls, FastAPI API.
- `ai_engine/`: Event detection, risk classification, LLM summary generation, and analysis orchestration.
- `data/mock_telemetry.csv`: Synthetic telemetry for ignition/extinction behavior.

## Quickstart

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
streamlit run web_app/app.py
```

API server:

```bash
uvicorn web_app.api:app --reload
```
