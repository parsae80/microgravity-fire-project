"""Regression coverage for Phase-1 coefficient/reference matching and safe refusals."""
from __future__ import annotations

import copy
import json
import unicodedata
from pathlib import Path

import pytest
from pydantic import ValidationError

from scientific_tools import ExperimentCase
from scientific_tools.prediction import assess_model_applicability
from orchestrator_bridge import execute_tool

CASE = json.loads((Path(__file__).parents[1] / "examples/case_single_droplet.json").read_text())


def check(data):
    case = ExperimentCase.model_validate_json(json.dumps(data, ensure_ascii=False, allow_nan=False))
    return assess_model_applicability(case, "idealized_constant_K_d2_law")


def changed():
    return copy.deepcopy(CASE)


def coefficient(data):
    return next(x for x in data["measurements"] if x["variable"] == "d2_coefficient")


def condition(data):
    return coefficient(data)["coefficient_conditions"]


def problem_text(report):
    return " | ".join(report.out_of_domain + report.missing_inputs + report.reasoning)


def test_matched_synthetic_baseline_still_allows_only_arithmetic():
    report = check(CASE)
    assert report.decision == "research_only"
    assert report.prediction_available is False
    assert report.baseline_arithmetic_eligible
    assert "size-blind" in problem_text(report)
    assert "No independent validation dataset" in report.limitations[1]


@pytest.mark.parametrize("field,new_value,message", [
    ("pressure", {"dimension": "pressure", "value": 0.7, "unit": "atm"}, "pressure"),
    ("initial_diameter", {"dimension": "length", "value": 4, "unit": "mm"}, "initial_diameter"),
    ("temperature", {"dimension": "temperature", "value": 310, "unit": "K"}, "temperature"),
    ("pressure_reference", "gauge", "absolute"),
    ("flow_reference_frame", "ambient chamber", "reference frame"),
    ("support", "tethered", "support"),
    ("fuel_name", "Other fuel", "fuel"),
    ("chemical_identifier", "SYNTHETIC-OTHER-FUEL", "identifier"),
    ("burning_regime", "cool_flame", "hot-flame"),
    ("fit_excludes_initial_transient", False, "initial heating"),
])
def test_different_reference_conditions_block(field, new_value, message):
    case = changed()
    condition(case)[field] = new_value
    report = check(case)
    assert report.decision == "blocked"
    assert message.lower() in problem_text(report).lower()


def test_diluent_swap_blocks_even_with_same_o2():
    case = changed()
    condition(case)["species_mole_fractions"][1]["species"] = "He"
    report = check(case)
    assert report.decision == "blocked"
    assert "gas composition" in problem_text(report)


def test_oxygen_mismatch_blocks():
    case = changed()
    gas = condition(case)["species_mole_fractions"]
    gas[0]["mole_fraction"] = 0.30
    gas[1]["mole_fraction"] = 0.70
    assert "gas composition" in problem_text(check(case))


def test_pressure_unit_equivalence_passes():
    case = changed()
    condition(case)["pressure"] = {"dimension": "pressure", "value": 101325, "unit": "Pa"}
    assert check(case).decision == "research_only"


def test_missing_coefficient_conditions_blocks():
    case = changed()
    del coefficient(case)["coefficient_conditions"]
    report = check(case)
    assert report.decision == "blocked"
    assert any("coefficient_conditions" in text for text in report.missing_inputs)


def test_partial_reference_records_are_accepted_but_blocked():
    case = changed()
    condition(case).pop("pressure")
    report = check(case)
    assert report.decision == "blocked"
    assert any("coefficient_conditions.pressure" in text for text in report.missing_inputs)


def test_wrong_coefficient_dimension_is_invalid_not_missing():
    case = changed()
    coefficient(case)["quantity"] = {"dimension": "length", "value": 0.2, "unit": "mm"}
    report = check(case)
    assert report.decision == "blocked"
    assert not any("d2_coefficient" in label for label in report.missing_inputs)
    assert "invalid dimension" in problem_text(report)


def test_zero_coefficient_is_invalid_not_missing():
    case = changed()
    coefficient(case)["quantity"]["value"] = 0
    report = check(case)
    assert report.decision == "blocked"
    assert "must be positive" in problem_text(report)
    assert not report.missing_inputs


def test_negative_coefficient_rejected_by_quantity_validation():
    case = changed()
    coefficient(case)["quantity"]["value"] = -0.2
    with pytest.raises(ValidationError):
        check(case)


def test_non_numeric_coefficient_diagnosed():
    case = changed()
    coefficient(case)["quantity"] = None
    coefficient(case)["state"] = "unknown"
    report = check(case)
    assert report.decision == "blocked"
    assert "must be numeric" in problem_text(report)


def test_too_many_k_records_block_including_invalid():
    case = changed()
    second = copy.deepcopy(coefficient(case))
    second["measurement_id"] = "SECOND"
    second["quantity"]["value"] = 0
    case["measurements"].append(second)
    report = check(case)
    assert report.decision == "blocked"
    assert "Multiple d2_coefficient" in problem_text(report)


def test_support_fiber_if_matched_is_recorded_but_not_predictive():
    case = changed()
    case["geometry"]["support"] = "tethered"
    condition(case)["support"] = "tethered"
    report = check(case)
    assert report.decision == "research_only"
    assert any("support-fiber" in s for s in report.unmodeled_physics)


def test_mixture_rejected():
    case = changed()
    case["fuel"]["composition_type"] = "mixture"
    condition(case)["fuel_composition_type"] = "mixture"
    assert "Multicomponent" in problem_text(check(case))


def test_missing_composition_type_rejected():
    case = changed()
    case["fuel"].pop("composition_type")
    assert "fuel.composition_type" in problem_text(check(case))


def test_nonzero_residual_flow_is_still_blocked():
    case = changed()
    case["flow"]["speed"]["value"] = 0.00001
    case["flow"]["direction"] = "crossflow"
    condition(case)["flow_speed"]["value"] = 0.00001
    condition(case)["flow_direction"] = "crossflow"
    report = check(case)
    assert report.decision == "blocked"
    assert "strict-zero default" in problem_text(report)


def test_missing_oxygen_is_schema_error_not_keyerror():
    case = changed()
    case["atmosphere"]["species_mole_fractions"] = [
        {"species": "He", "mole_fraction": 0.7},
        {"species": "N2", "mole_fraction": 0.3},
    ]
    response = execute_tool("assess_model_applicability", {"case": case, "model_id": "idealized_constant_K_d2_law"})
    assert response["status"] == "error"
    assert "O2" in str(response["errors"])


@pytest.mark.parametrize("field", ["source", "measurement"])
def test_blank_source_id_cannot_enter_evidence(field):
    case = changed()
    if field == "source":
        case["sources"][0]["source_id"] = "   "
        coefficient(case)["source_id"] = "   "
    else:
        coefficient(case)["source_id"] = "   "
    with pytest.raises(ValidationError, match="source_id"):
        check(case)


def test_unknown_origin_is_schema_error():
    case = changed()
    case["origin"] = "not_reported"
    with pytest.raises(ValidationError):
        check(case)


def test_unrecognized_implementation_status_fails_closed_with_reason(monkeypatch):
    import scientific_tools.prediction.applicability as gate
    from scientific_tools.prediction.registry import get_model
    real = get_model("idealized_constant_K_d2_law")
    monkeypatch.setattr(gate, "get_model", lambda model_id: real.model_copy(
        update={"implementation_status": "validated"}
    ))
    report = check(CASE)
    assert report.decision == "blocked"
    assert "pending a reviewed model-specific rule" in problem_text(report)


def test_case_digest_nfc_normalization():
    case1 = changed()
    case1["notes"] = "caf\u00e9"
    case2 = changed()
    case2["notes"] = unicodedata.normalize("NFD", case1["notes"])
    assert check(case1).case_sha256 == check(case2).case_sha256


def test_nonfinite_quantity_is_schema_error():
    case = changed()
    case["atmosphere"]["pressure"]["value"] = float("nan")
    with pytest.raises(ValidationError):
        ExperimentCase.model_validate(case)


def test_wrong_target_flow_reference_frame_blocks():
    case = changed()
    case["flow"]["reference_frame"] = "unspecified"
    condition(case)["flow_reference_frame"] = "unspecified"
    assert "sample-relative" in problem_text(check(case))
