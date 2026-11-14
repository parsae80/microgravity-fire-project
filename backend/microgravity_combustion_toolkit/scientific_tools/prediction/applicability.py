"""Prediction-phase applicability gate: verifies prerequisites, never predicts a fire.

This is separate from ``scientific_tools.applicability`` (the v0.3.0 legacy
experimental-target screener) so old integrations remain compatible.
"""
from __future__ import annotations

import hashlib
import json

from ..cases import ExperimentCase
from .contracts import ApplicabilityAssessment
from .registry import get_model
from .validation_registry import get_validation_record

_G0_M_S2 = 9.80665
_MAX_RESIDUAL_G = 1e-3  # administrative screening convention; NOT a flame-physics boundary


def assess_model_applicability(case: ExperimentCase, model_id: str) -> ApplicabilityAssessment:
    """Check a COMPLETE validated ExperimentCase and an EXACT registered model ID.

    - Research only: constant-K d² arithmetic with all specified prerequisites.
    - Blocked: any incomplete/out-of-scope baseline or any future model.
    - Never returns empirical confidence, safety approval, or flame predictions.
    """
    if not isinstance(case, ExperimentCase):
        raise TypeError("case must be an already validated ExperimentCase.")
    model = get_model(model_id)
    validation = get_validation_record(model_id)
    missing: list[str] = []
    out_of_domain: list[str] = []
    rationale: list[str] = []
    evidence_ids: list[str] = []

    if model.implementation_status == "not_implemented":
        rationale.append(
            "This candidate has no executable predictor, calibrated parameters, "
            "independent validation, or established input domain."
        )
        rationale.append("Do not replace it with a differently named model or a fire-risk heuristic.")
    else:
        if case.geometry.kind != "single_droplet" or case.fuel.phase != "liquid":
            out_of_domain.append("geometry.kind and fuel.phase must be single_droplet/liquid.")
        if case.geometry.initial_diameter is None:
            missing.append("geometry.initial_diameter")
        if case.flow.speed is None:
            missing.append("flow.speed (explicitly measured quiescent value required)")
        elif case.flow.speed.si_value != 0 or case.flow.direction != "quiescent":
            out_of_domain.append("Nonzero forced flow is outside this project's constant-K baseline gate.")
        if case.flow.time_basis != "steady":
            out_of_domain.append("flow.time_basis must be steady for this baseline screening.")
        if case.gravity.effective_acceleration is None:
            missing.append("gravity.effective_acceleration (effective residual sample-frame value)")
        elif case.gravity.measurement_basis != "effective_residual":
            out_of_domain.append("gravity.measurement_basis must be effective_residual, not surface gravity.")
        elif case.gravity.effective_acceleration.si_value > _MAX_RESIDUAL_G * _G0_M_S2:
            out_of_domain.append(
                "Effective acceleration is outside the project <=1e-3 g0 baseline screening convention "
                "(not a physical transition threshold)."
            )
        if case.atmosphere.composition_map()["O2"] == 0:
            out_of_domain.append("Reported oxygen is zero; do not describe diameter change as fuel combustion.")
        coefficients = [
            m for m in case.measurements
            if m.variable == "d2_coefficient" and m.quantity is not None
            and m.quantity.dimension == "d2_rate" and m.quantity.si_value > 0
        ]
        if not coefficients:
            missing.append("measurements: positive d2_coefficient (d2_rate) with source_id")
        elif len(coefficients) != 1:
            out_of_domain.append("Multiple positive d2_coefficient records: select/justify one outside this gate.")
        else:
            evidence_ids.append(coefficients[0].source_id)
            if coefficients[0].uncertainty.kind == "not_reported":
                rationale.append("The d² coefficient has no reported uncertainty; uncertainty is not quantified.")
            rationale.append(
                "A coefficient appears in a source-linked case record, but this check cannot authenticate "
                "the source, its fit quality, or its applicability to these exact conditions."
            )
        rationale.append(
            "Screened for constant-K diameter/time arithmetic only. This does not establish "
            "hot-flame extinction, cool-flame absence, or droplet disappearance time."
        )

    eligible = model.implementation_status == "math_only" and not (missing or out_of_domain)
    if case.origin == "synthetic":
        rationale.append("The case is synthetic: its values are not NASA experimental evidence.")
    else:
        rationale.append("An external source identifier is not proof of independent model validation.")
    rationale.append("A software unit-test pass does not validate physical predictions.")

    canonical_json = json.dumps(
        case.model_dump(mode="json"), ensure_ascii=False, sort_keys=True,
        separators=(",", ":"), allow_nan=False,
    )
    case_sha256 = hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()
    return ApplicabilityAssessment(
        case_id=case.case_id, case_sha256=case_sha256, case_origin=case.origin,
        model_id=model.model_id, model_version=model.model_version,
        decision="research_only" if eligible else "blocked",
        baseline_arithmetic_eligible=eligible,
        implementation_status=model.implementation_status,
        domain_of_validity=model.domain_description,
        validation_evidence_status=validation.status,
        validation_dataset_ids=validation.dataset_ids,
        independent_holdout_by_run=validation.independent_holdout_by_run,
        missing_inputs=tuple(missing), out_of_domain=tuple(out_of_domain),
        reasoning=tuple(rationale), unmodeled_physics=model.excluded_or_unresolved_physics,
        evidence_source_ids=tuple(evidence_ids),
        confidence_statement=(
            "No empirical predictive confidence is established. No model has passed independent, "
            "run-held-out validation in this release."
        ),
        uncertainty_statement=(
            "No predictive error bars or calibrated uncertainty are available. "
            "A reported coefficient uncertainty, if present, is not a prediction interval."
        ),
        limitations=(
            "This is an input/domain and implementation-status check, not a scientific prediction.",
            "No NASA data have been imported or independently checked by this package.",
            "NASA-STD-6001 Test 1 does not by itself certify microgravity flammability.",
            "No safety-critical use, certification, or suppression recommendation is supported.",
        ),
    )
