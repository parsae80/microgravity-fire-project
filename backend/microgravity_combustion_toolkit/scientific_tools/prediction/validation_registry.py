"""Read-only validation-evidence records for each registered model.

There are NO held-out empirical validation results in this release. Entries
make that absence explicit instead of turning test coverage into confidence.
Changing a record to a validated state requires new code, curated NASA data,
run-held-out benchmarks, numerical metrics and scientific review.
"""
from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

from .registry import list_models


class ValidationRecord(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")
    model_id: str = Field(min_length=1)
    model_version: str = Field(min_length=1)
    status: Literal["no_independent_validation"] = "no_independent_validation"
    dataset_ids: tuple[str, ...] = ()
    independent_holdout_by_run: Literal[False] = False
    held_out_run_count: Literal[0] = 0
    error_metrics: tuple[str, ...] = ()
    uncertainty_calibrated: Literal[False] = False
    review_note: str = (
        "No verified experimental dataset, held-out run, evaluation metric, "
        "or uncertainty calibration is registered."
    )


_RECORDS = tuple(
    ValidationRecord(model_id=model.model_id, model_version=model.model_version)
    for model in list_models()
)
_BY_ID = {item.model_id: item for item in _RECORDS}


def list_validation_records() -> tuple[ValidationRecord, ...]:
    return _RECORDS


def get_validation_record(model_id: str) -> ValidationRecord:
    if not isinstance(model_id, str) or model_id not in _BY_ID:
        raise ValueError(f"Unknown model_id {model_id!r}; no validation record exists.")
    return _BY_ID[model_id]
