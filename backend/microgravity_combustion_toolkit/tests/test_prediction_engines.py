"""Independent engine tests: no NASA results or predictive validation implied."""
from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from orchestrator_bridge import execute_tool
from scientific_tools.prediction import (
    TransportInputs, calculate_transport_screening, CoolFlameConditions,
    CoolFlameObservation, flag_possible_cool_flame_regime,
    CoefficientTransferQuery, assess_coefficient_transfer, ValidatedTransferWindow,
    EvidenceBundle, load_evidence_bundle, assess_model_applicability,
)
from scientific_tools import ExperimentCase

BASE = Path(__file__).parents[1]


def diagnostic():
    return dict(
        characteristic_length_m=0.001, acceleration_m_s2=0.0001,
        temperature_difference_K=120, thermal_expansion_per_K=0.003,
        kinematic_viscosity_m2_s=1.8e-5, flow_speed_m_s=0.004,
        property_source_id="SYNTHETIC-PROPERTIES", characteristic_length_basis="initial droplet diameter",
        temperature_difference_basis="illustrative hot gas minus chamber reference",
        acceleration_basis="effective residual sample frame", flow_reference_frame="sample-relative",
    )


def conditions():
    return dict(
        fuel_identifier="synthetic-fuel", fuel_phase="liquid", geometry_kind="single_droplet",
        fuel_composition_type="single_component", gas_composition_location="bulk chamber",
        flow_reference_frame="sample-relative", initial_diameter_m=0.001,
        pressure_pa=101325.0, pressure_reference="absolute", temperature_k=300.0,
        gas_mole_fractions={"O2": 0.21, "N2": 0.79}, support="free",
        flow_speed_m_s=0.0, flow_direction="quiescent",
        gravity_m_s2=0.0001, gravity_basis="effective_residual",
    )


def observation(state="present", *, origin="experimental", review="reviewed", run="R1"):
    return dict(
        source_id="SOURCE-1", run_id=run, origin=origin,
        review_status=review, conditions=conditions(), cool_flame_state=state,
        observation_method="documented optical/chemical diagnostics",
        source_locator="DOI:example-doi-not-real" if origin == "experimental" else None,
    )


def transfer_query():
    base = conditions() | dict(
        burning_regime="hot_flame", fuel_composition_type="single_component",
        fit_excludes_initial_transient=True,
    )
    return dict(source=base, target=copy.deepcopy(base), coefficient_m2_s=4e-7,
                coefficient_source_id="K-SYNTH", source_run_id="FIT-RUN")


def window():
    ranges = {
        "initial_diameter_m": {"low": 0.0008, "high": 0.0015},
        "pressure_pa": {"low": 80000., "high": 110000.},
        "temperature_k": {"low": 290., "high": 315.},
        "flow_speed_m_s": {"low": 0., "high": 0.},
        "gravity_m_s2": {"low": 0., "high": 0.0005},
        "O2_mole_fraction": {"low": 0.18, "high": 0.25},
    }
    return dict(
        window_id="SYNTHETIC-WINDOW", model_version="synthetic-v1",
        fuel_identifier="synthetic-fuel", gas_composition_location="bulk chamber",
        flow_reference_frame="sample-relative", fuel_composition_type="single_component",
        burning_regime="hot_flame", support="free", flow_direction="quiescent",
        gravity_basis="effective_residual", gas_species=["O2", "N2"],
        gas_fraction_ranges={"O2": {"low": 0.18, "high": 0.25},
                             "N2": {"low": 0.75, "high": 0.82}},
        numeric_ranges=ranges, dataset_ids=["SYNTHETIC-ONLY"],
        calibration_run_ids=["FIT-RUN"], holdout_run_ids=["HOLDOUT-1", "HOLDOUT-2"],
        observed_max_relative_error=0.06, accepted_max_relative_error=0.10,
        reviewed_by="Synthetic fixture", review_reference="SYNTHETIC-ONLY-TEST",
    )


def test_dimensionless_values_and_no_physical_classification():
    d = diagnostic()
    report = calculate_transport_screening(d)
    assert report.status == "success"
    assert report.result["Re"] == pytest.approx(d["flow_speed_m_s"] * d["characteristic_length_m"] / d["kinematic_viscosity_m2_s"])
    expected_gr = (d["acceleration_m_s2"] * d["thermal_expansion_per_K"]
                   * d["temperature_difference_K"] * d["characteristic_length_m"]**3
                   / d["kinematic_viscosity_m2_s"]**2)
    assert report.result["Gr"] == pytest.approx(expected_gr)
    assert report.result["Ri"] == pytest.approx(expected_gr / report.result["Re"]**2)
    assert "regime" not in report.result
    assert report.validation_status == "not_applicable"


def test_zero_flow_ri_undefined_and_missing_flow_partial():
    d = diagnostic(); d["flow_speed_m_s"] = 0
    report = calculate_transport_screening(d)
    assert report.status == "success" and report.result["Re"] == 0
    assert report.result["Ri"] is None
    assert "zero_reynolds" in report.result["Ri_reason"]
    d["flow_speed_m_s"] = None
    report = calculate_transport_screening(d)
    assert report.status == "partial" and report.result["Gr"] > 0
    assert "flow_speed_m_s" in report.missing_inputs


def test_invalid_properties_and_no_invented_values():
    d = diagnostic(); d["kinematic_viscosity_m2_s"] = 0
    assert calculate_transport_screening(d).status == "invalid_input"
    d = diagnostic(); del d["thermal_expansion_per_K"]
    r = calculate_transport_screening(d)
    assert r.status == "insufficient_inputs" and r.result is None
    d = diagnostic(); d["acceleration_m_s2"] = float("nan")
    assert calculate_transport_screening(d).status == "invalid_input"
    d = diagnostic(); d["kinematic_viscosity_m2_s"] = 1e-300
    assert calculate_transport_screening(d).status == "invalid_input"


def test_cool_flame_no_records_missing_or_incomplete():
    assert flag_possible_cool_flame_regime(conditions()).status == "insufficient_evidence"
    q = conditions(); del q["pressure_pa"]
    r = flag_possible_cool_flame_regime(q)
    assert r.status == "insufficient_inputs" and "pressure_pa" in r.missing_inputs
    q = conditions(); q["gas_mole_fractions"] = {"O2": 0.4, "N2": 0.9}
    assert flag_possible_cool_flame_regime(q).status == "invalid_input"


def test_cool_flame_reviewed_match_conflicts_and_absence():
    r = flag_possible_cool_flame_regime(conditions(), [observation()])
    assert r.status == "success" and r.result["classification"] == "observed_in_matching_cases"
    r = flag_possible_cool_flame_regime(conditions(), [observation("absent")])
    assert r.result["classification"] == "not_observed_in_matching_cases"
    records = [observation("present"), observation("absent", run="R2")]
    r = flag_possible_cool_flame_regime(conditions(), records)
    assert r.result["classification"] == "conflicting_observations"
    assert len(r.evidence_ids) == 2


def test_cool_flame_unreviewed_synthetic_unknown_nearby_not_false_positive():
    assert flag_possible_cool_flame_regime(conditions(), [observation(origin="synthetic")]).status == "insufficient_evidence"
    assert flag_possible_cool_flame_regime(conditions(), [observation(review="unreviewed")]).status == "insufficient_evidence"
    r = flag_possible_cool_flame_regime(conditions(), [observation(state="unknown")])
    assert r.status == "partial" and r.result["classification"] == "observations_uninformative"
    altered = observation(); altered["conditions"]["pressure_pa"] = 101326.0
    assert flag_possible_cool_flame_regime(conditions(), [altered]).status == "insufficient_evidence"
    altered = observation(); altered["cool_flame_state"] = "absent"; altered["observation_method"] = None
    assert flag_possible_cool_flame_regime(conditions(), [altered]).status == "invalid_input"


def test_coefficient_exact_without_transfer_is_not_prediction():
    r = assess_coefficient_transfer(transfer_query())
    assert r.status == "success"
    assert r.result["decision"] == "exact_conditions_arithmetic_only"
    assert not r.result["eligible_for_research_transfer"]
    assert r.validation_status == "not_validated_for_prediction"


def test_coefficient_transfer_requires_window_then_reports_reviewed_window():
    q = transfer_query(); q["target"]["initial_diameter_m"] = 0.0011
    r = assess_coefficient_transfer(q)
    assert r.status == "insufficient_evidence" and r.result is None
    r = assess_coefficient_transfer(q, [window()])
    assert r.status == "success" and r.result["eligible_for_research_transfer"]
    assert r.result["holdout_run_count"] == 2
    assert r.validation_status == "reviewed_transfer_window_reported"
    q["target"]["pressure_pa"] = 200000.
    assert assess_coefficient_transfer(q, [window()]).status == "insufficient_evidence"


def test_transfer_refuses_uncurated_cross_regime_or_diluent():
    q = transfer_query(); q["target"]["burning_regime"] = "cool_flame"
    assert assess_coefficient_transfer(q, [window()]).status == "unsupported"
    q = transfer_query(); q["target"]["gas_mole_fractions"] = {"O2": 0.21, "He": 0.79}
    assert assess_coefficient_transfer(q, [window()]).status == "unsupported"
    q = transfer_query(); del q["source"]["temperature_k"]
    assert assess_coefficient_transfer(q).status == "insufficient_inputs"
    q = transfer_query(); q["coefficient_m2_s"] = 0
    assert assess_coefficient_transfer(q).status == "invalid_input"


def test_validation_window_refuses_leakage_or_unreviewed_metrics():
    w = window(); w["holdout_run_ids"] = ["FIT-RUN", "HOLDOUT-2"]
    with pytest.raises(ValidationError):
        ValidatedTransferWindow.model_validate_json(json.dumps(w))
    w = window(); w["observed_max_relative_error"] = 0.2
    with pytest.raises(ValidationError):
        ValidatedTransferWindow.model_validate_json(json.dumps(w))
    w = window(); w["gas_fraction_ranges"].pop("N2")
    with pytest.raises(ValidationError):
        ValidatedTransferWindow.model_validate_json(json.dumps(w))
    q = transfer_query(); q["target"]["initial_diameter_m"] = 0.0011
    w = window(); w["holdout_run_ids"] = ["FIT-RUN", "HOLDOUT-2"]
    assert assess_coefficient_transfer(q, [w]).status == "invalid_input"
    w = window(); w["calibration_run_ids"] = ["OTHER-CAL"]
    w["holdout_run_ids"] = ["FIT-RUN", "HOLDOUT-2"]
    assert assess_coefficient_transfer(q, [w]).status == "insufficient_evidence"


def test_bundle_loader_and_no_user_injected_windows(tmp_path):
    bundle = EvidenceBundle(
        bundle_id="SYNTHETIC-FIXTURE", bundle_version="0", source_dataset_ids=("SYNTHETIC-ONLY",),
        observations=(CoolFlameObservation.model_validate(observation()),),
        transfer_windows=(ValidatedTransferWindow.model_validate_json(json.dumps(window())),),
        mapping_notes="Synthetic test data for software behavior only.",
    )
    p = tmp_path / "bundle.json"
    p.write_text(bundle.model_dump_json(indent=2))
    loaded = load_evidence_bundle(p)
    assert loaded == bundle
    r = execute_tool("flag_possible_cool_flame_regime", {"query": conditions()}, evidence_bundle=loaded)
    assert r["status"] == "success"
    q = transfer_query(); q["target"]["initial_diameter_m"] = 0.0011
    r = execute_tool("assess_coefficient_transfer", {"query": q}, evidence_bundle=loaded)
    assert r["status"] == "success" and r["result"]["eligible_for_research_transfer"]
    injected = execute_tool("assess_coefficient_transfer", {"query": q, "windows": [window()]}, evidence_bundle=loaded)
    assert injected["status"] == "invalid_input"
    assert execute_tool("get_prediction_evidence_status", {}, evidence_bundle=loaded)["result"]["transfer_window_count"] == 1
    assert execute_tool("get_prediction_evidence_status", {})["result"]["transfer_window_count"] == 0


def test_nonpredictive_models_defer_gate_to_their_own_checks():
    case = json.loads((BASE / "examples/case_single_droplet.json").read_text())
    for model_id in ("cool_flame_regime_flag", "coefficient_transfer_assessment", "transport_dimensionless_diagnostics"):
        r = assess_model_applicability(ExperimentCase.model_validate_json(json.dumps(case)), model_id)
        assert r.decision == "defer_to_tool" and r.prediction_available is False
        assert not r.baseline_arithmetic_eligible


def test_orchestrator_reports_missing_instead_of_fabricating_data():
    assert execute_tool("calculate_transport_screening", {"inputs": {}})["status"] == "insufficient_inputs"
    assert execute_tool("flag_possible_cool_flame_regime", {"query": conditions()})["status"] == "insufficient_evidence"
    assert execute_tool("assess_coefficient_transfer", {"query": transfer_query()})["status"] == "success"
    assert execute_tool("assess_coefficient_transfer", {"query": transfer_query(), "path": "/tmp/evil.json"})["status"] == "invalid_input"


def test_existing_case_adapters_preserve_original_units_and_unknowns():
    from scientific_tools.prediction import cool_flame_conditions_from_case, coefficient_query_from_case
    case = ExperimentCase.model_validate_json((BASE / "examples/case_single_droplet.json").read_text())
    cool = cool_flame_conditions_from_case(case)
    assert cool.initial_diameter_m == pytest.approx(0.001)
    assert cool.pressure_pa == pytest.approx(101325)
    assert cool.fuel_phase == "liquid" and cool.geometry_kind == "single_droplet"
    assert cool.gas_composition_location == case.atmosphere.composition_location
    q = coefficient_query_from_case(
        case.measurements[0], case, target_burning_regime="hot_flame",
        target_fit_excludes_initial_transient=True, source_run_id=case.run.run_id,
    )
    assert q.source.gas_composition_location == case.atmosphere.composition_location
    assert q.coefficient_m2_s == pytest.approx(0.5e-6)
    assert assess_coefficient_transfer(q).result["decision"] == "exact_conditions_arithmetic_only"
    new_case = case.model_copy(update={"fuel": case.fuel.model_copy(update={"chemical_identifier": None})})
    incomplete = cool_flame_conditions_from_case(new_case)
    assert incomplete.fuel_identifier is None
    assert "fuel_identifier" in flag_possible_cool_flame_regime(incomplete).missing_inputs


def test_json_schemas_are_kept_in_sync_with_live_engine_models():
    from scientific_tools.prediction import (
        ToolOutcome, TransportInputs, CoolFlameConditions, CoolFlameObservation,
        CoefficientTransferQuery, ValidatedTransferWindow, EvidenceBundle,
    )
    paths = {
        ToolOutcome: "prediction_tool_outcome.schema.json",
        TransportInputs: "prediction_transport_inputs.schema.json",
        CoolFlameConditions: "prediction_cool_flame_conditions.schema.json",
        CoolFlameObservation: "prediction_cool_flame_observation.schema.json",
        CoefficientTransferQuery: "prediction_coefficient_transfer_query.schema.json",
        ValidatedTransferWindow: "prediction_transfer_window.schema.json",
        EvidenceBundle: "prediction_evidence_bundle.schema.json",
    }
    for obj, name in paths.items():
        assert json.loads((BASE / "schemas" / name).read_text()) == obj.model_json_schema()


def test_refuses_ambiguous_condition_metadata_and_false_oxygen_comparison():
    q = conditions(); q["gas_composition_location"] = None
    r = flag_possible_cool_flame_regime(q, [observation()])
    assert r.status == "insufficient_inputs"
    q = conditions(); q["gas_mole_fractions"] = {"N2": 1.0}
    assert flag_possible_cool_flame_regime(q).status == "invalid_input"
    q = transfer_query(); q["source"]["gas_composition_location"] = None
    assert assess_coefficient_transfer(q).status == "insufficient_inputs"


def test_extremely_small_nonzero_re_returns_undefined_without_crashing():
    d = diagnostic(); d["flow_speed_m_s"] = 1e-300
    r = calculate_transport_screening(d)
    assert r.status == "success"
    assert r.result["Ri"] is None and "underflow" in r.result["Ri_reason"]


def test_bundle_loader_rejects_duplicate_run_identifiers(tmp_path):
    data = {
        "bundle_id": "DEMO", "bundle_version": "1", "source_dataset_ids": [],
        "observations": [observation(), observation()], "transfer_windows": [],
        "mapping_notes": "synthetic duplicate ID fixture",
    }
    path = tmp_path / "input.json"
    path.write_text(json.dumps(data))
    with pytest.raises(ValidationError, match="Duplicate"):
        load_evidence_bundle(path)


def test_new_orchestrator_definitions_are_executable_and_refuse_spurious_arguments():
    specs = json.loads((BASE / "TOOL_DEFINITIONS.json").read_text())
    names = {s["function"]["name"] for s in specs}
    assert {"calculate_transport_screening", "flag_possible_cool_flame_regime",
            "assess_coefficient_transfer", "get_prediction_evidence_status"} <= names
    for example in ("prediction_transport_request.json", "prediction_cool_flame_request.json",
                    "prediction_transfer_request.json"):
        request = json.loads((BASE / "examples" / example).read_text())
        assert execute_tool(request["name"], request["arguments"])["status"] in (
            "success", "insufficient_evidence",
        )
    assert execute_tool("flag_possible_cool_flame_regime", {
        "query": conditions(), "observations": [observation()]
    })["status"] == "invalid_input"
