"""Near-quiescent flow policy and canonical-vs-legacy gate parity (synthetic only)."""
from __future__ import annotations

import copy
import json
import warnings
from pathlib import Path

import pytest

from scientific_tools import ExperimentCase
from scientific_tools.applicability import assess_model_applicability as legacy_gate
from scientific_tools.prediction import assess_model_applicability as canonical_gate
from orchestrator_bridge import execute_tool

BASE = json.loads(
    (Path(__file__).parents[1] / "examples" / "case_single_droplet.json").read_text()
)
MODEL = "idealized_constant_K_d2_law"


def with_flow(speed: float, direction: str = "toward_sample", *, matched: bool = True):
    data = copy.deepcopy(BASE)
    data["flow"]["speed"]["value"] = speed
    data["flow"]["direction"] = direction if speed else "quiescent"
    conditions = next(m for m in data["measurements"] if m["variable"] == "d2_coefficient")[
        "coefficient_conditions"
    ]
    if matched:
        conditions["flow_speed"]["value"] = speed
        conditions["flow_direction"] = data["flow"]["direction"]
    return data


def evaluate(data, allow=False):
    case = ExperimentCase.model_validate_json(json.dumps(data))
    return canonical_gate(case, MODEL, allow_near_quiescent_flow=allow)


def test_zero_flow_default_eligible_and_no_low_flow_warning():
    report = evaluate(BASE)
    assert report.decision == "research_only"
    assert report.flow_policy == "strict_zero"
    assert not report.warnings


def test_opt_in_zero_flow_does_not_require_warning():
    report = evaluate(BASE, allow=True)
    assert report.decision == "research_only"
    assert report.flow_policy == "opt_in_near_quiescent"
    assert not report.warnings


@pytest.mark.parametrize("speed", [1e-8, 0.001, 0.01])
def test_opt_in_matching_nearzero_eligible_only_for_research_with_warning(speed):
    data = with_flow(speed)
    default = evaluate(data)
    assert default.decision == "blocked"
    assert "strict-zero default" in " ".join(default.out_of_domain)
    report = evaluate(data, allow=True)
    assert report.decision == "research_only"
    assert report.prediction_available is False
    assert report.baseline_arithmetic_eligible is True
    assert report.flow_policy == "opt_in_near_quiescent"
    assert any("Flow is low but non-zero" in warning for warning in report.warnings)
    assert "FLEX" in " ".join(report.reasoning)
    assert "BASS/SoFIE" in " ".join(report.reasoning)
    assert report.validation_status == "not_validated_for_prediction"


@pytest.mark.parametrize("speed", [0.0100001, 0.015, 0.02])
def test_even_opt_in_blocks_above_one_centimeter_per_second(speed):
    report = evaluate(with_flow(speed), allow=True)
    assert report.decision == "blocked"
    assert any("exceeds 0.01 m/s" in value for value in report.out_of_domain)
    assert report.baseline_arithmetic_eligible is False


def test_nearzero_flow_coefficient_from_still_air_is_not_transferable():
    report = evaluate(with_flow(0.01, matched=False), allow=True)
    assert report.decision == "blocked"
    assert any("reference flow_speed differs" in value for value in report.out_of_domain)


def test_nearzero_flow_must_match_direction():
    data = with_flow(0.005)
    conditions = data["measurements"][0]["coefficient_conditions"]
    conditions["flow_direction"] = "crossflow"
    report = evaluate(data, allow=True)
    assert report.decision == "blocked"
    assert any("flow direction differs" in value for value in report.out_of_domain)


def test_missing_flow_and_unsteady_cannot_be_opted_in():
    data = copy.deepcopy(BASE)
    data["flow"] = dict(speed=None, direction="unknown", time_basis="not_reported", reference_frame="sample-relative")
    report = evaluate(data, allow=True)
    assert report.decision == "blocked"
    assert any("flow.speed" in value for value in report.missing_inputs)

    data = with_flow(0.005)
    data["flow"]["time_basis"] = "transient"
    report = evaluate(data, allow=True)
    assert report.decision == "blocked"
    assert any("flow.time_basis" in value for value in report.out_of_domain)


def test_bridge_propagates_low_flow_warning_and_flow_policy():
    arguments = dict(case=with_flow(0.01), model_id=MODEL)
    strict = execute_tool("assess_model_applicability", arguments)
    assert strict["status"] == "success" and strict["applicability"]["decision"] == "blocked"
    response = execute_tool("assess_model_applicability", arguments | {"allow_near_quiescent_flow": True})
    assert response["status"] == "success"
    assert response["applicability"]["decision"] == "research_only"
    assert response["applicability"]["flow_policy"] == "opt_in_near_quiescent"
    assert any("low but non-zero" in value for value in response["warnings"])
    assert response["warnings"][-1] == "Do not use for safety-critical decisions."


def test_bridge_rejects_nonboolean_override_and_unexpected_fields():
    for bad in (1, "true", None, 0.01, [], {}):
        out = execute_tool("assess_model_applicability", dict(case=BASE, model_id=MODEL,
                        allow_near_quiescent_flow=bad))
        assert out["status"] == "error"
    assert execute_tool("assess_model_applicability", dict(case=BASE, model_id=MODEL, flow_epsilon=0.1))[
        "status"] == "error"


def test_legacy_delegates_to_canonical_gate_and_warns():
    base = ExperimentCase.model_validate_json(json.dumps(BASE))
    with warnings.catch_warnings(record=True) as records:
        warnings.simplefilter("always")
        legacy = legacy_gate(base, "droplet_d2_baseline")
    assert legacy.status == "illustrative_only"
    assert any(issubclass(w.category, DeprecationWarning) for w in records)
    low_flow_case = ExperimentCase.model_validate_json(json.dumps(with_flow(0.005)))
    with warnings.catch_warnings(record=True):
        warnings.simplefilter("ignore", DeprecationWarning)
        legacy_low_flow = legacy_gate(low_flow_case, "droplet_d2_baseline")
    assert legacy_low_flow.status == "unsupported"
    assert canonical_gate(low_flow_case, MODEL).decision == "blocked"
    assert canonical_gate(low_flow_case, MODEL, allow_near_quiescent_flow=True).decision == "research_only"
    old_bridge = execute_tool("inspect_experiment_case", {"case": with_flow(0.005), "target": "droplet_d2_baseline"})
    assert old_bridge["applicability"]["status"] == "unsupported"
    assert any("deprecated" in w for w in old_bridge["warnings"])


def test_tool_contract_documents_policy():
    specs = json.loads((Path(__file__).parents[1] / "TOOL_DEFINITIONS.json").read_text())
    by_name = {item["function"]["name"]: item["function"] for item in specs}
    fields = by_name["assess_model_applicability"]["parameters"]["properties"]
    assert fields["allow_near_quiescent_flow"]["type"] == "boolean"
    assert "0.01" in fields["allow_near_quiescent_flow"]["description"]
    assert "diagnostics" in by_name["calculate_transport_screening"]["description"].lower()
    assert "DEPRECATED" in by_name["inspect_experiment_case"]["description"]
