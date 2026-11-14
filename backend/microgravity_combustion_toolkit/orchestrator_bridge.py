"""Small, provider-neutral JSON dispatcher for the v0.3.1 scientific toolkit.

This adapter runs *locally* only. Uploading these files to an LLM's knowledge
store does not install Python tools. Register TOOL_DEFINITIONS.json functions
with your orchestrator and pass its selected name/arguments to execute_tool.

CLI example:
    echo '{"name":"normalize_oxygen","arguments":{"value":21,"unit":"percent"}}' |
        python orchestrator_bridge.py
"""
from __future__ import annotations

import json
import sys
from typing import Any

from pydantic import ValidationError

from scientific_tools.prediction import (
    assess_model_applicability as assess_prediction_model_applicability,
    list_models as list_prediction_model_specs,
    get_validation_record,
)

from scientific_tools import (
    ExperimentCase,
    assess_model_applicability,
    calculate_d2_burning_time,
    calculate_d2_diameter,
    calculate_partial_o2,
    classify_gravity,
    compare_atmospheres,
    convert_pressure,
    normalize_oxygen,
    validate_conditions,
)

_FUNCTIONS = {
    "convert_pressure": convert_pressure,
    "normalize_oxygen": normalize_oxygen,
    "calculate_partial_o2": calculate_partial_o2,
    "classify_gravity": classify_gravity,
    "compare_atmospheres": compare_atmospheres,
    "calculate_d2_burning_time": calculate_d2_burning_time,
    "calculate_d2_diameter": calculate_d2_diameter,
    "validate_conditions": validate_conditions,
}


def execute_tool(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """Execute an allow-listed tool using JSON-like arguments; never predict fire risk.

    Caller handles authentication, rate limits and LLM-specific tool registration.
    Each response has a `status`. A success is a *calculation* success only.
    """
    if not isinstance(name, str) or not name:
        return {"status": "error", "errors": ["Tool name must be a nonempty string."]}
    if not isinstance(arguments, dict):
        return {"status": "error", "tool": name, "errors": ["Arguments must be a JSON object."]}
    if name == "list_prediction_models":
        if arguments:
            return {"status": "error", "tool": name,
                    "errors": ["list_prediction_models does not accept arguments."]}
        return {
            "status": "success", "tool": name,
            "models": [{**m.model_dump(mode="json"),
                         "validation_record": get_validation_record(m.model_id).model_dump(mode="json")}
                       for m in list_prediction_model_specs()],
            "warnings": ["The catalog includes unimplemented candidates, not available predictors."],
            "limitations": ["No candidate is validated for predicting fire behavior or safety."],
        }
    if name == "assess_model_applicability":
        try:
            extra = set(arguments) - {"case", "model_id"}
            if extra:
                raise ValueError(f"Unknown argument(s): {', '.join(sorted(extra))}")
            if "case" not in arguments or "model_id" not in arguments:
                raise ValueError("Both case and model_id are required; do not infer missing conditions.")
            # JSON mode validates nested tuples as JSON arrays without loosening the
            # source ExperimentCase's strict numeric/physical checks.
            case = ExperimentCase.model_validate_json(json.dumps(arguments["case"], allow_nan=False))
            report = assess_prediction_model_applicability(case, arguments["model_id"])
            return {
                "status": "success", "tool": name,
                "applicability": report.model_dump(mode="json"),
                "warnings": [report.safety_notice],
                "limitations": list(report.limitations),
            }
        except (ValidationError, TypeError, ValueError, KeyError) as exc:
            return {"status": "error", "tool": name, "errors": [str(exc)]}
    if name == "inspect_experiment_case":
        try:
            extra = set(arguments) - {"case", "target"}
            if extra:
                raise ValueError(f"Unknown argument(s): {', '.join(sorted(extra))}")
            if "case" not in arguments:
                raise ValueError("Required argument: case")
            # Strict Pydantic tuples are represented as arrays in JSON; validate in
            # JSON mode (as the existing ExperimentCase.model_validate_json API does).
            case = ExperimentCase.model_validate_json(json.dumps(arguments["case"], allow_nan=False))
            report = None
            if "target" in arguments and arguments["target"] is not None:
                report = assess_model_applicability(case, arguments["target"])
            return {
                "status": "success", "case_id": case.case_id, "origin": case.origin,
                "si_summary": case.si_summary(),
                "applicability": report.model_dump(mode="json") if report else None,
                "warnings": (["Synthetic illustration, not measured NASA data."]
                             if case.origin == "synthetic" else []),
                "limitations": ["Case validation and applicability do not predict ignition, spread, or extinction."],
            }
        except (ValidationError, TypeError, ValueError, KeyError) as exc:
            return {"status": "error", "tool": name, "errors": [str(exc)]}
    function = _FUNCTIONS.get(name)
    if function is None:
        return {"status": "error", "tool": name,
                "errors": ["Unknown or unavailable tool; see TOOL_DEFINITIONS.json."]}
    try:
        return function(**arguments).to_dict()
    except (TypeError, ValueError, ValidationError, KeyError) as exc:
        return {"status": "error", "tool": name, "errors": [str(exc)]}


def main() -> None:
    try:
        request = json.load(sys.stdin)
        if not isinstance(request, dict):
            raise ValueError("Input must be a JSON object with name and arguments.")
        response = execute_tool(request.get("name"), request.get("arguments"))
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        response = {"status": "error", "errors": [f"Invalid request: {exc}"]}
    print(json.dumps(response, ensure_ascii=False, allow_nan=False))


if __name__ == "__main__":
    main()
