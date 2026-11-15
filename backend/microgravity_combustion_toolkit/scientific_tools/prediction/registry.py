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
    model_kind: Literal["mathematical_baseline", "research_diagnostic", "evidence_assessment", "future_research_model"]
    implementation_status: Literal["math_only", "diagnostic_only", "evidence_only", "not_implemented", "validated"]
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
        model_id="idealized_constant_K_d2_law", model_version="0.4.1",
        display_name="Constant-K d² mathematical baseline",
        target_observable="idealized_droplet_diameter_vs_time",
        model_kind="mathematical_baseline", implementation_status="math_only",
        domain_description=(
            "Isolated spherical liquid droplet, steady sample-relative gas with exactly "
            "zero flow by default; optional explicit opt-in for <=0.01 m/s (1 cm/s) "
            "with warning and a coefficient measured at matching nonzero flow. "
            "The cap is a project convention, NOT a validated flow threshold. "
            "Reported effective residual acceleration no greater than 1e-3 g0 "
            "(size-blind project screening convention only), plus a positive hot-flame "
            "d² coefficient with separately documented and matching fuel identity, "
            "initial diameter, support, pressure, temperature, complete gas mixture, "
            "flow and gravity conditions. The fitted interval excludes initial heating. "
            "Eligibility permits arithmetic only, not coefficient transfer or fire prediction."
        ),
        required_inputs=(
            "complete ExperimentCase", "geometry.initial_diameter",
            "flow.speed and flow.direction and flow.time_basis (strict zero default; "
            "explicit opt-in to <=0.01 m/s requires matched reference flow)",
            "gravity.effective_acceleration and gravity.measurement_basis",
            "positive measured d2_coefficient with d2_rate units, valid source_id and "
            "matching coefficient_conditions",
            "known single-component fuel and chemical_identifier",
            "known post-transient hot-flame fitting regime",
        ),
        excluded_or_unresolved_physics=(
            "transient droplet heating", "variable burning/evaporation coefficient",
            "support-fiber heat conduction", "multicomponent fuel behavior",
            "soot formation and soot-dependent radiation", "g-jitter and size-dependent buoyancy",
            "unmodeled flow-dependent convection at nonzero speed", "radiative extinction", "complex chemistry",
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
        model_id="cool_flame_regime_flag", model_version="0.4.0",
        display_name="Observed cool-flame evidence matcher (not a regime predictor)",
        target_observable="reported_cool_flame_observations_under_matching_conditions",
        model_kind="evidence_assessment", implementation_status="evidence_only",
        domain_description="Exact condition matching for source-linked, reviewed experimental observations; no neighborhood or ignition prediction.",
        required_inputs=("complete CoolFlameConditions", "curated source-linked observations"),
        excluded_or_unresolved_physics=("low-temperature chemical kinetics", "phase detection limitations", "prediction for untested conditions"),
    ),
    ModelSpecification(
        model_id="transport_dimensionless_diagnostics", model_version="0.4.0",
        display_name="Grashof/Reynolds/Richardson calculations (diagnostic only)",
        target_observable="dimensionless_transport_numbers",
        model_kind="research_diagnostic", implementation_status="diagnostic_only",
        domain_description="Numerical Gr/Re/Ri calculations with supplied SI geometry, acceleration, flow and gas properties; Ri requires nonzero Re. Not an eligibility or flame-regime screening decision.",
        required_inputs=("TransportInputs with property source", "characteristic length and temperature-contrast definitions"),
        excluded_or_unresolved_physics=("unsteady gas flow", "g-jitter", "vector buoyancy and flame structure", "validated Gr/Ri thresholds"),
    ),
    ModelSpecification(
        model_id="coefficient_transfer_assessment", model_version="0.4.0",
        display_name="Run-held-out coefficient transfer eligibility check",
        target_observable="supported_coefficient_transfer_window",
        model_kind="evidence_assessment", implementation_status="evidence_only",
        domain_description="Identical fully reported conditions or a separately reviewed run-held-out transfer window; no transfer model is fitted.",
        required_inputs=("source and target TransferConditions", "coefficient provenance", "independent validated window for nonidentical cases"),
        excluded_or_unresolved_physics=("variable burning coefficient", "extinction", "phase transitions", "unvalidated extrapolation"),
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
