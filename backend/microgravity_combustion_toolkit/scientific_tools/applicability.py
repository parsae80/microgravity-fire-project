"""DEPRECATED compatibility wrapper. New calls use scientific_tools.prediction.

Old `target` labels are preserved for existing clients. For the droplet case,
this delegates to the authoritative full-case gate (strict zero-flow policy).
It cannot opt in to near-quiescent flow; use the modern API for that.
"""
from __future__ import annotations

import warnings
from typing import Literal

from pydantic import BaseModel, ConfigDict

from .cases import ExperimentCase

Target = Literal[
    "droplet_d2_baseline", "droplet_prediction", "solid_flame_spread",
    "gas_diffusion_flame", "smoke_detection", "suppressant_effectiveness",
    "spacecraft_fire_risk",
]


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
    """Translate the modern gate to legacy labels; retained for old integrations only.

    Does NOT independently approve any baseline or model. New integrations must
    use scientific_tools.prediction.assess_model_applicability(case, model_id).
    """
    if target not in Target.__args__:
        raise ValueError(f"Unknown target {target!r}; must be one of {Target.__args__}")
    warnings.warn(
        "scientific_tools.assess_model_applicability(case, target) is deprecated. "
        "Use scientific_tools.prediction.assess_model_applicability(case, model_id) "
        "or the bridge tool with an exact model_id.",
        DeprecationWarning, stacklevel=2,
    )
    from .prediction import assess_model_applicability as modern_gate

    target_models = {
        "droplet_d2_baseline": "idealized_constant_K_d2_law",
        "droplet_prediction": "droplet_history_predictor",
        "solid_flame_spread": "solid_fuel_spread_tendency",
        "spacecraft_fire_risk": "spacecraft_fire_risk",
    }
    modern_id = target_models.get(target)
    modern = modern_gate(case, modern_id) if modern_id else None
    eligible = modern is not None and modern.decision == "research_only"
    status: Literal["supported_for_calculation", "illustrative_only", "unsupported"] = (
        "illustrative_only" if eligible and case.origin == "synthetic" else
        "supported_for_calculation" if eligible else "unsupported"
    )
    if modern:
        missing = tuple(
            "Gas flow speed and direction (flow.speed)" if item.startswith("flow.speed") else item
            for item in modern.missing_inputs
        )
        reasons = modern.out_of_domain + modern.reasoning + modern.warnings
        limitations = modern.limitations + (
            "Legacy output: consult the modern gate decision for full applicability.",
        )
    else:
        missing = ()
        reasons = (f"No implemented, validated prediction for legacy target '{target}'.",)
        limitations = ("Legacy target labels have no complete model-specific gate.",)
    return ApplicabilityReport(
        case_id=case.case_id, target=target, status=status,
        missing_inputs=missing, reasons=reasons,
        model_id=modern.model_id if eligible else None, prediction_available=False,
        limitations=limitations + (
            "No ignition, extinction, spread, cool-flame or spacecraft fire-risk prediction.",
            "Do not use for safety-critical decisions.",
        ),
    )
