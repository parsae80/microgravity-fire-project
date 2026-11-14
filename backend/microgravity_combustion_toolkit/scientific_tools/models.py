"""Shared typed results and explicitly defined project conventions."""

from __future__ import annotations

from enum import Enum
from decimal import Decimal
import math
from collections.abc import Mapping
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PressureUnit(str, Enum):
    PSI = "psi"
    KPA = "kPa"
    ATM = "atm"
    PA = "Pa"
    BAR = "bar"


class OxygenUnit(str, Enum):
    PERCENT = "percent"
    FRACTION = "fraction"


class GravityClass(str, Enum):
    MICROGRAVITY = "microgravity"
    PARTIAL_UNSUPPORTED = "unsupported_partial_gravity"
    EARTH_LIKE = "earth_like"
    OUTSIDE_SUPPORTED = "outside_supported_range"
    UNKNOWN = "unknown"


class ScientificResult(BaseModel):
    """Machine-readable result, suitable for orchestration and audit logs.

    'success' means that the *named calculation* succeeded, not that the
    conditions support a flame or that an approximate model is validated.
    """

    model_config = ConfigDict(extra="forbid")

    status: Literal["success", "error"]
    software_version: str = "0.3.1"
    result: dict[str, Any] | None = None
    formula: str | None = None
    inputs: dict[str, Any] = Field(default_factory=dict)
    assumptions: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
    references: list[str] = Field(default_factory=list)
    model_scope: str | None = None

    @model_validator(mode="after")
    def enforce_result_consistency(self) -> "ScientificResult":
        """Guard result shape, without rejecting invalid *caller inputs* in logs."""
        if self.status == "success":
            if not self.result:
                raise ValueError("A success result must contain a nonempty result object.")
            if self.errors:
                raise ValueError("A success result cannot carry errors.")
        else:
            if not self.errors or any(not e.strip() for e in self.errors):
                raise ValueError("An error result must include explanatory errors.")
        def finite_tree(item: Any) -> bool:
            if isinstance(item, float):
                return math.isfinite(item)
            if isinstance(item, Decimal):
                return item.is_finite()
            if isinstance(item, Mapping):
                return all(finite_tree(v) for v in item.values())
            if isinstance(item, (tuple, list)):
                return all(finite_tree(v) for v in item)
            return True
        if self.result is not None and not finite_tree(self.result):
            raise ValueError("Scientific result outputs cannot contain NaN or infinity.")
        return self

    def to_dict(self) -> dict[str, Any]:
        """JSON-safe serialization, even for malformed caller inputs (NaN, object)."""
        def safe(value: Any) -> Any:
            if value is None or isinstance(value, (str, bool, int)):
                return value
            if isinstance(value, float):
                return value if math.isfinite(value) else repr(value)
            if isinstance(value, Enum):
                return safe(value.value)
            if isinstance(value, Mapping):
                return {str(k): safe(v) for k, v in value.items()}
            if isinstance(value, (list, tuple)):
                return [safe(v) for v in value]
            return repr(value)

        return safe(self.model_dump(mode="python", exclude_none=True))
