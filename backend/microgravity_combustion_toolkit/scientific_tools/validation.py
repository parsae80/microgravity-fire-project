"""Validation of measured or caller-provided experimental conditions."""

from __future__ import annotations

from ._checks import parse_pressure_unit, validate_number
from .models import ScientificResult


def validate_conditions(
    oxygen_fraction: float | None = None,
    oxygen_location: str | None = None,
    total_pressure: float | None = None,
    pressure_unit: str | None = None,
    gravity_g: float | None = None,
    fuel_name: str | None = None,
    require_oxygen: bool = False,
    require_pressure: bool = False,
    *,
    ambient_temperature_k: float | None = None,
    flow_velocity_m_s: float | None = None,
) -> ScientificResult:
    """Validate consistency of inputs, NOT flame support or hazard.

    - Oxygen is explicitly a gas-phase mole fraction.
    - Pressure is explicitly absolute (gauge inputs must be converted upstream).
    - Gravity is an effective acceleration magnitude in multiples of g0.
    - Flow velocity is nonnegative SPEED, not a signed vector component.
    """
    inputs = {
        "oxygen_fraction": oxygen_fraction, "oxygen_location": oxygen_location,
        "total_pressure": total_pressure, "pressure_unit": pressure_unit,
        "gravity_g": gravity_g, "fuel_name": fuel_name,
        "require_oxygen": require_oxygen, "require_pressure": require_pressure,
        "ambient_temperature_k": ambient_temperature_k, "flow_velocity_m_s": flow_velocity_m_s,
    }
    errors: list[str] = []
    warnings: list[str] = []
    for flag, name in ((require_oxygen, "require_oxygen"), (require_pressure, "require_pressure")):
        if not isinstance(flag, bool):
            errors.append(f"{name} must be boolean.")
    if oxygen_fraction is None:
        if require_oxygen:
            errors.append("oxygen_fraction is required but missing.")
        if oxygen_location is not None:
            warnings.append("oxygen_location provided without oxygen_fraction.")
    else:
        errors += validate_number(oxygen_fraction, "oxygen_fraction", minimum=0.0, maximum=1.0)
        if not isinstance(oxygen_location, str) or not oxygen_location.strip():
            errors.append("oxygen_location must be a non-empty label when oxygen_fraction is provided.")
    if total_pressure is None:
        if require_pressure:
            errors.append("total_pressure is required but missing.")
        if pressure_unit is not None:
            warnings.append("pressure_unit provided without total_pressure.")
    else:
        errors += validate_number(total_pressure, "total_pressure", minimum=0.0)
        if parse_pressure_unit(pressure_unit) is None:
            errors.append("pressure_unit is required and must be psi, kPa, atm, Pa, or bar.")
        if total_pressure == 0:
            warnings.append("Total absolute pressure is zero (vacuum limit).")
    if gravity_g is not None:
        errors += validate_number(gravity_g, "gravity_g", minimum=0.0)
    if fuel_name is not None and (not isinstance(fuel_name, str) or not fuel_name.strip()):
        errors.append("fuel_name must be a non-empty string when provided.")
    if ambient_temperature_k is not None:
        errors += validate_number(ambient_temperature_k, "ambient_temperature_k",
                                  minimum=0.0, strict_minimum=True)
    if flow_velocity_m_s is not None:
        errors += validate_number(flow_velocity_m_s, "flow_velocity_m_s", minimum=0.0)
    return ScientificResult(
        status="error" if errors else "success", result={"valid": not errors,
            "ready_for_partial_o2": not errors and oxygen_fraction is not None and total_pressure is not None},
        inputs=inputs, errors=errors, warnings=warnings,
        assumptions=["Pressure inputs represent absolute, not gauge, pressure.",
                     "Oxygen is specified as mole fraction; gravity is effective acceleration."],
        limitations=["Valid inputs do not imply that ignition, combustion, or flame propagation is possible.",
                     "Fuel phase, composition, geometry, flow field and radiation are not validated."],
        model_scope="input_validation",
    )
