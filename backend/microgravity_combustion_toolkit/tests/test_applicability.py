"""No safety-critical target is called predictive without validation."""
import json
from pathlib import Path

import pytest
from scientific_tools import ExperimentCase, assess_model_applicability

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


def case(name):
    return ExperimentCase.model_validate_json((EXAMPLES / name).read_text())


def test_synthetic_liquid_droplet_baseline_only_illustrative():
    c = case("case_single_droplet.json")
    report = assess_model_applicability(c, "droplet_d2_baseline")
    assert report.status == "illustrative_only"
    assert report.model_id == "idealized_constant_K_d2_law"
    assert not report.prediction_available


def test_solid_droplet_calculator_is_not_eligible():
    c = case("case_solid_sample.json")
    report = assess_model_applicability(c, "droplet_d2_baseline")
    assert report.status == "unsupported"
    assert not report.prediction_available


def test_partial_gravity_is_unsupported_for_droplet():
    c = case("case_partial_gravity.json")
    report = assess_model_applicability(c, "droplet_d2_baseline")
    assert report.status == "unsupported"
    assert any("gravity" in reason for reason in report.reasons)


@pytest.mark.parametrize("target", ["droplet_prediction", "solid_flame_spread", "gas_diffusion_flame",
                                   "smoke_detection", "suppressant_effectiveness", "spacecraft_fire_risk"])
def test_no_real_prediction_target_yet(target):
    c = case("case_single_droplet.json")
    report = assess_model_applicability(c, target)
    assert report.status == "unsupported"
    assert report.prediction_available is False
    assert report.model_id is None


def test_missing_k_provenance_is_unsupported():
    raw = json.loads((EXAMPLES / "case_single_droplet.json").read_text())
    raw["measurements"] = [m for m in raw["measurements"] if m["variable"] != "d2_coefficient"]
    c = ExperimentCase.model_validate_json(json.dumps(raw))
    report = assess_model_applicability(c, "droplet_d2_baseline")
    assert report.status == "unsupported"
    assert any("d2_coefficient" in missing for missing in report.missing_inputs)


def test_forced_flow_rejects_unverified_d2_scope():
    raw = json.loads((EXAMPLES / "case_single_droplet.json").read_text())
    raw["flow"]["speed"]["value"] = 0.01
    raw["flow"]["direction"] = "toward_sample"
    c = ExperimentCase.model_validate_json(json.dumps(raw))
    report = assess_model_applicability(c, "droplet_d2_baseline")
    assert report.status == "unsupported"
    assert any("flow" in reason for reason in report.reasons)


def test_unknown_target_rejected():
    with pytest.raises(ValueError, match="Unknown target"):
        assess_model_applicability(case("case_single_droplet.json"), "laser_fire_predictor")
