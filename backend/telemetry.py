"""Adapter for the team's original ai_engine telemetry pipeline.

Copy the original `ai_engine/` package (and any `config.py` it imports) into
backend/. Only real PSI raw time-series files should be analyzed; every run must
carry an investigation ID, test ID and source reference.
"""

from __future__ import annotations

import json

import pandas as pd

try:
    from ai_engine.pipeline import run_analysis_pipeline
except ImportError:  # pipeline not copied in yet
    run_analysis_pipeline = None

try:
    from web_app.components.charts import build_telemetry_figure
except ImportError:
    build_telemetry_figure = None

SEVERITY_NOTE = ("Relative severity from the team's telemetry heuristic: a research estimate "
                 "for comparing tests, not a safety rating.")


def telemetry_available() -> bool:
    return run_analysis_pipeline is not None


def analyze_telemetry(df: pd.DataFrame, investigation_id: str, test_id: str, source_ref: str) -> dict:
    if run_analysis_pipeline is None:
        raise RuntimeError("ai_engine pipeline not found; copy ai_engine/ into backend/.")
    if df.empty or "timestamp" not in df.columns:
        raise ValueError("CSV must contain a 'timestamp' column and at least one row.")

    material = str(df["material_name"].iloc[0]) if "material_name" in df.columns else investigation_id
    result = run_analysis_pipeline(df, material_metadata={"material_name": material, "sample_id": test_id})
    events = result["events"]

    figure = None
    if build_telemetry_figure is not None:
        fig = build_telemetry_figure(df=df, ignition_time=events.get("ignition_time"),
                                     extinction_time=events.get("extinction_time"))
        figure = json.loads(fig.to_json())

    return {
        "investigation_id": investigation_id,
        "test_id": test_id,
        "source_ref": source_ref,
        "material_name": material,
        "events": events,
        "summary": result["summary"],
        "relative_severity": {
            "label": result["risk"]["risk_level"],
            "score": result["risk"]["risk_score"],
            "note": SEVERITY_NOTE,
        },
        "figure": figure,
    }
