"""Centralized numerical and units validation for all public functions."""

from __future__ import annotations

import math
from numbers import Real
from typing import Any

from .models import OxygenUnit, PressureUnit


def finite_number(value: Any) -> bool:
    """Accept real numeric scalars, excluding bool, nonfinite and coercion."""
    if not isinstance(value, Real) or isinstance(value, bool):
        return False
    try:
        return math.isfinite(value)
    except (OverflowError, ValueError, TypeError):
        return False


def validate_number(
    value: Any,
    field: str,
    *,
    minimum: float | None = None,
    maximum: float | None = None,
    strict_minimum: bool = False,
) -> list[str]:
    if not finite_number(value):
        return [f"{field} must be a finite real number (not boolean)."]
    if minimum is not None and (value <= minimum if strict_minimum else value < minimum):
        op = ">" if strict_minimum else ">="
        return [f"{field} must be {op} {minimum}."]
    if maximum is not None and value > maximum:
        return [f"{field} must be <= {maximum}."]
    return []


def parse_pressure_unit(unit: Any) -> PressureUnit | None:
    if not isinstance(unit, str):
        return None
    return {
        "psi": PressureUnit.PSI,
        "kpa": PressureUnit.KPA,
        "atm": PressureUnit.ATM,
        "pa": PressureUnit.PA,
        "bar": PressureUnit.BAR,
    }.get(unit.strip().lower())


def parse_oxygen_unit(unit: Any) -> OxygenUnit | None:
    if not isinstance(unit, str):
        return None
    return {
        "percent": OxygenUnit.PERCENT,
        "fraction": OxygenUnit.FRACTION,
    }.get(unit.strip().lower())
