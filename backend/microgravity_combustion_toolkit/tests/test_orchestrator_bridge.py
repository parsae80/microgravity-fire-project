"""The provider-neutral tool registry must remain executable and fail closed."""
import json
from pathlib import Path

from orchestrator_bridge import execute_tool

ROOT = Path(__file__).resolve().parents[1]


def test_manifest_names_are_callable():
    specs = json.loads((ROOT / "TOOL_DEFINITIONS.json").read_text())
    names = {item["function"]["name"] for item in specs}
    assert len(names) == len(specs) == 15
    assert names == {
        "convert_pressure", "normalize_oxygen", "calculate_partial_o2", "classify_gravity",
        "compare_atmospheres", "calculate_d2_burning_time", "calculate_d2_diameter",
        "validate_conditions", "inspect_experiment_case",
        "list_prediction_models", "assess_model_applicability",
        "calculate_transport_screening", "flag_possible_cool_flame_regime",
        "assess_coefficient_transfer", "get_prediction_evidence_status"
    }
    for spec in specs:
        assert spec["type"] == "function"
        assert spec["function"]["parameters"]["type"] == "object"


def test_simple_call_and_invalid_call():
    out = execute_tool("normalize_oxygen", {"value": 21, "unit": "percent"})
    assert out["status"] == "success"
    assert out["result"]["oxygen_fraction"] == .21
    assert execute_tool("normalize_oxygen", {"unit": "percent"})["status"] == "error"
    assert execute_tool("flame_risk_prediction", {})["status"] == "error"
    assert execute_tool("normalize_oxygen", None)["status"] == "error"


def test_case_wrapper_illustrative_not_prediction():
    case = json.loads((ROOT / "examples/case_single_droplet.json").read_text())
    out = execute_tool("inspect_experiment_case", {"case": case, "target": "droplet_d2_baseline"})
    assert out["status"] == "success"
    assert out["origin"] == "synthetic"
    assert out["applicability"]["status"] == "illustrative_only"
    assert out["applicability"]["prediction_available"] is False
    assert out["si_summary"]["pressure"]["unit"] == "Pa"
    assert execute_tool("inspect_experiment_case", {"case": case, "target": "spacecraft_fire_risk"})[
        "applicability"]["status"] == "unsupported"


def test_invalid_case_and_extra_arguments_fail():
    assert execute_tool("inspect_experiment_case", {"case": {}})["status"] == "error"
    assert execute_tool("inspect_experiment_case", {"case": {}, "nope": 1})["status"] == "error"
