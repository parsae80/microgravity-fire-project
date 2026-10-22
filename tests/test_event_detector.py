from pathlib import Path
import sys

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ai_engine.modules.event_detector import CombustionEventDetector


def test_detects_events_from_mock_telemetry():
    df = pd.read_csv("data/mock_telemetry.csv")

    result = CombustionEventDetector().detect(df)

    assert result.ignition_time == pytest.approx(25.0)
    assert result.extinction_time == pytest.approx(66.1)
    assert result.burn_duration == pytest.approx(41.1)
    assert result.peak_temp > 600.0
