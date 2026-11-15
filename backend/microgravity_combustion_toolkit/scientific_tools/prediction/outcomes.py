"""Shared, fail-closed outcomes for independent prediction-adjacent tools.

Tool execution and scientific validation are separate. 'success' never means
that a combustion prediction has been experimentally validated.
"""
from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .contracts import SAFETY_NOTICE


class ToolOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    status: Literal[
        "success", "partial", "insufficient_inputs", "insufficient_evidence",
        "unsupported", "invalid_input",
    ]
    tool: str = Field(min_length=1)
    result: dict[str, Any] | None = None
    missing_inputs: tuple[str, ...] = ()
    invalid_inputs: tuple[str, ...] = ()
    out_of_domain: tuple[str, ...] = ()
    evidence_ids: tuple[str, ...] = ()
    scientific_basis: tuple[str, ...] = ()
    assumptions: tuple[str, ...] = ()
    limitations: tuple[str, ...] = ()
    validation_status: Literal[
        "not_applicable", "not_validated_for_prediction", "evidence_matching_only",
        "reviewed_transfer_window_reported",
    ] = "not_validated_for_prediction"
    suggested_next_action: Literal[
        "none", "supply_inputs", "load_evidence", "choose_supported_model",
        "inspect_evidence", "review_conditions",
    ] = "none"
    safety_notice: Literal["Do not use for safety-critical decisions."] = SAFETY_NOTICE

    @model_validator(mode="after")
    def check_consistency(self) -> "ToolOutcome":
        if self.status in ("success", "partial") and self.result is None:
            raise ValueError("Successful and partial results require a result object.")
        if self.status not in ("success", "partial") and self.result is not None:
            raise ValueError("Failed or unavailable evaluations must not return a result.")
        return self


def input_error(tool: str, exc: Exception) -> ToolOutcome:
    """Convert schema failures to safe errors instead of uncaught exceptions."""
    from pydantic import ValidationError
    if isinstance(exc, ValidationError):
        errors = tuple(
            f"{'.'.join(map(str, error['loc']))}: {error['msg']}"
            for error in exc.errors()
        )
    else:
        errors = (str(exc),)
    return ToolOutcome(
        status="invalid_input", tool=tool, invalid_inputs=errors,
        limitations=("Invalid inputs were not used to calculate or infer a result.",),
        suggested_next_action="supply_inputs",
    )
