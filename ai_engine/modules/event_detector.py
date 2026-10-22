"""Physics-informed combustion event detection."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import pandas as pd
from pydantic import BaseModel, Field


class EventDetectionResult(BaseModel):
    """Detected ignition/extinction metadata for a telemetry run."""

    ignition_time: Optional[float] = Field(default=None, description="Detected ignition time in seconds")
    extinction_time: Optional[float] = Field(default=None, description="Detected extinction time in seconds")
    peak_temp: float = Field(description="Peak chamber temperature in °C")
    burn_duration: float = Field(description="Estimated active burn duration in seconds")


@dataclass
class CombustionEventDetector:
    """Detects ignition and extinction transitions from telemetry signals."""

    temp_gradient_threshold: float = 1.5
    light_gradient_threshold: float = 50.0
    extinction_temp_buffer_c: float = 8.0
    gradient_window: int = 5

    def detect(self, df: pd.DataFrame) -> EventDetectionResult:
        """Detect ignition/extinction and return event metrics.

        Args:
            df: Input telemetry with `timestamp`, `chamber_temp_c`, `light_intensity_lux`.

        Returns:
            EventDetectionResult containing detected event times and burn statistics.

        Raises:
            ValueError: If required columns are missing or input is empty.
        """
        self._validate_input(df)

        work = df.copy()
        work["temp_grad"] = (
            work["chamber_temp_c"].diff().rolling(self.gradient_window, min_periods=1).mean()
        )
        work["light_grad"] = (
            work["light_intensity_lux"].diff().rolling(self.gradient_window, min_periods=1).mean()
        )

        ignition_mask = (work["temp_grad"] > self.temp_gradient_threshold) & (
            work["light_grad"] > self.light_gradient_threshold
        )
        ignition_time = (
            float(work.loc[ignition_mask, "timestamp"].iloc[0]) if ignition_mask.any() else None
        )

        ambient_temp = float(work["chamber_temp_c"].iloc[:100].median())
        peak_temp = float(work["chamber_temp_c"].max())
        extinction_threshold = ambient_temp + self.extinction_temp_buffer_c

        extinction_time = None
        if ignition_time is not None:
            after_ignition = work[work["timestamp"] >= ignition_time]
            below_ambient = after_ignition[after_ignition["chamber_temp_c"] <= extinction_threshold]
            if not below_ambient.empty:
                extinction_time = float(below_ambient["timestamp"].iloc[0])

        burn_duration = (
            max(0.0, extinction_time - ignition_time)
            if ignition_time is not None and extinction_time is not None
            else 0.0
        )

        return EventDetectionResult(
            ignition_time=ignition_time,
            extinction_time=extinction_time,
            peak_temp=peak_temp,
            burn_duration=burn_duration,
        )

    @staticmethod
    def _validate_input(df: pd.DataFrame) -> None:
        required_columns = {"timestamp", "chamber_temp_c", "light_intensity_lux"}
        missing = required_columns - set(df.columns)
        if missing:
            raise ValueError(f"Missing required telemetry columns: {sorted(missing)}")
        if df.empty:
            raise ValueError("Telemetry dataframe is empty.")
