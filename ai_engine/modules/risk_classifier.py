"""Material flammability risk classification."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class RiskLevel(StrEnum):
    """Discrete material risk levels."""

    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"


@dataclass
class MaterialRiskClassifier:
    """Scores and classifies combustion risk from experiment metrics."""

    high_peak_temp_c: float = 700.0
    moderate_peak_temp_c: float = 450.0
    high_heat_rate_cps: float = 8.0
    moderate_heat_rate_cps: float = 4.0
    high_burn_duration_s: float = 30.0
    moderate_burn_duration_s: float = 15.0

    def classify(self, peak_temp: float, heat_rate: float, burn_duration: float) -> dict[str, float | str]:
        """Classify risk using rule-based thresholds.

        Returns:
            Mapping with numerical score (0-100) and categorical risk level.
        """
        score = 0.0

        if peak_temp >= self.high_peak_temp_c:
            score += 40
        elif peak_temp >= self.moderate_peak_temp_c:
            score += 25
        else:
            score += 10

        if heat_rate >= self.high_heat_rate_cps:
            score += 35
        elif heat_rate >= self.moderate_heat_rate_cps:
            score += 20
        else:
            score += 10

        if burn_duration >= self.high_burn_duration_s:
            score += 25
        elif burn_duration >= self.moderate_burn_duration_s:
            score += 15
        else:
            score += 5

        level = self._level_from_score(score)
        return {"risk_score": round(score, 2), "risk_level": level.value}

    @staticmethod
    def _level_from_score(score: float) -> RiskLevel:
        if score >= 75:
            return RiskLevel.HIGH
        if score >= 45:
            return RiskLevel.MODERATE
        return RiskLevel.LOW
