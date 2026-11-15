"""Oxygen concentration normalization and ideal-gas partial pressure."""

from __future__ import annotations

import math

from ._checks import parse_oxygen_unit, validate_number
from .models import OxygenUnit, ScientificResult
from .pressure import KPA_TO_PSI


def normalize_oxygen(value: float, unit: str) -> ScientificResult:
    """Normalize explicitly labelled O2 mole fraction or mole percent to 0–1.

    Gas volume percent equals mole percent for an ideal gas mixture at the
    same temperature and pressure; mass percent is NOT interchangeable.
    """
    inputs = {"value": value, "unit": unit}
    errors = validate_number(value, "value", minimum=0.0)
    parsed = parse_oxygen_unit(unit)
    if parsed is None:
        errors.append("unit must explicitly be 'percent' or 'fraction' (mole basis).")
    if errors:
        return ScientificResult(status="error", inputs=inputs, errors=errors, model_scope="composition_conversion")
    fraction = float(value) / 100.0 if parsed == OxygenUnit.PERCENT else float(value)
    errors = validate_number(fraction, "oxygen_fraction", minimum=0.0, maximum=1.0)
    if errors:
        return ScientificResult(status="error", inputs=inputs, errors=errors, model_scope="composition_conversion")
    return ScientificResult(
        status="success", result={"oxygen_fraction": fraction, "unit": "fraction"},
        inputs=inputs, assumptions=["Input is O2 mole fraction or mole percent; not mass fraction."],
        limitations=["Normalization alone does not establish oxygen availability at the flame surface."],
        model_scope="composition_conversion",
    )


def calculate_partial_o2(
    oxygen_fraction: float,
    total_pressure_kpa: float,
    oxygen_location: str = "unspecified",
) -> ScientificResult:
    """Dalton's law: ambient/bulk P_O2 = X_O2 * P_abs for ideal mixtures.

    Total pressure MUST be absolute kPa. Does not compute local flame-front
    composition, oxygen transport, combustion limits, or safe occupancy.
    """
    inputs = {
        "oxygen_fraction": oxygen_fraction,
        "total_pressure_kpa": total_pressure_kpa,
        "oxygen_location": oxygen_location,
    }
    errors = validate_number(oxygen_fraction, "oxygen_fraction", minimum=0.0, maximum=1.0)
    errors += validate_number(total_pressure_kpa, "total_pressure_kpa", minimum=0.0)
    if not isinstance(oxygen_location, str) or not oxygen_location.strip():
        errors.append("oxygen_location must be a non-empty context label.")
    if errors:
        return ScientificResult(status="error", inputs=inputs, errors=errors, model_scope="ideal_gas")
    po2_kpa = float(oxygen_fraction) * float(total_pressure_kpa)
    po2_psi = po2_kpa * KPA_TO_PSI
    if not math.isfinite(po2_kpa) or not math.isfinite(po2_psi):
        return ScientificResult(status="error", inputs=inputs,
                                errors=["Computed partial pressure overflows floating-point range."],
                                model_scope="ideal_gas")
    location = oxygen_location.strip()
    warnings = []
    if location.lower() == "unspecified":
        warnings.append("Oxygen measurement location is unspecified: bulk and burner-fed O2 may differ.")
    if total_pressure_kpa == 0:
        warnings.append("Zero absolute pressure is a vacuum limit, not a flame-supporting atmosphere.")
    return ScientificResult(
        status="success",
        result={"partial_pressure_kpa": po2_kpa, "partial_pressure_psi": po2_psi,
                "oxygen_location": location},
        formula="P_O2 = x_O2 × P_total,abs",
        inputs=inputs,
        assumptions=["Ideal gas mixture", "x_O2 is the gas-phase mole fraction",
                     "Total pressure is absolute, not gauge"],
        limitations=["Does not account for local O2 depletion, diffusion, forced flow, or chemical kinetics.",
                     "Equal bulk P_O2 does not imply equal flammability or fire risk."],
        warnings=warnings, model_scope="ideal_gas",
    )
