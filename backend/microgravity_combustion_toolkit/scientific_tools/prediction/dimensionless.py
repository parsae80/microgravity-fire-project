"""Grashof, Reynolds, and Richardson diagnostics, not flame-regime predictions."""
from __future__ import annotations

import math
import json
from pydantic import BaseModel, ConfigDict, Field, model_validator, ValidationError
from ..quantities import FiniteReal
from .outcomes import ToolOutcome, input_error


class TransportInputs(BaseModel):
    """SI-only inputs. Optional measurements stay missing, never zero-filled."""
    model_config = ConfigDict(frozen=True, extra="forbid", strict=True)
    characteristic_length_m: FiniteReal | None = None
    acceleration_m_s2: FiniteReal | None = None
    temperature_difference_K: FiniteReal | None = None
    thermal_expansion_per_K: FiniteReal | None = None
    kinematic_viscosity_m2_s: FiniteReal | None = None
    flow_speed_m_s: FiniteReal | None = None
    property_source_id: str | None = None
    characteristic_length_basis: str | None = None
    temperature_difference_basis: str | None = None
    acceleration_basis: str | None = None
    flow_reference_frame: str | None = None

    @model_validator(mode="after")
    def check_ranges(self) -> "TransportInputs":
        strictly_positive = ("characteristic_length_m", "thermal_expansion_per_K", "kinematic_viscosity_m2_s")
        for name in strictly_positive:
            value = getattr(self, name)
            if value is not None and value <= 0:
                raise ValueError(f"{name} must be positive.")
        for name in ("acceleration_m_s2", "temperature_difference_K", "flow_speed_m_s"):
            value = getattr(self, name)
            if value is not None and value < 0:
                raise ValueError(f"{name} must be nonnegative.")
        for name in (
            "property_source_id", "characteristic_length_basis", "temperature_difference_basis",
            "acceleration_basis", "flow_reference_frame",
        ):
            value = getattr(self, name)
            if value is not None and not value.strip():
                raise ValueError(f"{name} must not be blank.")
        return self


def calculate_transport_screening(inputs: TransportInputs | dict) -> ToolOutcome:
    """Compute Gr and Re, then Ri where Re>0; do not infer physical regimes.

    Returns a partial outcome when flow is unknown; Ri is undefined at U=0.
    Uses magnitudes only, with supplied properties and geometrical definitions.
    """
    tool = "calculate_transport_screening"
    try:
        item = inputs if isinstance(inputs, TransportInputs) else TransportInputs.model_validate_json(json.dumps(inputs, allow_nan=False))
    except (ValidationError, ValueError, TypeError) as exc:
        return input_error(tool, exc)
    required = (
        "characteristic_length_m", "acceleration_m_s2", "temperature_difference_K",
        "thermal_expansion_per_K", "kinematic_viscosity_m2_s", "property_source_id",
        "characteristic_length_basis", "temperature_difference_basis", "acceleration_basis",
    )
    missing = tuple(name for name in required if getattr(item, name) is None)
    if missing:
        return ToolOutcome(
            tool=tool, status="insufficient_inputs", missing_inputs=missing,
            limitations=("Gas properties and geometry are not inferred from fuel or oxygen alone.",),
            suggested_next_action="supply_inputs", validation_status="not_applicable",
        )
    length = item.characteristic_length_m
    nu = item.kinematic_viscosity_m2_s
    try:
        gr = (item.acceleration_m_s2 * item.thermal_expansion_per_K
              * item.temperature_difference_K * (length / nu)**2 * length)
    except (OverflowError, ZeroDivisionError):
        return input_error(tool, ValueError("Grashof calculation overflowed; check scales and units."))
    if not math.isfinite(gr):
        return input_error(tool, ValueError("Grashof calculation overflowed; check scale and units."))
    re = None
    ri = None
    reason = None
    if item.flow_speed_m_s is not None:
        if item.flow_reference_frame is None:
            return ToolOutcome(
                status="partial", tool=tool, result={"Gr": gr, "Re": None, "Ri": None, "Ri_reason": "flow reference frame missing"},
                missing_inputs=("flow_reference_frame",),
                validation_status="not_applicable", suggested_next_action="supply_inputs",
                scientific_basis=("Gr = g beta |delta T| L^3 / nu^2.",),
                limitations=("Gr alone does not classify the flame regime.",),
            )
        try:
            re = item.flow_speed_m_s * length / nu
        except (OverflowError, ZeroDivisionError):
            return input_error(tool, ValueError("Reynolds calculation overflowed; check scales and units."))
        if not math.isfinite(re):
            return input_error(tool, ValueError("Reynolds calculation overflowed; check inputs."))
        if re == 0:
            reason = "undefined_at_zero_reynolds; no finite Ri is reported"
        else:
            denominator = re * re
            if denominator == 0:
                reason = "undefined_due_to_reynolds_square_underflow"
            else:
                ri = gr / denominator
                if not math.isfinite(ri):
                    return input_error(tool, ValueError("Richardson calculation overflowed; no reliable finite ratio."))
    status = "success" if re is not None else "partial"
    return ToolOutcome(
        status=status, tool=tool,
        result={"Gr": gr, "Re": re, "Ri": ri, "Ri_reason": reason,
                "characteristic_length_m": length, "property_source_id": item.property_source_id},
        missing_inputs=("flow_speed_m_s", "flow_reference_frame") if re is None else (),
        assumptions=(
            "A single user-defined characteristic length and property state are used.",
            "Temperature contrast, acceleration, and flow are magnitudes; directions and time variability are not modeled.",
        ),
        scientific_basis=(
            "Gr = g beta |delta T| L^3 / nu^2.",
            "Re = U L / nu; Ri = Gr / Re^2 only when Re > 0.",
        ),
        limitations=(
            "No validated Gr/Ri cutoff or flame-regime label is supplied.",
            "Near-zero flow can make Ri numerically large; a large Ri is not proof of dominant buoyancy in quiescent microgravity.",
            "Gas-property values and their sources are provided by the caller, not independently verified.",
        ),
        validation_status="not_applicable",
        suggested_next_action="supply_inputs" if status == "partial" else "none",
    )
