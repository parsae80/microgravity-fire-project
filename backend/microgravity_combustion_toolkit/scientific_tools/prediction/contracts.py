"""Machine-readable assessment and *future* result contracts.

This release does not expose an executable flame predictor. ``PredictionResult``
is a constrained schema for future model implementations, not proof of accuracy.
"""
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

from ..quantities import FiniteReal

SAFETY_NOTICE = "Do not use for safety-critical decisions."


class ApplicabilityAssessment(BaseModel):
    """Gate result: bounded arithmetic, tool-specific assessment, or a refusal."""
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")

    case_id: str = Field(min_length=1)
    case_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    case_origin: Literal["synthetic", "experimental"]
    model_id: str = Field(min_length=1)
    model_version: str = Field(min_length=1)
    decision: Literal["research_only", "defer_to_tool", "blocked"]
    prediction_available: Literal[False] = False
    baseline_arithmetic_eligible: bool = False
    flow_policy: Literal["strict_zero", "opt_in_near_quiescent", "not_applicable"] = "not_applicable"
    warnings: tuple[str, ...] = ()
    implementation_status: Literal["math_only", "diagnostic_only", "evidence_only", "not_implemented", "validated"]
    validation_status: Literal["not_validated_for_prediction"] = "not_validated_for_prediction"
    domain_of_validity: str = Field(min_length=1)
    validation_evidence_status: Literal["no_independent_validation"] = "no_independent_validation"
    validation_dataset_ids: tuple[str, ...] = ()
    independent_holdout_by_run: Literal[False] = False
    missing_inputs: tuple[str, ...] = ()
    out_of_domain: tuple[str, ...] = ()
    reasoning: tuple[str, ...] = ()
    unmodeled_physics: tuple[str, ...]
    evidence_source_ids: tuple[str, ...] = ()
    confidence_statement: str = Field(min_length=1)
    uncertainty_statement: str = Field(min_length=1)
    limitations: tuple[str, ...]
    safety_notice: Literal["Do not use for safety-critical decisions."] = SAFETY_NOTICE

    @model_validator(mode="after")
    def enforce_gate(self) -> "ApplicabilityAssessment":
        if self.decision == "research_only" and (
            not self.baseline_arithmetic_eligible or self.implementation_status != "math_only"
            or self.missing_inputs or self.out_of_domain
        ):
            raise ValueError("research_only requires an eligible, implemented mathematical baseline.")
        if self.decision == "defer_to_tool" and (
            self.baseline_arithmetic_eligible or self.implementation_status not in ("diagnostic_only", "evidence_only")
        ):
            raise ValueError("Defer-to-tool only applies to nonpredictive tools with their own input checks.")
        if self.decision == "blocked" and self.baseline_arithmetic_eligible:
            raise ValueError("Blocked models cannot be eligible for arithmetic.")
        return self


class PredictionPoint(BaseModel):
    """Output data point reserved for a future model; no computation is performed here."""
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")
    independent_value: FiniteReal
    independent_unit: str = Field(min_length=1)
    dependent_value: FiniteReal
    dependent_unit: str = Field(min_length=1)


class PredictionResult(BaseModel):
    """Future output schema that cannot label a result empirically validated.

    A future validation milestone must explicitly change this contract after
    independent run-level benchmarks. No model in phase 1 returns predictions.
    """
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")
    case_id: str = Field(min_length=1)
    case_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    model_id: str = Field(min_length=1)
    model_version: str = Field(min_length=1)
    target_observable: str = Field(min_length=1)
    status: Literal["not_computed", "illustrative", "unsupported"]
    points: tuple[PredictionPoint, ...] = ()
    assumptions: tuple[str, ...] = ()
    scientific_justification: tuple[str, ...] = ()
    evidence_source_ids: tuple[str, ...] = ()
    validation_status: Literal["not_validated_for_prediction"] = "not_validated_for_prediction"
    uncertainty_method: Literal["not_estimated"] = "not_estimated"
    limitations: tuple[str, ...] = ()
    safety_notice: Literal["Do not use for safety-critical decisions."] = SAFETY_NOTICE

    @model_validator(mode="after")
    def enforce_result_status(self) -> "PredictionResult":
        if self.status == "illustrative":
            if not self.points or not self.assumptions or not self.scientific_justification or not self.limitations:
                raise ValueError("Illustrative results require points, assumptions, justification and limitations.")
        elif self.points:
            raise ValueError("Non-computed/unsupported results cannot contain numerical predictions.")
        return self
