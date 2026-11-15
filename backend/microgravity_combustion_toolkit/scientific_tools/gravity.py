"""Project regime classification of effective acceleration, not flame simulation."""

from __future__ import annotations

from ._checks import validate_number
from .models import GravityClass, ScientificResult

DEFAULT_MICROGRAVITY_MAX_G = 1e-3  # project policy, NOT universal physical transition
EARTH_LIKE_MIN_G = 0.95             # project policy
EARTH_LIKE_MAX_G = 1.05             # project policy


def classify_gravity(
    gravity_g: float | None,
    *,
    microgravity_max_g: float = DEFAULT_MICROGRAVITY_MAX_G,
) -> ScientificResult:
    """Classify NONNEGATIVE effective acceleration magnitude in multiples of g0.

    In orbit, the gravitational FIELD may be near 0.9g but residual/EFFECTIVE
    acceleration in a free-falling experimental frame can be ~1e-6g. Supply
    the latter when describing microgravity conditions.

    Thresholds are configurable operational labels, not flame-transition laws.
    Partial gravity deliberately remains unsupported by predictive functions.
    """
    inputs = {"gravity_g": gravity_g, "microgravity_max_g": microgravity_max_g}
    errors = validate_number(microgravity_max_g, "microgravity_max_g", minimum=0.0,
                             strict_minimum=True, maximum=EARTH_LIKE_MIN_G)
    if gravity_g is not None:
        errors += validate_number(gravity_g, "gravity_g", minimum=0.0)
    if not errors and microgravity_max_g >= EARTH_LIKE_MIN_G:
        errors.append("microgravity_max_g must be below the Earth-like classification interval.")
    if errors:
        return ScientificResult(status="error", inputs=inputs, errors=errors,
                                model_scope="operational_regime_label")
    if gravity_g is None:
        category = GravityClass.UNKNOWN
        physical_regime = "unknown"
    elif gravity_g <= microgravity_max_g:
        category = GravityClass.MICROGRAVITY
        physical_regime = "low_effective_acceleration"
    elif gravity_g < EARTH_LIKE_MIN_G:
        category = GravityClass.PARTIAL_UNSUPPORTED
        physical_regime = "partial_gravity"
    elif gravity_g <= EARTH_LIKE_MAX_G:
        category = GravityClass.EARTH_LIKE
        physical_regime = "earth_like"
    else:
        category = GravityClass.OUTSIDE_SUPPORTED
        physical_regime = "above_earth_like"
    return ScientificResult(
        status="success",
        result={"classification": category.value, "physical_regime": physical_regime,
                "gravity_g": gravity_g, "microgravity_max_g": microgravity_max_g,
                "combustion_prediction_supported": False},
        inputs=inputs,
        assumptions=["Input is the magnitude of effective/residual acceleration in the experiment frame.",
                     "Regime boundaries are configurable project policy, not universally accepted physics."],
        limitations=["A scalar regime label cannot predict buoyancy, flame stability, spreading, or extinction.",
                     "Transient g-jitter and acceleration direction are not represented."],
        model_scope="operational_regime_label",
    )
