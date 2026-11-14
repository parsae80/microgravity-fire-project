"""Fail-closed model applicability routing, not a flame or hazard predictor."""
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, ConfigDict

from .cases import ExperimentCase

Target = Literal["droplet_d2_baseline", "droplet_prediction", "solid_flame_spread",
                 "gas_diffusion_flame", "smoke_detection", "suppressant_effectiveness",
                 "spacecraft_fire_risk"]


class ApplicabilityReport(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    case_id: str
    target: Target
    status: Literal["supported_for_calculation", "illustrative_only", "unsupported"]
    missing_inputs: tuple[str, ...]
    reasons: tuple[str, ...]
    prediction_available: bool = False
    model_id: str | None = None
    limitations: tuple[str, ...]


def assess_model_applicability(case: ExperimentCase, target: Target) -> ApplicabilityReport:
    """Only d² arithmetic may be eligible; NO real flame/safety predictive target is supported.

    Requires a documented, source-linked d² rate in measurement records. For
    synthetic records this supports only an illustrative curve.
    """
    if target not in Target.__args__:
        raise ValueError(f"Unknown target {target!r}; must be one of {Target.__args__}")
    missing: list[str] = []
    reasons: list[str] = []
    status: Literal["supported_for_calculation", "illustrative_only", "unsupported"] = "unsupported"
    model_id = None
    if target == "droplet_d2_baseline":
        if case.geometry.kind != "single_droplet" or case.fuel.phase != "liquid":
            reasons.append("d² baseline is for isolated liquid droplets, not solid/gas flames.")
        if case.gravity.effective_acceleration is None:
            missing.append("Effective residual acceleration measurement")
        elif (case.gravity.measurement_basis != "effective_residual" or
              case.gravity.effective_acceleration.si_value > 1e-3 * 9.80665):
            reasons.append("This toolkit has not verified the d² baseline for this effective-gravity regime.")
        if case.flow.speed is None:
            missing.append("Gas flow speed and direction")
        elif case.flow.speed.si_value > 0:
            reasons.append("Forced gas flow requires a separately justified d² model and coefficient.")
        coefficients = [m for m in case.measurements if m.variable == "d2_coefficient"
                        and m.quantity is not None and m.quantity.dimension == "d2_rate"
                        and m.quantity.value > 0]
        if not coefficients:
            missing.append("Source-linked, condition-specific positive d2_coefficient measurement (d2_rate units)")
        if not reasons and not missing:
            status = "illustrative_only" if case.origin == "synthetic" else "supported_for_calculation"
            model_id = "idealized_constant_K_d2_law"
            reasons.append("Only idealized diameter/time arithmetic is eligible; no flame prediction is inferred.")
    else:
        reasons.append(f"No validated implementation exists for '{target}' in v0.3.0.")
        if case.gravity.measurement_basis == "surface_acceleration":
            reasons.append("Microgravity datasets must not be directly extrapolated to lunar/Martian gravity.")
    return ApplicabilityReport(
        case_id=case.case_id, target=target, status=status,
        missing_inputs=tuple(missing), reasons=tuple(reasons), model_id=model_id,
        prediction_available=False,
        limitations=("No flame ignition, extinction, spread, cool-flame state or spacecraft hazard is predicted.",
                     "NASA-STD-6001 Earth-test assumptions are not a microgravity safety certification.")
    )
