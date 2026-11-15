"""Conservative cool-flame observation matching; never predicts future ignition."""
from __future__ import annotations

import math
import json
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from ..quantities import FiniteReal
from .outcomes import ToolOutcome, input_error


class CoolFlameConditions(BaseModel):
    """All physical values are SI; missing values are explicitly unknown."""
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    fuel_identifier: str | None = None
    fuel_phase: Literal["liquid"] | None = None
    geometry_kind: Literal["single_droplet"] | None = None
    fuel_composition_type: Literal["single_component", "mixture"] | None = None
    gas_composition_location: str | None = None
    flow_reference_frame: str | None = None
    initial_diameter_m: FiniteReal | None = None
    pressure_pa: FiniteReal | None = None
    pressure_reference: Literal["absolute"] | None = None
    temperature_k: FiniteReal | None = None
    gas_mole_fractions: dict[str, FiniteReal] | None = None
    support: Literal["free", "tethered"] | None = None
    flow_speed_m_s: FiniteReal | None = None
    flow_direction: Literal["quiescent", "toward_sample", "away_from_sample", "crossflow"] | None = None
    gravity_m_s2: FiniteReal | None = None
    gravity_basis: Literal["effective_residual", "surface_acceleration"] | None = None

    @model_validator(mode="after")
    def validate_values(self) -> "CoolFlameConditions":
        for name in ("initial_diameter_m", "pressure_pa", "temperature_k"):
            v = getattr(self, name)
            if v is not None and v <= 0:
                raise ValueError(f"{name} must be > 0.")
        for name in ("flow_speed_m_s", "gravity_m_s2"):
            v = getattr(self, name)
            if v is not None and v < 0:
                raise ValueError(f"{name} must be >= 0.")
        for name in ("fuel_identifier", "gas_composition_location", "flow_reference_frame"):
            value = getattr(self, name)
            if value is not None and not value.strip():
                raise ValueError(f"{name} cannot be blank.")
        gas = self.gas_mole_fractions
        if gas is not None:
            if not gas or "O2" not in gas or any(not k.strip() or v < 0 or v > 1 for k, v in gas.items()):
                raise ValueError("Gas mixture must explicitly specify O2 and 0..1 mole fractions.")
            if not math.isclose(sum(gas.values()), 1.0, rel_tol=0, abs_tol=1e-6):
                raise ValueError("Gas mole fractions must sum to 1.")
        if self.flow_speed_m_s is not None and self.flow_direction is not None:
            if (self.flow_speed_m_s == 0) != (self.flow_direction == "quiescent"):
                raise ValueError("Flow speed and direction disagree (zero means quiescent).")
        return self

    def required_missing(self) -> tuple[str, ...]:
        return tuple(name for name in type(self).model_fields if getattr(self, name) is None)


class CoolFlameObservation(BaseModel):
    """One labeled experiment. 'absent' requires an explicit detection method."""
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    source_id: str = Field(min_length=1)
    run_id: str = Field(min_length=1)
    origin: Literal["experimental", "synthetic"]
    review_status: Literal["reviewed", "unreviewed"]
    conditions: CoolFlameConditions
    cool_flame_state: Literal["present", "absent", "unknown", "not_observed"]
    observation_method: str | None = None
    source_locator: str | None = None

    @model_validator(mode="after")
    def validate_observation(self) -> "CoolFlameObservation":
        if not self.source_id.strip() or not self.run_id.strip():
            raise ValueError("source_id and run_id must not be blank.")
        if self.conditions.required_missing():
            raise ValueError("Observation conditions must be complete; missing: " + ", ".join(self.conditions.required_missing()))
        if self.cool_flame_state == "absent" and (not self.observation_method or not self.observation_method.strip()):
            raise ValueError("An explicit absence label needs an observation/detection method.")
        if self.origin == "experimental" and (not self.source_locator or not self.source_locator.strip()):
            raise ValueError("Experimental observations require a traceable source locator.")
        return self


def _matches(query: CoolFlameConditions, observed: CoolFlameConditions) -> bool:
    if (query.fuel_identifier.strip().casefold() != observed.fuel_identifier.strip().casefold()
            or query.fuel_phase != observed.fuel_phase
            or query.geometry_kind != observed.geometry_kind
            or query.pressure_reference != observed.pressure_reference
            or query.fuel_composition_type != observed.fuel_composition_type
            or query.gas_composition_location.strip().casefold() != observed.gas_composition_location.strip().casefold()
            or query.flow_reference_frame.strip().casefold() != observed.flow_reference_frame.strip().casefold()
            or query.support != observed.support or query.flow_direction != observed.flow_direction
            or query.gravity_basis != observed.gravity_basis):
        return False
    for name in ("initial_diameter_m", "pressure_pa", "temperature_k", "flow_speed_m_s", "gravity_m_s2"):
        if not math.isclose(getattr(query, name), getattr(observed, name), rel_tol=1e-9, abs_tol=0):
            return False
    left, right = query.gas_mole_fractions, observed.gas_mole_fractions
    return left.keys() == right.keys() and all(
        math.isclose(left[k], right[k], abs_tol=1e-9, rel_tol=0) for k in left
    )


def flag_possible_cool_flame_regime(
    query: CoolFlameConditions | dict,
    observations: tuple[CoolFlameObservation, ...] | list[CoolFlameObservation] | tuple[dict, ...] | list[dict] = (),
) -> ToolOutcome:
    """Report comparable *documented observations*, not regime predictions.

    Synthetic/unreviewed records are excluded from scientific matches; no
    numerical neighborhood is assumed without independently reviewed windows.
    """
    name = "flag_possible_cool_flame_regime"
    try:
        target = query if isinstance(query, CoolFlameConditions) else CoolFlameConditions.model_validate_json(json.dumps(query, allow_nan=False))
        if not isinstance(observations, (list, tuple)):
            raise ValueError("observations must be a list of curated records.")
        if len(observations) > 5000:
            raise ValueError("Too many observations (maximum 5000). Filter the data catalog first.")
        records = tuple(
            r if isinstance(r, CoolFlameObservation) else CoolFlameObservation.model_validate_json(json.dumps(r, allow_nan=False))
            for r in observations
        )
    except (ValidationError, ValueError, TypeError, AttributeError) as exc:
        return input_error(name, exc)
    missing = target.required_missing()
    if missing:
        return ToolOutcome(
            tool=name, status="insufficient_inputs", missing_inputs=missing,
            limitations=("Matching requires documented conditions; omitted fields are not inferred.",),
            suggested_next_action="supply_inputs", validation_status="evidence_matching_only",
        )
    if not records:
        return ToolOutcome(
            tool=name, status="insufficient_evidence", suggested_next_action="load_evidence",
            validation_status="evidence_matching_only",
            limitations=("No curated cool-flame observations were supplied by the application.",),
        )
    eligible = tuple(r for r in records if r.origin == "experimental" and r.review_status == "reviewed")
    matches = [r for r in eligible if _matches(target, r.conditions)]
    if not matches:
        return ToolOutcome(
            tool=name, status="insufficient_evidence", suggested_next_action="inspect_evidence",
            validation_status="evidence_matching_only",
            limitations=(
                "No reviewed experimental runs exactly match all required conditions.",
                "Near-condition inference is disabled until independently justified matching tolerances exist.",
                "Unreviewed or synthetic records cannot establish experimental cool-flame occurrence.",
            ),
        )
    positives = [r for r in matches if r.cool_flame_state == "present"]
    negatives = [r for r in matches if r.cool_flame_state == "absent"]
    if positives and negatives:
        classification = "conflicting_observations"
    elif positives:
        classification = "observed_in_matching_cases"
    elif negatives:
        classification = "not_observed_in_matching_cases"
    else:
        classification = "observations_uninformative"
    ids = tuple(sorted({f"{r.source_id}:{r.run_id}" for r in matches}))
    return ToolOutcome(
        tool=name, status="success" if classification != "observations_uninformative" else "partial",
        result={"classification": classification, "matching_run_count": len(matches),
                "present_count": len(positives), "explicit_absence_count": len(negatives),
                "unlabeled_count": len(matches) - len(positives) - len(negatives),
                "matching_run_ids": ids},
        evidence_ids=ids,
        validation_status="evidence_matching_only",
        scientific_basis=("Qualitative classification from labeled, reviewed, source-linked observations with matching reported conditions.",),
        limitations=(
            "A matching observed case does not predict this case's future flame regime.",
            "An explicit reported non-detection is not proof that all cool-flame activity was absent.",
            "Review status and source locators are asserted by the application dataset; they are not authenticated here.",
        ),
        suggested_next_action="inspect_evidence" if classification in ("conflicting_observations", "observations_uninformative") else "none",
    )
