"""FastAPI routes for telemetry analysis."""

from __future__ import annotations

from io import StringIO

import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile

from ai_engine.pipeline import run_analysis_pipeline
from config import CONFIG

app = FastAPI(title=CONFIG.api_title)


@app.get("/health")
def health() -> dict[str, str]:
    """Service health endpoint."""
    return {"status": "ok"}


@app.post("/analyze")
async def analyze_telemetry(file: UploadFile = File(...)) -> dict:
    """Run analysis pipeline on uploaded CSV telemetry."""
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")

    try:
        content = (await file.read()).decode("utf-8")
        df = pd.read_csv(StringIO(content))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid CSV payload: {exc}") from exc

    if df.empty:
        raise HTTPException(status_code=400, detail="Uploaded telemetry is empty.")

    material = {
        "sample_id": str(df.get("sample_id", pd.Series(["unknown"]))[0]),
        "material_name": str(df.get("material_name", pd.Series([CONFIG.default_material]))[0]),
    }

    try:
        return run_analysis_pipeline(df=df, material_metadata=material)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {exc}") from exc
