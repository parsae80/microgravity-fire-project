"""Assess whether a documented d² coefficient has evidence for transfer.

No model-fit coefficients, windows, or validation metrics are invented. Window
registration is an application-side reviewed data operation, never an LLM tool.
"""
from __future__ import annotations

import math
import json
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from ..quantities import FiniteReal
from .outcomes import ToolOutcome, input_error
from .cool_flame import CoolFlameConditions


class TransferConditions(CoolFlameConditions):
    """Comparable droplet setup with a phase and transient-fitting record."""
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    burning_regime: Literal["hot_flame", "cool_flame", "evaporation_only"] | None = None
    fit_excludes_initial_transient: bool | None = None


class CoefficientTransferQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    source: TransferConditions
    target: TransferConditions
    coefficient_m2_s: FiniteReal
    coefficient_source_id: str = Field(min_length=1)
    source_run_id: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_query(self) -> "CoefficientTransferQuery":
        if self.coefficient_m2_s <= 0:
            raise ValueError("Coefficient must be > 0 m²/s.")
        if not self.coefficient_source_id.strip() or not self.source_run_id.strip():
            raise ValueError("Coefficient source and run identifiers must not be blank.")
        return self


class BoundedRange(BaseModel):
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")
    low: FiniteReal
    high: FiniteReal

    @model_validator(mode="after")
    def order(self) -> "BoundedRange":
        if self.low > self.high:
            raise ValueError("Range low must not exceed high.")
        return self

    def contains(self, x: float) -> bool:
        return self.low <= x <= self.high


class ValidatedTransferWindow(BaseModel):
    """Human-reviewed, run-held-out evidence; ingested by application, never LLM.

    A declaration can be structurally reviewed, but the library cannot itself
    authenticate dataset/run provenance or reproduce the reported benchmark.
    """
    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")
    window_id: str = Field(min_length=1)
    model_version: str = Field(min_length=1)
    fuel_identifier: str = Field(min_length=1)
    gas_composition_location: str = Field(min_length=1)
    flow_reference_frame: str = Field(min_length=1)
    fuel_composition_type: Literal["single_component"]
    burning_regime: Literal["hot_flame"]
    support: Literal["free", "tethered"]
    flow_direction: Literal["quiescent", "toward_sample", "away_from_sample", "crossflow"]
    gravity_basis: Literal["effective_residual", "surface_acceleration"]
    gas_species: tuple[str, ...]  # allowed constituents, e.g. O2,N2; no hidden diluent swap
    gas_fraction_ranges: dict[str, BoundedRange]  # every species bounded, not only oxygen
    numeric_ranges: dict[str, BoundedRange]
    dataset_ids: tuple[str, ...] = Field(min_length=1)
    calibration_run_ids: tuple[str, ...] = Field(min_length=1)
    holdout_run_ids: tuple[str, ...] = Field(min_length=2)
    observed_max_relative_error: FiniteReal
    accepted_max_relative_error: FiniteReal
    reviewed_by: str = Field(min_length=1)
    review_reference: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_window(self) -> "ValidatedTransferWindow":
        required = {
            "initial_diameter_m", "pressure_pa", "temperature_k", "flow_speed_m_s",
            "gravity_m_s2", "O2_mole_fraction",
        }
        if set(self.numeric_ranges) != required:
            raise ValueError("Transfer window must bound each of the six defined numerical dimensions.")
        if "O2" not in self.gas_species or set(self.gas_fraction_ranges) != set(self.gas_species):
            raise ValueError("Every gas species, including O2, needs its own bounded mole-fraction range.")
        if (len(set(self.gas_species)) != len(self.gas_species)
                or any(not species.strip() for species in self.gas_species)
                or not self.gas_composition_location.strip()
                or not self.flow_reference_frame.strip()
                or not self.reviewed_by.strip() or not self.review_reference.strip()):
            raise ValueError("Review fields and gas species must be nonblank and unique.")
        for name, gas_range in self.gas_fraction_ranges.items():
            if gas_range.low < 0 or gas_range.high > 1:
                raise ValueError(f"Gas mole-fraction bounds for {name} must remain in [0,1].")
        if (self.gas_fraction_ranges["O2"].low != self.numeric_ranges["O2_mole_fraction"].low
                or self.gas_fraction_ranges["O2"].high != self.numeric_ranges["O2_mole_fraction"].high):
            raise ValueError("O2 mole-fraction limits must agree in both range maps.")
        if set(self.calibration_run_ids) & set(self.holdout_run_ids):
            raise ValueError("Calibration and held-out runs cannot overlap.")
        if len(set(self.holdout_run_ids)) != len(self.holdout_run_ids):
            raise ValueError("Held-out run IDs must be unique.")
        if len(set(self.calibration_run_ids)) != len(self.calibration_run_ids):
            raise ValueError("Calibration run IDs must be unique.")
        if self.observed_max_relative_error < 0 or self.accepted_max_relative_error < 0:
            raise ValueError("Transfer error metrics cannot be negative.")
        if self.observed_max_relative_error > self.accepted_max_relative_error:
            raise ValueError("Held-out transfer errors exceed this window's registered acceptance criterion.")
        return self


def _matching_conditions(a: TransferConditions, b: TransferConditions) -> bool:
    for name in ("fuel_identifier", "fuel_phase", "geometry_kind", "pressure_reference", "gas_composition_location",
                 "flow_reference_frame", "support", "flow_direction", "gravity_basis",
                 "burning_regime", "fuel_composition_type", "fit_excludes_initial_transient"):
        if getattr(a, name) != getattr(b, name):
            return False
    for name in ("initial_diameter_m", "pressure_pa", "temperature_k", "flow_speed_m_s", "gravity_m_s2"):
        if not math.isclose(getattr(a, name), getattr(b, name), abs_tol=0, rel_tol=1e-9):
            return False
    return (a.gas_mole_fractions.keys() == b.gas_mole_fractions.keys()
            and all(math.isclose(a.gas_mole_fractions[k], b.gas_mole_fractions[k], abs_tol=1e-9, rel_tol=0)
                    for k in a.gas_mole_fractions))


def _in_window(point: TransferConditions, window: ValidatedTransferWindow) -> bool:
    if (point.fuel_identifier != window.fuel_identifier
            or point.pressure_reference != "absolute"
            or point.gas_composition_location != window.gas_composition_location
            or point.flow_reference_frame != window.flow_reference_frame
            or point.fuel_phase != "liquid" or point.geometry_kind != "single_droplet"
            or point.support != window.support
            or point.flow_direction != window.flow_direction
            or point.gravity_basis != window.gravity_basis
            or point.burning_regime != window.burning_regime
            or point.fuel_composition_type != window.fuel_composition_type
            or set(point.gas_mole_fractions) != set(window.gas_species)):
        return False
    values = {name: getattr(point, name) for name in window.numeric_ranges if name != "O2_mole_fraction"}
    values["O2_mole_fraction"] = point.gas_mole_fractions["O2"]
    return (all(window.numeric_ranges[name].contains(value) for name, value in values.items())
            and all(window.gas_fraction_ranges[species].contains(fraction)
                    for species, fraction in point.gas_mole_fractions.items()))


def assess_coefficient_transfer(
    query: CoefficientTransferQuery | dict,
    windows: tuple[ValidatedTransferWindow, ...] | list[ValidatedTransferWindow] | list[dict] = (),
) -> ToolOutcome:
    """Evaluate recorded coefficient reuse; never computes physical extinction."""
    tool = "assess_coefficient_transfer"
    try:
        q = query if isinstance(query, CoefficientTransferQuery) else CoefficientTransferQuery.model_validate_json(json.dumps(query, allow_nan=False))
        if not isinstance(windows, (list, tuple)) or len(windows) > 1000:
            raise ValueError("windows must be an application-reviewed list of <=1000 entries.")
        approved = tuple(w if isinstance(w, ValidatedTransferWindow) else ValidatedTransferWindow.model_validate_json(json.dumps(w, allow_nan=False))
                         for w in windows)
    except (ValidationError, TypeError, ValueError) as exc:
        return input_error(tool, exc)
    missing = tuple(f"{which}.{name}" for which, cond in (("source", q.source), ("target", q.target))
                    for name in type(cond).model_fields if getattr(cond, name) is None)
    if missing:
        return ToolOutcome(
            tool=tool, status="insufficient_inputs", missing_inputs=missing,
            suggested_next_action="supply_inputs",
            limitations=("Transfer cannot infer undocumented coefficient or target conditions.",),
        )
    unsupported = []
    for name in ("fuel_identifier", "fuel_phase", "geometry_kind", "pressure_reference", "gas_composition_location",
                 "flow_reference_frame", "support", "burning_regime", "fuel_composition_type", "gravity_basis", "flow_direction"):
        if getattr(q.source, name) != getattr(q.target, name):
            unsupported.append(f"{name}: source and target differ")
    if q.source.fuel_composition_type != "single_component" or q.source.burning_regime != "hot_flame":
        unsupported.append("Only a single-component hot-flame coefficient can be screened.")
    if not q.source.fit_excludes_initial_transient or not q.target.fit_excludes_initial_transient:
        unsupported.append("Reference fit must exclude initial heating; target must request the same phase.")
    if set(q.source.gas_mole_fractions) != set(q.target.gas_mole_fractions):
        unsupported.append("Diluent species differ; no cross-diluent transfer is supported.")
    if unsupported:
        return ToolOutcome(
            tool=tool, status="unsupported", out_of_domain=tuple(unsupported),
            suggested_next_action="review_conditions",
            limitations=("No numerical coefficient has been transferred.",),
        )
    evidence = (q.coefficient_source_id + ":" + q.source_run_id,)
    if _matching_conditions(q.source, q.target):
        return ToolOutcome(
            tool=tool, status="success", result={"decision": "exact_conditions_arithmetic_only",
                                                  "eligible_for_research_transfer": False,
                                                  "coefficient_m2_s": q.coefficient_m2_s},
            evidence_ids=evidence, validation_status="not_validated_for_prediction",
            scientific_basis=("All provided source and target conditions match within numeric representation tolerance.",),
            limitations=("No cross-condition coefficient transfer was tested or performed.",
                         "Matching inputs do not establish accuracy, extinction, or droplet burnout time."),
        )
    matching = [w for w in approved
                if q.source_run_id not in w.holdout_run_ids
                and _in_window(q.source, w) and _in_window(q.target, w)]
    if not matching:
        return ToolOutcome(
            tool=tool, status="insufficient_evidence", evidence_ids=evidence,
            suggested_next_action="load_evidence", validation_status="not_validated_for_prediction",
            limitations=("No registered, reviewed, run-held-out transfer window contains both cases.",
                         "Numerical proximity alone does not establish coefficient transferability."),
        )
    selected = sorted(matching, key=lambda w: (w.observed_max_relative_error, w.window_id))[0]
    return ToolOutcome(
        tool=tool, status="success",
        result={"decision": "within_reported_reviewed_transfer_window",
                "eligible_for_research_transfer": True, "coefficient_m2_s": q.coefficient_m2_s,
                "window_id": selected.window_id, "model_version": selected.model_version,
                "reported_max_relative_k_error": selected.observed_max_relative_error,
                "accepted_max_relative_k_error": selected.accepted_max_relative_error,
                "holdout_run_count": len(selected.holdout_run_ids)},
        evidence_ids=tuple(sorted({*evidence, *selected.dataset_ids, selected.review_reference})),
        validation_status="reviewed_transfer_window_reported",
        scientific_basis=("Both cases fall inside one application-registered coefficient-transfer window.",
                          "The window reports disjoint calibration and validation run IDs with a stated held-out error metric."),
        limitations=(
            "Window review and benchmark measurements are reported by the application, not reproduced by this function.",
            "Reported coefficient transfer is a research comparison, not a validated flame or safety prediction.",
            "Changing temperature, size, or oxygen may invalidate constant-K and phase assumptions despite a bounded window.",
        ),
        suggested_next_action="inspect_evidence",
    )
