"""Dimensional conversions of absolute pressure (no combustion prediction)."""

from __future__ import annotations

import math
from typing import Any

from ._checks import parse_pressure_unit, validate_number
from .models import PressureUnit, ScientificResult

# NIST/standard-definition based conversion factors (SI kPa per named unit).
PSI_TO_KPA = 6.894757293168361
ATM_TO_KPA = 101.325
KPA_TO_PSI = 1.0 / PSI_TO_KPA
_KPA_PER_UNIT = {
    PressureUnit.PSI: PSI_TO_KPA,
    PressureUnit.KPA: 1.0,
    PressureUnit.ATM: ATM_TO_KPA,
    PressureUnit.PA: 0.001,
    PressureUnit.BAR: 100.0,
}


def convert_pressure(value: float, from_unit: str, to_unit: str) -> ScientificResult:
    """Convert absolute pressures among psi, kPa, atm, Pa, and bar.

    Caller must convert *gauge pressure to absolute pressure* before passing
    combustion-related pressure inputs; this function cannot infer pressure kind.
    """
    inputs = {"value": value, "from_unit": from_unit, "to_unit": to_unit}
    errors = validate_number(value, "value", minimum=0.0)
    from_u, to_u = parse_pressure_unit(from_unit), parse_pressure_unit(to_unit)
    if from_u is None:
        errors.append("from_unit must be one of psi, kPa, atm, Pa, bar (case-insensitive).")
    if to_u is None:
        errors.append("to_unit must be one of psi, kPa, atm, Pa, bar (case-insensitive).")
    if errors:
        return ScientificResult(status="error", inputs=inputs, errors=errors, model_scope="unit_conversion")

    value_kpa = float(value) * _KPA_PER_UNIT[from_u]
    result_value = value_kpa / _KPA_PER_UNIT[to_u]
    if not math.isfinite(value_kpa) or not math.isfinite(result_value):
        return ScientificResult(status="error", inputs=inputs,
                                errors=["Converted pressure is outside floating-point range."],
                                model_scope="unit_conversion")
    return ScientificResult(
        status="success",
        result={"value": result_value, "unit": to_u.value, "value_kpa": value_kpa},
        formula="P_out = P_in × factor(in → kPa) / factor(out → kPa)",
        inputs=inputs,
        assumptions=["Pressure units use their exact standard definitions."],
        limitations=["Pressure unit conversion does not model flame or gas behavior."],
        warnings=["Use absolute—not gauge—pressure for ideal-gas partial-pressure calculations."],
        model_scope="unit_conversion",
    )
