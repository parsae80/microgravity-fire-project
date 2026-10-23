"""Tests for CombustionEventDetector against the synthetic telemetry dataset."""

from pathlib import Path

import pandas as pd
import pytest

from ai_engine.modules.event_detector import CombustionEventDetector

DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "mock_telemetry.csv"


@pytest.fixture(scope="module")
def telemetry() -> pd.DataFrame:
    return pd.read_csv(DATA_PATH)


def _sample(df: pd.DataFrame, sample_id: str) -> pd.DataFrame:
    return df[df["sample_id"] == sample_id].reset_index(drop=True)


def test_reference_sample_ignition_and_extinction(telemetry: pd.DataFrame) -> None:
    result = CombustionEventDetector().detect(_sample(telemetry, "MAT-001"))

    assert result.ignition_time == pytest.approx(25.0, abs=1.5)
    assert result.extinction_time == pytest.approx(65.0, abs=1.5)
    assert result.burn_duration == pytest.approx(40.0, abs=3.0)
    assert result.peak_temp > 400


def test_non_igniting_sample_returns_no_ignition(telemetry: pd.DataFrame) -> None:
    result = CombustionEventDetector().detect(_sample(telemetry, "MAT-005"))

    assert result.ignition_time is None
