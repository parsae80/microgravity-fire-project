"""Atmospheric parameter comparison; not a fire-risk ranking."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from ._checks import validate_number
from .models import ScientificResult
from .pressure import KPA_TO_PSI


def _extract(atm: Any, name: str) -> tuple[float | None, float | None, list[str]]:
    if not isinstance(atm, Mapping):
        return None, None, [f"{name} must be a mapping with oxygen_fraction and total_pressure_kpa."]
    if "oxygen_fraction" not in atm or "total_pressure_kpa" not in atm:
        return None, None, [f"{name} needs oxygen_fraction and total_pressure_kpa."]
    x, p = atm["oxygen_fraction"], atm["total_pressure_kpa"]
    errors = validate_number(x, f"{name}.oxygen_fraction", minimum=0.0, maximum=1.0)
    errors += validate_number(p, f"{name}.total_pressure_kpa", minimum=0.0)
    if errors:
        return None, None, errors
    return float(x), float(p), []


def compare_atmospheres(atmosphere_a: dict[str, Any], atmosphere_b: dict[str, Any]) -> ScientificResult:
    """Compare O2 mole fraction, total absolute pressure and bulk O2 partial pressure.

    Does not attempt to infer relative combustion hazards, flame temperature,
    ignition/extinction limits or predicted flame behavior.
    """
    inputs = {"atmosphere_a": atmosphere_a, "atmosphere_b": atmosphere_b}
    xa, pa, ea = _extract(atmosphere_a, "atmosphere_a")
    xb, pb, eb = _extract(atmosphere_b, "atmosphere_b")
    errors = ea + eb
    if errors:
        return ScientificResult(status="error", inputs=inputs, errors=errors, model_scope="ideal_gas")
    poa, pob = xa * pa, xb * pb
    values = (poa, pob, poa * KPA_TO_PSI, pob * KPA_TO_PSI)
    if not all(math.isfinite(v) for v in values):
        return ScientificResult(status="error", inputs=inputs,
                                errors=["Pressure comparison exceeds floating-point range."],
                                model_scope="ideal_gas")
    return ScientificResult(
        status="success",
        result={
            "oxygen_fraction": {"a": xa, "b": xb, "difference": xa - xb},
            "total_pressure_kpa": {"a": pa, "b": pb, "difference": pa - pb},
            "partial_o2_kpa": {"a": poa, "b": pob, "difference": poa - pob},
            "partial_o2_psi": {"a": poa * KPA_TO_PSI, "b": pob * KPA_TO_PSI,
                               "difference": (poa - pob) * KPA_TO_PSI},
            "fire_risk_ranking": None,
        },
        formula="P_O2 = x_O2 × P_total,abs; differences = a − b",
        inputs=inputs,
        assumptions=["Both total pressures are absolute kPa.", "Both O2 fractions are gas-phase mole fractions.",
                     "Ideal-gas mixture approximation."],
        limitations=["Equal oxygen partial pressures do not guarantee similar fire risk.",
                     "Does not consider fuel, inert diluent identity, airflow, temperature, geometry, or gravity."],
        model_scope="ideal_gas",
    )
