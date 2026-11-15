"""Strict physical quantities with explicit dimensions, units and SI conversion.

No gauge pressure, mass fraction, hidden conversion, or implicit missing balance gas.
The original value/unit are retained in serialization; ``si()`` is a view.
"""
from __future__ import annotations

import math
from numbers import Real
from typing import Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator
from typing import Annotated

Dimension = Literal["pressure", "temperature", "length", "speed", "acceleration", "time", "d2_rate"]

# factor to SI plus SI unit. Offset-based temperature conversions intentionally
# excluded: only absolute Kelvin is accepted by the experimental schema.
_UNITS: dict[str, dict[str, tuple[float, str]]] = {
    "pressure": {"Pa": (1.0, "Pa"), "kPa": (1000.0, "Pa"),
                 "bar": (100000.0, "Pa"), "atm": (101325.0, "Pa"),
                 "psi": (6894.757293168361, "Pa")},
    "temperature": {"K": (1.0, "K")},
    "length": {"m": (1.0, "m"), "mm": (0.001, "m"), "um": (0.000001, "m")},
    "speed": {"m/s": (1.0, "m/s"), "mm/s": (0.001, "m/s")},
    "acceleration": {"m/s2": (1.0, "m/s2"), "g0": (9.80665, "m/s2")},
    "time": {"s": (1.0, "s"), "ms": (0.001, "s")},
    "d2_rate": {"m2/s": (1.0, "m2/s"), "mm2/s": (1e-6, "m2/s")},
}


def _finite_real(value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, Real):
        raise ValueError("Magnitude must be a finite numeric value, not a bool or numeric string.")
    try:
        result = float(value)
    except (ValueError, OverflowError):
        raise ValueError("Magnitude must be finite and representable.") from None
    if not math.isfinite(result):
        raise ValueError("Magnitude must be finite (no NaN/infinity).")
    return result


FiniteReal = Annotated[float, BeforeValidator(_finite_real)]


class Quantity(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)

    dimension: Dimension
    value: FiniteReal
    unit: str = Field(min_length=1)

    @model_validator(mode="after")
    def valid_unit_and_magnitude(self) -> "Quantity":
        conversions = _UNITS[self.dimension]
        if self.unit not in conversions:
            raise ValueError(f"{self.dimension} unit must be one of {list(conversions)}.")
        if self.value < 0:
            raise ValueError(f"{self.dimension} magnitude must be nonnegative.")
        if self.dimension == "temperature" and self.value == 0:
            raise ValueError("Temperature must be >0 K.")
        if not math.isfinite(self.si_value):
            raise ValueError("Quantity SI conversion overflowed.")
        return self

    @property
    def si_value(self) -> float:
        return self.value * _UNITS[self.dimension][self.unit][0]

    @property
    def si_unit(self) -> str:
        return _UNITS[self.dimension][self.unit][1]

    def si(self) -> dict[str, float | str]:
        """Normalized SI reading. Original ``value`` and ``unit`` remain intact."""
        return {"value": self.si_value, "unit": self.si_unit}


def require_dimension(quantity: Quantity, dimension: Dimension, name: str) -> None:
    if quantity.dimension != dimension:
        raise ValueError(f"{name} must have dimension '{dimension}', not '{quantity.dimension}'.")
