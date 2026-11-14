"""Auditable, hand-curated model catalog; registry entries are NOT evidence of validation.

The LLM is not allowed to create, edit or register scientific models at runtime.
Adding a model requires code review, a separate applicability rule and validation.
"""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field
from typing import Literal


class ModelSpecification(BaseModel):
    """Immutable declaration of a candidate model, not a model implementation."""

    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")
    model_id: str = Field(min_length=1)
    model_version: str = Field(min_length=1)
    display_name: str = Field(min_length=1)
    target_observable: str = Field(min_length=1)
    model_kind: Literal["mathematical_baseline", "future_research_model"]
    implementation_status: Literal["math_only", "not_implemented"]
    validation_status: Literal["not_validated_for_prediction"] = "not_validated_for_prediction"
    validated_dataset_ids: tuple[str, ...] = ()
    independent_holdout_by_run: bool = False
    domain_description: str
    required_inputs: tuple[str, ...]
    excluded_or_unresolved_physics: tuple[str, ...]
    references: tuple[str, ...] = ()
    safety_critical_approved: Literal[False] = False


_REGISTRY = (
    ModelSpecification(
        model_id="idealized_constant_K_d2_law", model_version="0.1.0",
        display_name="Constant-K d² mathematical baseline",
        target_observable="idealized_droplet_diameter_vs_time",
        model_kind="mathematical_baseline", implementation_status="math_only",
        domain_description=(
            "Isolated spherical liquid droplet, reported quiescent steady gas, "
            "reported effective residual acceleration no greater than 1e-3 g0 "
            "(project screening convention only), and an explicitly recorded positive "
            "condition-specific d² coefficient. Eligibility permits arithmetic only."
        ),
        required_inputs=(
            "complete ExperimentCase", "geometry.initial_diameter",
            "flow.speed and flow.direction and flow.time_basis",
            "gravity.effective_acceleration and gravity.measurement_basis",
            "positive measured d2_coefficient with d2_rate units and source_id",
        ),
        excluded_or_unresolved_physics=(
            "transient droplet heating", "variable burning/evaporation coefficient",
            "forced convection", "radiative extinction", "complex chemistry",
            "cool-flame persistence", "flame extinction and droplet disappearance distinction",
        ),
        references=("NASA NP-2015-10-034-JSC (background; not a model validation dataset)",),
    ),
    ModelSpecification(
        model_id="droplet_history_predictor", model_version="0.0.0",
        display_name="Future measured-data droplet history predictor",
        target_observable="droplet_diameter_vs_time",
        model_kind="future_research_model", implementation_status="not_implemented",
        domain_description="Not specified: must be based on curated independent droplet runs.",
        required_inputs=("curated experimental histories", "properties", "independent held-out validation"),
        excluded_or_unresolved_physics=("model formulation is not implemented",),
    ),
    ModelSpecification(
        model_id="radiative_extinction_risk", model_version="0.0.0",
        display_name="Future radiative extinction assessment",
        target_observable="radiative_extinction_behavior",
        model_kind="future_research_model", implementation_status="not_implemented",
        domain_description="No supported domain has been established.",
        required_inputs=("validated radiative/transport/chemistry model", "independent validation"),
        excluded_or_unresolved_physics=("radiation", "transport", "finite-rate chemistry"),
    ),
    ModelSpecification(
        model_id="cool_flame_regime_flag", model_version="0.0.0",
        display_name="Future evidence-grounded cool-flame regime flag",
        target_observable="possible_cool_flame_regime",
        model_kind="future_research_model", implementation_status="not_implemented",
        domain_description="No supported domain has been established.",
        required_inputs=("fuel-specific phase-resolved observations", "supported regime boundary"),
        excluded_or_unresolved_physics=("low-temperature chemical kinetics", "phase/state observability"),
    ),
    ModelSpecification(
        model_id="low_speed_flame_regime", model_version="0.0.0",
        display_name="Future low-flow flame regime classifier",
        target_observable="flame_regime_label",
        model_kind="future_research_model", implementation_status="not_implemented",
        domain_description="No supported domain has been established.",
        required_inputs=("geometry-specific measurements", "flow reference frame", "validated regime definitions"),
        excluded_or_unresolved_physics=("transport and buoyancy coupling", "geometry-specific stretching"),
    ),
    ModelSpecification(
        model_id="solid_fuel_spread_tendency", model_version="0.0.0",
        display_name="Future solid-fuel flame-spread tendency",
        target_observable="qualitative_spread_tendency",
        model_kind="future_research_model", implementation_status="not_implemented",
        domain_description="No supported domain has been established for material/flow/gravity combinations.",
        required_inputs=("solid-fuel source measurements", "geometry-specific independently validated rules"),
        excluded_or_unresolved_physics=("solid pyrolysis", "conduction", "convection", "radiation"),
    ),
    ModelSpecification(
        model_id="spacecraft_fire_risk", model_version="0.0.0",
        display_name="Spacecraft fire risk (NOT AVAILABLE)",
        target_observable="spacecraft_fire_risk",
        model_kind="future_research_model", implementation_status="not_implemented",
        domain_description="No validated or certified safety-assessment domain exists.",
        required_inputs=("validated system-level safety analysis", "independent certification"),
        excluded_or_unresolved_physics=("ignition", "spread", "detection", "suppression", "human exposure"),
    ),
)

_BY_ID = {model.model_id: model for model in _REGISTRY}
assert len(_BY_ID) == len(_REGISTRY)


def list_models() -> tuple[ModelSpecification, ...]:
    """All known candidates, including disabled future models; sorted for stable output."""
    return tuple(sorted(_REGISTRY, key=lambda model: model.model_id))


def get_model(model_id: str) -> ModelSpecification:
    """Find an exact ID; do not guess a close match or substitute another model."""
    if not isinstance(model_id, str) or model_id not in _BY_ID:
        raise ValueError(
            f"Unknown model_id {model_id!r}. Use list_prediction_models for exact IDs."
        )
    return _BY_ID[model_id]
