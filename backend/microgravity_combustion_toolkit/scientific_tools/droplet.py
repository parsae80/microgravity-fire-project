"""Explicitly idealized constant-K single-droplet d²-law utilities."""

from __future__ import annotations

import math

from ._checks import validate_number
from .models import ScientificResult

_D2_ASSUMPTIONS = [
    "Spherical, isolated liquid droplet; classical d²-law is applicable.",
    "Burning-rate coefficient K is constant over the modeled interval.",
    "K is supplied from an applicable measurement or an independently validated model.",
]
_D2_LIMITATIONS = [
    "Not a flame-extinction model: visible flame may extinguish while liquid remains.",
    "No explicit radiation, transient heating, forced flow, kinetics, soot, or cool flames.",
    "Does not claim universal validity for microgravity droplets or fuels.",
]


def _check_inputs(d0_mm: float, k_mm2_s: float) -> list[str]:
    return (validate_number(d0_mm, "d0_mm", minimum=0.0, strict_minimum=True) +
            validate_number(k_mm2_s, "k_mm2_s", minimum=0.0, strict_minimum=True))


def calculate_d2_burning_time(
    d0_mm: float,
    k_mm2_s: float,
    *,
    endpoint_diameter_mm: float = 0.0,
) -> ScientificResult:
    """Idealized time for diameter to reach a caller-specified endpoint.

    endpoint_diameter_mm=0 reproduces the original d²-law zero-diameter time.
    If given >0, endpoint diameter is a GIVEN threshold, not predicted flame
    extinction.  t = (d0² - d_endpoint²)/K. All inputs must be consistent.
    """
    inputs = {"d0_mm": d0_mm, "k_mm2_s": k_mm2_s,
              "endpoint_diameter_mm": endpoint_diameter_mm}
    errors = _check_inputs(d0_mm, k_mm2_s)
    errors += validate_number(endpoint_diameter_mm, "endpoint_diameter_mm", minimum=0.0)
    if not errors and endpoint_diameter_mm > d0_mm:
        errors.append("endpoint_diameter_mm cannot exceed d0_mm.")
    if errors:
        return ScientificResult(status="error", inputs=inputs, errors=errors,
                                model_scope="idealized_constant_K_d2_law")
    # Factorization mitigates cancellation when endpoint ~ initial diameter.
    t = ((float(d0_mm) - float(endpoint_diameter_mm)) *
         (float(d0_mm) + float(endpoint_diameter_mm))) / float(k_mm2_s)
    if not math.isfinite(t):
        return ScientificResult(status="error", inputs=inputs,
                                errors=["Time calculation exceeds floating-point range."],
                                model_scope="idealized_constant_K_d2_law")
    return ScientificResult(
        status="success",
        result={"burning_time_s": t, "unit": "seconds",
                "endpoint_diameter_mm": float(endpoint_diameter_mm),
                "endpoint_kind": "idealized_zero_diameter" if endpoint_diameter_mm == 0 else "user_supplied_diameter_threshold",
                "is_measured_extinction_time": False},
        formula="t = (d0² − d_endpoint²) / K (constant-K d² law)",
        inputs=inputs, assumptions=_D2_ASSUMPTIONS, limitations=_D2_LIMITATIONS,
        model_scope="idealized_constant_K_d2_law",
    )


def calculate_d2_diameter(d0_mm: float, k_mm2_s: float, elapsed_time_s: float) -> ScientificResult:
    """Compute d(t) = sqrt(max(d0² - Kt, 0)) under constant-K d² law.

    Clamping to zero is ONLY a mathematical endpoint. It cannot be used to
    predict measured flame duration or extinction chemistry.
    """
    inputs = {"d0_mm": d0_mm, "k_mm2_s": k_mm2_s, "elapsed_time_s": elapsed_time_s}
    errors = _check_inputs(d0_mm, k_mm2_s)
    errors += validate_number(elapsed_time_s, "elapsed_time_s", minimum=0.0)
    if errors:
        return ScientificResult(status="error", inputs=inputs, errors=errors,
                                model_scope="idealized_constant_K_d2_law")
    d0, k, t = float(d0_mm), float(k_mm2_s), float(elapsed_time_s)
    try:
        d2 = d0 ** 2 - k * t
    except OverflowError:
        return ScientificResult(status="error", inputs=inputs,
                                errors=["Numerical overflow computing d²(t)."],
                                model_scope="idealized_constant_K_d2_law")
    if math.isnan(d2) or math.isinf(k * t):
        return ScientificResult(status="error", inputs=inputs,
                                errors=["Numerical overflow computing d²(t)."],
                                model_scope="idealized_constant_K_d2_law")
    if math.isinf(d2) and d2 > 0:
        return ScientificResult(status="error", inputs=inputs,
                                errors=["Numerical overflow computing initial d²."],
                                model_scope="idealized_constant_K_d2_law")
    diameter = math.sqrt(max(0.0, d2))
    return ScientificResult(
        status="success",
        result={"diameter_mm": diameter, "d_squared_mm2": max(0.0, d2),
                "elapsed_time_s": t, "reached_zero_diameter_in_model": d2 <= 0.0},
        formula="d(t) = sqrt(max(d0² − Kt, 0))",
        inputs=inputs, assumptions=_D2_ASSUMPTIONS, limitations=_D2_LIMITATIONS,
        model_scope="idealized_constant_K_d2_law",
    )
