"""Fail-closed model gate; no empirical flame or safety prediction is made here.

This gate is separate from the older scientific_tools.applicability target screener.
Reference-condition tolerances address numeric rounding only, NOT empirically
validated coefficient transfer. Optional near-quiescent flow is an explicitly
opted-in project convenience, not a physical regime boundary.
"""
from __future__ import annotations

import hashlib
import json
import math
import unicodedata

from ..cases import ExperimentCase
from ..provenance import CoefficientConditions
from .contracts import ApplicabilityAssessment
from .registry import get_model
from .validation_registry import get_validation_record

_G0_M_S2 = 9.80665
_MAX_RESIDUAL_G = 1e-3  # project convention, size-blind; NOT a flame boundary
_MAX_OPT_IN_FLOW_M_S = 0.01  # 1 cm/s project convention, NOT a validated flow regime boundary
_LOW_FLOW_WARNING = (
    "Flow is low but non-zero. Constant-K assumption has additional uncertainty. "
    "This is for research insight only."
)
_MATCH_REL_TOL = 1e-9   # floating-point/unit conversion tolerance, NOT physics
_MATCH_ABS_FRACTION = 1e-9


def _nfc(value: object) -> object:
    """Normalize Unicode strings and object keys before canonical case hashing."""
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value)
    if isinstance(value, list):
        return [_nfc(item) for item in value]
    if isinstance(value, tuple):
        return [_nfc(item) for item in value]
    if isinstance(value, dict):
        return {_nfc(k): _nfc(v) for k, v in value.items()}
    return value


def _case_sha256(case: ExperimentCase) -> str:
    try:
        normalized = _nfc(case.model_dump(mode="json"))
        encoded = json.dumps(normalized, ensure_ascii=False, sort_keys=True,
                             separators=(",", ":"), allow_nan=False).encode("utf-8")
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError("Cannot hash invalid or non-finite experiment-case data.") from exc
    return hashlib.sha256(encoded).hexdigest()


def _compare_conditions(
    case: ExperimentCase, ref: CoefficientConditions,
    missing: list[str], out_of_domain: list[str], rationale: list[str],
) -> None:
    """Require complete matching coefficient metadata; never transfer K by guesswork."""
    prefix = "measurements.d2_coefficient.coefficient_conditions"

    if ref.fuel_name is None or not ref.fuel_name.strip():
        missing.append(f"{prefix}.fuel_name")
    elif unicodedata.normalize("NFC", ref.fuel_name).strip().casefold() != unicodedata.normalize(
        "NFC", case.fuel.name
    ).strip().casefold():
        out_of_domain.append("Coefficient reference fuel name differs from case fuel.")
    if not ref.chemical_identifier or not ref.chemical_identifier.strip():
        missing.append(f"{prefix}.chemical_identifier")
    elif not case.fuel.chemical_identifier or not case.fuel.chemical_identifier.strip():
        missing.append("fuel.chemical_identifier (required to match coefficient fuel)")
    elif ref.chemical_identifier.strip() != case.fuel.chemical_identifier.strip():
        out_of_domain.append("Coefficient reference fuel chemical identifier differs from case.")
    if ref.fuel_composition_type == "not_reported":
        missing.append(f"{prefix}.fuel_composition_type")
    elif ref.fuel_composition_type != case.fuel.composition_type:
        out_of_domain.append("Coefficient reference fuel composition type differs from case.")

    if ref.support == "not_reported":
        missing.append(f"{prefix}.support")
    elif ref.support != case.geometry.support:
        out_of_domain.append("Coefficient support differs from droplet support (free/tethered).")

    fields = (
        ("initial_diameter", ref.initial_diameter, case.geometry.initial_diameter),
        ("pressure", ref.pressure, case.atmosphere.pressure),
        ("temperature", ref.temperature, case.atmosphere.temperature),
        ("flow_speed", ref.flow_speed, case.flow.speed),
        ("effective_acceleration", ref.effective_acceleration, case.gravity.effective_acceleration),
    )
    for label, observed, requested in fields:
        if observed is None:
            missing.append(f"{prefix}.{label}")
        elif requested is None:
            missing.append(f"case.{label} (required to match coefficient conditions)")
        elif not math.isclose(observed.si_value, requested.si_value, rel_tol=_MATCH_REL_TOL,
                              abs_tol=0.0):
            out_of_domain.append(f"Coefficient reference {label} differs from case {label}.")

    if ref.pressure_reference == "not_reported":
        missing.append(f"{prefix}.pressure_reference")
    elif ref.pressure_reference != "absolute":
        out_of_domain.append("Coefficient pressure reference must be absolute, not gauge.")
    if not ref.flow_reference_frame or not ref.flow_reference_frame.strip():
        missing.append(f"{prefix}.flow_reference_frame")
    elif ref.flow_reference_frame.strip().casefold() != case.flow.reference_frame.strip().casefold():
        out_of_domain.append("Coefficient flow reference frame differs from case.")
    if ref.flow_direction == "unknown":
        missing.append(f"{prefix}.flow_direction")
    elif ref.flow_direction != case.flow.direction:
        out_of_domain.append("Coefficient reference flow direction differs from case.")
    if ref.gravity_measurement_basis == "not_reported":
        missing.append(f"{prefix}.gravity_measurement_basis")
    elif ref.gravity_measurement_basis != case.gravity.measurement_basis:
        out_of_domain.append("Coefficient gravity measurement basis differs from case.")

    if not ref.gas_composition_location or not ref.gas_composition_location.strip():
        missing.append(f"{prefix}.gas_composition_location")
    elif ref.gas_composition_location.strip().casefold() != case.atmosphere.composition_location.strip().casefold():
        out_of_domain.append("Coefficient reference gas-composition location differs from case.")
    if ref.species_mole_fractions is None:
        missing.append(f"{prefix}.species_mole_fractions (full atmosphere)")
    else:
        ref_gas = {s.species: s.mole_fraction for s in ref.species_mole_fractions}
        case_gas = case.atmosphere.composition_map()
        if ref_gas.keys() != case_gas.keys() or any(
            not math.isclose(ref_gas[s], case_gas[s], rel_tol=0.0, abs_tol=_MATCH_ABS_FRACTION)
            for s in ref_gas.keys() & case_gas.keys()
        ):
            out_of_domain.append(
                "Coefficient reference gas composition differs from case (oxygen and every diluent must match)."
            )
    if ref.burning_regime == "not_reported":
        missing.append(f"{prefix}.burning_regime")
    elif ref.burning_regime != "hot_flame":
        out_of_domain.append(
            "Coefficient is not a documented hot-flame d² fit; cool-flame and evaporation rates cannot be substituted."
        )
    if ref.fit_excludes_initial_transient is None:
        missing.append(f"{prefix}.fit_excludes_initial_transient")
    elif ref.fit_excludes_initial_transient is not True:
        out_of_domain.append("Coefficient fit includes initial heating; constant-K baseline starts after transients.")
    if ref.sooting_observation != "absent":
        rationale.append(
            "Soot formation is present or not confirmed absent in the coefficient record; "
            "its time-dependent radiation/heat-transfer effects are not modeled."
        )
    rationale.append(
        "Reference conditions must match case conditions; only numerical rounding is tolerated. "
        "This is a conservative screening rule, not a validated coefficient-transfer range."
    )


def assess_model_applicability(
    case: ExperimentCase, model_id: str, *, allow_near_quiescent_flow: bool = False
) -> ApplicabilityAssessment:
    """Evaluate an exact registered model on a complete ExperimentCase.

    Default: require zero sample-relative flow. For positive flow up to 0.01 m/s,
    an explicit opt-in can permit only research arithmetic when the coefficient
    reference flow/direction also match. The bound is NOT a validated threshold.
    ``blocked`` forbids substituting unrelated calculations for a prediction.
    """
    if not isinstance(case, ExperimentCase):
        raise TypeError("case must be an already validated ExperimentCase.")
    if type(allow_near_quiescent_flow) is not bool:
        raise TypeError("allow_near_quiescent_flow must be a boolean; default is false.")
    model = get_model(model_id)
    validation = get_validation_record(model_id)
    missing: list[str] = []
    out_of_domain: list[str] = []
    rationale: list[str] = []
    evidence_ids: list[str] = []
    warnings: list[str] = []

    if model.implementation_status == "not_implemented":
        rationale.append(
            "This candidate is not implemented and has no registered independent validation. "
            "Do not substitute a different calculator or fire-risk heuristic."
        )
    elif model.implementation_status in ("diagnostic_only", "evidence_only"):
        rationale.append(
            "This is a nonpredictive scientific diagnostic or evidence matcher with independent "
            "per-tool input checks. An ExperimentCase alone cannot approve or deny its execution. "
            "Call the matching tool directly with its declared inputs and inspect its status."
        )
        rationale.append("This deferral does not approve any flame or safety prediction.")
    elif model.implementation_status == "math_only" and model.model_id == "idealized_constant_K_d2_law":
        if case.geometry.kind != "single_droplet" or case.fuel.phase != "liquid":
            out_of_domain.append("Only a single spherical liquid droplet is screened.")
        if case.fuel.composition_type == "not_reported":
            missing.append("fuel.composition_type (single-component or mixture)")
        elif case.fuel.composition_type != "single_component":
            out_of_domain.append("Multicomponent liquid fuels are outside this constant-K baseline.")
        if case.geometry.initial_diameter is None:
            missing.append("geometry.initial_diameter")
        if case.flow.reference_frame.strip().casefold() != "sample-relative":
            out_of_domain.append("flow.reference_frame must be 'sample-relative' for the constant-K droplet baseline.")
        if case.flow.speed is None:
            missing.append("flow.speed (measured sample-relative quiescence)")
        elif case.flow.speed.si_value > 0:
            if not allow_near_quiescent_flow:
                out_of_domain.append(
                    "Nonzero sample-relative flow: strict-zero default. To assess a documented "
                    "flow up to 0.01 m/s (1 cm/s), explicitly set allow_near_quiescent_flow=true."
                )
            elif case.flow.speed.si_value > _MAX_OPT_IN_FLOW_M_S:
                out_of_domain.append(
                    "Sample-relative flow exceeds 0.01 m/s (1 cm/s), the project's optional "
                    "near-quiescent cap. No flame-regime limit is implied."
                )
            else:
                warnings.append(_LOW_FLOW_WARNING)
                rationale.append(
                    "Near-quiescent flow opt-in uses a project-defined 0.01 m/s cap, NOT an "
                    "experimentally validated regime boundary. A matched, source-linked "
                    "coefficient is still required; never transfer K from zero-flow conditions."
                )
        if case.flow.speed is not None and case.flow.speed.si_value > 0:
            rationale.append(
                "Weak flow changes convective oxygen transport and heat exchange in low gravity. "
                "See NASA PSI FLEX (PSI-69) droplet studies and BASS/SoFIE weak-flow solid-fuel studies "
                "for relevant research context, not validated matching evidence."
            )
        if case.flow.time_basis != "steady":
            out_of_domain.append("flow.time_basis must be steady.")
        if case.gravity.effective_acceleration is None:
            missing.append("gravity.effective_acceleration (effective residual sample-frame value)")
        elif case.gravity.measurement_basis != "effective_residual":
            out_of_domain.append("gravity.measurement_basis must be effective_residual.")
        elif case.gravity.effective_acceleration.si_value > _MAX_RESIDUAL_G * _G0_M_S2:
            out_of_domain.append(
                "Effective acceleration exceeds the project <=1e-3 g0 screening convention; "
                "this is NOT a flame regime threshold."
            )
        rationale.append(
            "The <=1e-3 g0 screening convention is size-blind. Buoyancy coupling can grow with "
            "approximately g*d³; a Grashof limit would need documented gas properties, "
            "temperature/density contrast and a validated cutoff. None are supplied here."
        )
        if case.gravity.jitter_characterization != "measured":
            rationale.append("Residual g-jitter is not quantified; possible unsteadiness is excluded.")
        oxygen = case.atmosphere.composition_map().get("O2")
        if oxygen is None:
            missing.append("atmosphere.species_mole_fractions: explicit O2 mole fraction")
        elif oxygen == 0:
            out_of_domain.append("Reported oxygen is zero; do not describe diameter change as fuel combustion.")

        coefficient_records = [m for m in case.measurements if m.variable == "d2_coefficient"]
        if not coefficient_records:
            missing.append("measurements.d2_coefficient")
        elif len(coefficient_records) != 1:
            out_of_domain.append("Multiple d2_coefficient records: explicitly resolve the ambiguity.")
        else:
            coef = coefficient_records[0]
            if coef.quantity is None:
                out_of_domain.append("d2_coefficient must be numeric, not a state label.")
            elif coef.quantity.dimension != "d2_rate":
                out_of_domain.append("d2_coefficient has an invalid dimension; expected d2_rate.")
            elif coef.quantity.si_value <= 0:
                out_of_domain.append("d2_coefficient must be positive; zero or negative is invalid.")
            if not coef.source_id or not coef.source_id.strip():
                out_of_domain.append("d2_coefficient has a blank source_id.")
            else:
                source = next((s for s in case.sources if s.source_id == coef.source_id), None)
                if source is None:
                    out_of_domain.append("d2_coefficient source_id does not refer to a case source.")
                else:
                    evidence_ids.append(source.source_id)
                    rationale.append(
                        "A linked source ID identifies the supplied record; it does not authenticate "
                        "the coefficient or prove independent empirical validation."
                    )
            if coef.coefficient_conditions is None:
                missing.append("measurements.d2_coefficient.coefficient_conditions")
            else:
                _compare_conditions(case, coef.coefficient_conditions, missing, out_of_domain, rationale)
            if coef.uncertainty.kind == "not_reported":
                rationale.append("The coefficient uncertainty is not reported; no uncertainty interval is available.")
        rationale.append(
            "Only idealized constant-K diameter/time arithmetic is screened, not flame extinction, "
            "cool-flame behavior, physical burnout, or spacecraft fire safety."
        )
    else:
        rationale.append(
            f"Model '{model.model_id}' has unrecognized or unsupported implementation status "
            f"'{model.implementation_status}'. The gate fails closed pending a reviewed model-specific rule."
        )

    eligible = (model.implementation_status == "math_only"
                and model.model_id == "idealized_constant_K_d2_law"
                and not missing and not out_of_domain)
    if case.origin == "synthetic":
        rationale.append("Synthetic case: no NASA experimental evidence is implied.")
    elif case.origin == "experimental":
        rationale.append("Experimental source identifiers alone are not independent model validation.")
    else:
        raise ValueError("Unknown case.origin; cannot assess scientific provenance.")
    rationale.append("Passing software tests does not validate microgravity flame physics.")

    if validation.dataset_ids:
        dataset_note = (
            "Datasets are listed for this model, but independent predictive validation "
            "must be verified separately; this gate does not establish it."
        )
    else:
        dataset_note = "No independent validation dataset is registered for this model."

    gate_decision = (
        "research_only" if eligible else
        "defer_to_tool" if model.implementation_status in ("diagnostic_only", "evidence_only") else
        "blocked"
    )

    return ApplicabilityAssessment(
        case_id=case.case_id, case_sha256=_case_sha256(case), case_origin=case.origin,
        model_id=model.model_id, model_version=model.model_version,
        decision=gate_decision,
        baseline_arithmetic_eligible=eligible,
        flow_policy=(
            "opt_in_near_quiescent" if allow_near_quiescent_flow else "strict_zero"
        ) if model.model_id == "idealized_constant_K_d2_law" else "not_applicable",
        warnings=tuple(warnings),
        implementation_status=model.implementation_status,
        domain_of_validity=model.domain_description,
        validation_evidence_status=validation.status,
        validation_dataset_ids=validation.dataset_ids,
        independent_holdout_by_run=validation.independent_holdout_by_run,
        missing_inputs=tuple(missing), out_of_domain=tuple(out_of_domain),
        reasoning=tuple(rationale), unmodeled_physics=model.excluded_or_unresolved_physics,
        evidence_source_ids=tuple(evidence_ids),
        confidence_statement=(
            f"Validation status: {validation.status}. No calibrated predictive confidence "
            "is provided by this applicability gate."
        ),
        uncertainty_statement=(
            "No calibrated model prediction interval is available; uncertainty in an observed "
            "coefficient is not a prediction error interval."
        ),
        limitations=(
            "This is an input-domain screening result, not a scientific prediction.",
            dataset_note,
            "NASA-STD-6001 Test 1 does not alone certify microgravity flammability.",
            "No safety-critical use, certification, or suppression recommendation is supported.",
        ),
    )
