"""End-to-end analysis pipeline for microgravity combustion telemetry."""

from __future__ import annotations

from typing import Any

import pandas as pd

from ai_engine.modules.event_detector import CombustionEventDetector
from ai_engine.modules.llm_agent import FireSafetySummarizerAgent
from ai_engine.modules.risk_classifier import MaterialRiskClassifier


def run_analysis_pipeline(df: pd.DataFrame, material_metadata: dict[str, Any]) -> dict[str, Any]:
    """Run event detection, risk scoring, and summarization.

    Args:
        df: Telemetry dataframe for a single material test.
        material_metadata: Metadata about the material/sample.

    Returns:
        Dictionary with events, risk metrics, and LLM-generated summary.
    """
    detector = CombustionEventDetector()
    events = detector.detect(df)

    ignition_time = events.ignition_time
    heat_rate = 0.0
    if ignition_time is not None:
        post_ignition = df[df["timestamp"] >= ignition_time].copy()
        if len(post_ignition) > 1:
            window = post_ignition.iloc[:25]
            delta_temp = float(window["chamber_temp_c"].max() - window["chamber_temp_c"].min())
            delta_time = float(max(1e-6, window["timestamp"].iloc[-1] - window["timestamp"].iloc[0]))
            heat_rate = delta_temp / delta_time

    classifier = MaterialRiskClassifier()
    risk = classifier.classify(
        peak_temp=events.peak_temp,
        heat_rate=heat_rate,
        burn_duration=events.burn_duration,
    )

    payload = {
        "material": material_metadata,
        "events": events.model_dump(),
        "risk": risk,
    }

    summary_agent = FireSafetySummarizerAgent()
    summary = summary_agent.summarize(payload)

    return {**payload, "summary": summary}
