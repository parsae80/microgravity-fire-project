"""Small, provider-neutral JSON dispatcher for the v0.4.1 research toolkit.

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
import os
from typing import Any

from pydantic import ValidationError

from scientific_tools.prediction import (
    EvidenceBundle, EMPTY_BUNDLE, calculate_transport_screening,
    flag_possible_cool_flame_regime, assess_coefficient_transfer,
    assess_model_applicability as assess_prediction_model_applicability,
    list_models as list_prediction_model_specs,
    get_validation_record,
    load_evidence_bundle,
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


def execute_tool(
    name: str, arguments: dict[str, Any], *, evidence_bundle: EvidenceBundle | None = None
) -> dict[str, Any]:
    """Execute an allow-listed tool using JSON-like arguments; never predict fire risk.

    Caller handles authentication, rate limits and LLM-specific tool registration.
    Only the host application may supply the reviewed EvidenceBundle, never an
    LLM-controlled arguments object.
    Each response has a `status`. A success is a *calculation* success only.
    """
    if not isinstance(name, str) or not name:
        return {"status": "error", "errors": ["Tool name must be a nonempty string."]}
    if not isinstance(arguments, dict):
        return {"status": "error", "tool": name, "errors": ["Arguments must be a JSON object."]}
    if name in (
        "calculate_transport_screening", "flag_possible_cool_flame_regime",
        "assess_coefficient_transfer", "get_prediction_evidence_status",
    ):
        bundle = EMPTY_BUNDLE if evidence_bundle is None else evidence_bundle
        if not isinstance(bundle, EvidenceBundle):
            return {"status": "invalid_input", "tool": name, "result": None,
                    "invalid_inputs": ["Backend evidence_bundle must be a validated EvidenceBundle."]}
        required = {
            "calculate_transport_screening": "inputs",
            "flag_possible_cool_flame_regime": "query",
            "assess_coefficient_transfer": "query",
            "get_prediction_evidence_status": None,
        }[name]
        extra = set(arguments) - ({required} if required else set())
        if extra or (required and required not in arguments):
            return {"status": "invalid_input", "tool": name, "result": None,
                    "missing_inputs": [required] if required and required not in arguments else [],
                    "invalid_inputs": [f"Unexpected arguments: {sorted(extra)}"] if extra else [],
                    "limitations": ["The orchestrator cannot submit evidence records or validation windows as tool arguments."]}
        if name == "get_prediction_evidence_status":
            return {"status": "success", "tool": name,
                    "result": {"bundle_id": bundle.bundle_id, "bundle_version": bundle.bundle_version,
                               "source_dataset_ids": list(bundle.source_dataset_ids),
                               "observation_count": len(bundle.observations),
                               "transfer_window_count": len(bundle.transfer_windows)},
                    "validation_status": "not_applicable",
                    "limitations": ["Counts show loaded records, not independent scientific validation."]}
        if name == "calculate_transport_screening":
            report = calculate_transport_screening(arguments["inputs"])
        elif name == "flag_possible_cool_flame_regime":
            report = flag_possible_cool_flame_regime(arguments["query"], bundle.observations)
        else:
            report = assess_coefficient_transfer(arguments["query"], bundle.transfer_windows)
        return report.model_dump(mode="json")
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
            extra = set(arguments) - {"case", "model_id", "allow_near_quiescent_flow"}
            if extra:
                raise ValueError(f"Unknown argument(s): {', '.join(sorted(extra))}")
            if "case" not in arguments or "model_id" not in arguments:
                raise ValueError("Both case and model_id are required; do not infer missing conditions.")
            # JSON mode validates nested tuples as JSON arrays without loosening the
            # source ExperimentCase's strict numeric/physical checks.
            case = ExperimentCase.model_validate_json(json.dumps(arguments["case"], allow_nan=False))
            opt_in = arguments.get("allow_near_quiescent_flow", False)
            if type(opt_in) is not bool:
                raise ValueError("allow_near_quiescent_flow must be a boolean.")
            report = assess_prediction_model_applicability(
                case, arguments["model_id"], allow_near_quiescent_flow=opt_in
            )
            return {
                "status": "success", "tool": name,
                "applicability": report.model_dump(mode="json"),
                "warnings": [*report.warnings, report.safety_notice],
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
                "warnings": (
                    (["Synthetic illustration, not measured NASA data."] if case.origin == "synthetic" else [])
                    + (["Legacy target is deprecated; use assess_model_applicability(case, model_id) "
                        "for model eligibility and optional low-flow policy."] if arguments.get("target") is not None else [])
                ),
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
        # Only the server/operator environment can choose the local bundle file.
        bundle_path = os.environ.get("MGC_EVIDENCE_BUNDLE")
        bundle = load_evidence_bundle(bundle_path) if bundle_path else None
        response = execute_tool(request.get("name"), request.get("arguments"), evidence_bundle=bundle)
    except (ValueError, TypeError, json.JSONDecodeError, OSError) as exc:
        response = {"status": "error", "errors": [f"Invalid request: {exc}"]}
    print(json.dumps(response, ensure_ascii=False, allow_nan=False))


if __name__ == "__main__":
    main()
