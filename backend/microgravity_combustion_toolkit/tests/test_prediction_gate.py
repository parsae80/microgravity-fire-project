"""Phase 1: refuse unsupported predictions and expose auditable model metadata."""
import copy
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from scientific_tools import ExperimentCase
from scientific_tools.prediction import (
    PredictionResult, PredictionPoint, assess_model_applicability,
    get_model, list_models, get_validation_record, list_validation_records,
)
from orchestrator_bridge import execute_tool

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = json.loads((ROOT / "examples/case_single_droplet.json").read_text())


def case_from(data):
    return ExperimentCase.model_validate_json(json.dumps(data, allow_nan=False))


def assess_raw(data, model="idealized_constant_K_d2_law"):
    return assess_model_applicability(case_from(data), model)


def test_registry_is_stable_explicit_and_no_model_predicts():
    models = list_models()
    assert len(models) == 7
    assert len({m.model_id for m in models}) == len(models)
    assert all(m.validation_status == "not_validated_for_prediction" for m in models)
    assert all(not m.safety_critical_approved for m in models)
    assert all(not m.independent_holdout_by_run for m in models)
    assert all(not m.validated_dataset_ids for m in models)
    assert get_model("idealized_constant_K_d2_law").implementation_status == "math_only"
    assert sum(m.implementation_status == "math_only" for m in models) == 1
    evidence = list_validation_records()
    assert len(evidence) == len(models)
    for item in evidence:
        assert item.status == "no_independent_validation"
        assert not item.dataset_ids and not item.error_metrics and not item.independent_holdout_by_run
        assert item.held_out_run_count == 0
        assert item.model_version == get_model(item.model_id).model_version
        assert get_validation_record(item.model_id) == item


def test_unknown_model_does_not_fallback():
    with pytest.raises(ValueError, match="Unknown model_id"):
        get_model("cool_flame_prediction")
    with pytest.raises(ValueError, match="Unknown model_id"):
        assess_raw(FIXTURE, "predict_flame_risk")


def test_valid_synthetic_fixture_is_only_research_arithmetic():
    report = assess_raw(FIXTURE)
    assert report.decision == "research_only"
    assert len(report.case_sha256) == 64
    assert report.baseline_arithmetic_eligible
    assert report.prediction_available is False
    assert report.case_origin == "synthetic"
    assert report.validation_status == "not_validated_for_prediction"
    assert "synthetic" in " ".join(report.reasoning).lower()
    assert "safety-critical" in report.safety_notice
    assert "synthetic-fixture" in report.evidence_source_ids
    assert report.missing_inputs == ()
    assert report.out_of_domain == ()


@pytest.mark.parametrize("model_id", [
    "droplet_history_predictor", "radiative_extinction_risk",
    "cool_flame_regime_flag", "low_speed_flame_regime",
    "solid_fuel_spread_tendency", "spacecraft_fire_risk",
])
def test_all_unimplemented_targets_block(model_id):
    report = assess_raw(FIXTURE, model_id)
    assert report.decision == "blocked"
    assert not report.baseline_arithmetic_eligible
    assert not report.prediction_available
    assert report.implementation_status == "not_implemented"
    assert report.unmodeled_physics


def test_removed_coefficient_blocks_without_inventing_it():
    altered = copy.deepcopy(FIXTURE)
    altered["measurements"] = [m for m in altered["measurements"] if m["variable"] != "d2_coefficient"]
    report = assess_raw(altered)
    assert report.decision == "blocked"
    assert any("d2_coefficient" in item for item in report.missing_inputs)


def test_conflicting_coefficient_records_block():
    altered = copy.deepcopy(FIXTURE)
    extra = copy.deepcopy(altered["measurements"][0])
    extra["measurement_id"] = "SECOND-K"
    extra["quantity"]["value"] = 0.7
    altered["measurements"].append(extra)
    report = assess_raw(altered)
    assert report.decision == "blocked"
    assert any("Multiple" in item for item in report.out_of_domain)


def test_unknown_flow_blocks_instead_of_becoming_zero():
    altered = copy.deepcopy(FIXTURE)
    altered["flow"].update(speed=None, direction="unknown", time_basis="not_reported")
    report = assess_raw(altered)
    assert report.decision == "blocked"
    assert any("flow.speed" in item for item in report.missing_inputs)


def test_nonzero_flow_blocks():
    altered = copy.deepcopy(FIXTURE)
    altered["flow"].update(speed={"dimension": "speed", "value": 0.01, "unit": "m/s"}, direction="toward_sample")
    report = assess_raw(altered)
    assert report.decision == "blocked"
    assert any("flow" in item for item in report.out_of_domain)


def test_transient_flow_blocks_even_if_zero():
    altered = copy.deepcopy(FIXTURE)
    altered["flow"]["time_basis"] = "transient"
    assert assess_raw(altered).decision == "blocked"


def test_unknown_gravity_blocks():
    altered = copy.deepcopy(FIXTURE)
    altered["gravity"].update(effective_acceleration=None, measurement_basis="not_reported")
    report = assess_raw(altered)
    assert report.decision == "blocked"
    assert any("gravity.effective_acceleration" in item for item in report.missing_inputs)


def test_surface_gravity_and_partial_gravity_are_not_equated_to_microgravity():
    altered = copy.deepcopy(FIXTURE)
    altered["gravity"].update(measurement_basis="surface_acceleration")
    assert assess_raw(altered).decision == "blocked"
    altered["gravity"].update(measurement_basis="effective_residual")
    altered["gravity"]["effective_acceleration"]["value"] = 0.2
    assert assess_raw(altered).decision == "blocked"


def test_no_oxygen_blocks_a_combustion_baseline():
    altered = copy.deepcopy(FIXTURE)
    composition = altered["atmosphere"]["species_mole_fractions"]
    oxygen = next(c for c in composition if c["species"] == "O2")
    original = oxygen["mole_fraction"]
    oxygen["mole_fraction"] = 0.0
    next(c for c in composition if c["species"] == "N2")["mole_fraction"] += original
    report = assess_raw(altered)
    assert report.decision == "blocked"
    assert any("oxygen" in item.lower() for item in report.out_of_domain)


def test_solid_case_blocks_droplet_math():
    solid = json.loads((ROOT / "examples/case_solid_sample.json").read_text())
    assert assess_raw(solid).decision == "blocked"


def test_json_contract_rejects_fake_validation_and_nan():
    valid = dict(case_id="c", case_sha256="0"*64, model_id="m", model_version="0", target_observable="diameter", status="not_computed")
    assert PredictionResult(**valid).points == ()
    with pytest.raises(ValidationError):
        PredictionResult(**(valid | {"status": "validated_in_domain"}))
    with pytest.raises(ValidationError):
        PredictionResult(**(valid | {"points": [PredictionPoint(
            independent_value=0, independent_unit="s", dependent_value=1, dependent_unit="mm"
        )]}))
    with pytest.raises(ValidationError):
        PredictionPoint(independent_value=float("nan"), independent_unit="s", dependent_value=1, dependent_unit="mm")
    with pytest.raises(ValidationError):
        PredictionResult(**(valid | {"status": "illustrative"}))


def test_llm_tool_calls_gate_and_do_not_execute_a_predictor():
    o = execute_tool("list_prediction_models", {})
    assert o["status"] == "success" and len(o["models"]) == 7
    assert all(not m["safety_critical_approved"] for m in o["models"])
    o = execute_tool("assess_model_applicability", {
        "case": FIXTURE, "model_id": "idealized_constant_K_d2_law",
    })
    assert o["status"] == "success"
    assert o["applicability"]["decision"] == "research_only"
    assert o["applicability"]["prediction_available"] is False
    assert "values" not in o  # assessment only; no predicted number
    assert execute_tool("assess_model_applicability", {"case": FIXTURE})["status"] == "error"
    assert execute_tool("assess_model_applicability", {"case": FIXTURE, "model_id": "bad"})["status"] == "error"
    assert execute_tool("assess_model_applicability", {"case": FIXTURE, "model_id": "idealized_constant_K_d2_law", "inject": 7})["status"] == "error"
    assert execute_tool("list_prediction_models", {"unexpected": 2})["status"] == "error"
    assert execute_tool("assess_model_applicability", {"case": {"bogus": 1}, "model_id": "idealized_constant_K_d2_law"})["status"] == "error"
    assert execute_tool("predict_fire", {"case": FIXTURE})["status"] == "error"


def test_schema_files_match_live_models():
    from scientific_tools.prediction import ApplicabilityAssessment, ModelSpecification
    for obj, name in [
        (ApplicabilityAssessment, "prediction_applicability.schema.json"),
        (PredictionResult, "prediction_result.schema.json"),
        (ModelSpecification, "prediction_model.schema.json"),
        (__import__("scientific_tools.prediction", fromlist=["ValidationRecord"]).ValidationRecord, "prediction_validation_record.schema.json"),
    ]:
        assert json.loads((ROOT / "schemas" / name).read_text()) == obj.model_json_schema()


def test_tool_enum_matches_exact_registry_names():
    specs = json.loads((ROOT / "TOOL_DEFINITIONS.json").read_text())
    gate = next(s for s in specs if s["function"]["name"] == "assess_model_applicability")
    assert set(gate["function"]["parameters"]["properties"]["model_id"]["enum"]) == {
        m.model_id for m in list_models()
    }


def test_case_digest_is_reproducible_and_detects_input_changes():
    first = assess_raw(FIXTURE)
    assert first.case_sha256 == assess_raw(copy.deepcopy(FIXTURE)).case_sha256
    altered = copy.deepcopy(FIXTURE)
    altered["notes"] = "Different source annotation"
    assert assess_raw(altered).case_sha256 != first.case_sha256
