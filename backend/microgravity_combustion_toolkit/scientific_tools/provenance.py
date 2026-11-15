"""Source-linked evidence and observation labels for experimental investigations."""
from __future__ import annotations

import re
from typing import Literal
import math

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, model_validator
from .quantities import FiniteReal, Quantity, require_dimension


class SpeciesFraction(BaseModel):
    """One gas constituent, on a mole-fraction basis."""
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    species: str = Field(min_length=1)
    mole_fraction: FiniteReal

    @model_validator(mode="after")
    def range_check(self) -> "SpeciesFraction":
        if not 0 <= self.mole_fraction <= 1:
            raise ValueError("Species mole fraction must be in [0,1].")
        return self


class CoefficientConditions(BaseModel):
    """Conditions under which a d² coefficient was obtained.

    Unknown fields remain None and cause the Phase-1 applicability gate to block.
    Stored alongside the measurement, not inferred from the target case.
    """
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    fuel_name: str | None = None
    chemical_identifier: str | None = None
    fuel_composition_type: Literal["single_component", "mixture", "not_reported"] = "not_reported"
    initial_diameter: Quantity | None = None
    support: Literal["free", "tethered", "mounted", "not_reported"] = "not_reported"
    pressure: Quantity | None = None
    pressure_reference: Literal["absolute", "gauge", "not_reported"] = "not_reported"
    temperature: Quantity | None = None
    species_mole_fractions: tuple[SpeciesFraction, ...] | None = None
    gas_composition_location: str | None = None
    flow_speed: Quantity | None = None
    flow_reference_frame: str | None = None
    flow_direction: Literal["quiescent", "toward_sample", "away_from_sample", "crossflow", "unknown"] = "unknown"
    effective_acceleration: Quantity | None = None
    gravity_measurement_basis: Literal["effective_residual", "surface_acceleration", "not_reported"] = "not_reported"
    burning_regime: Literal["hot_flame", "cool_flame", "evaporation_only", "not_reported"] = "not_reported"
    fit_excludes_initial_transient: bool | None = None
    sooting_observation: Literal["present", "absent", "unknown", "not_observed"] = "unknown"

    @model_validator(mode="after")
    def validate_conditions(self) -> "CoefficientConditions":
        for label, quantity, dimension in (
            ("initial_diameter", self.initial_diameter, "length"),
            ("pressure", self.pressure, "pressure"),
            ("temperature", self.temperature, "temperature"),
            ("flow_speed", self.flow_speed, "speed"),
            ("effective_acceleration", self.effective_acceleration, "acceleration"),
        ):
            if quantity is not None:
                require_dimension(quantity, dimension, f"coefficient_conditions.{label}")
        if self.initial_diameter is not None and self.initial_diameter.si_value <= 0:
            raise ValueError("Coefficient reference initial diameter must be positive.")
        if self.pressure is not None and self.pressure.si_value <= 0:
            raise ValueError("Coefficient reference pressure must be positive and absolute.")
        if self.flow_speed is not None and (
            (self.flow_speed.si_value == 0) != (self.flow_direction == "quiescent")
        ):
            raise ValueError("Reference flow direction must agree with exactly zero/nonzero speed.")
        if self.gas_composition_location is not None and not self.gas_composition_location.strip():
            raise ValueError("Coefficient gas_composition_location cannot be blank.")
        if self.species_mole_fractions is not None:
            symbols = [s.species for s in self.species_mole_fractions]
            if len(symbols) < 2 or len(symbols) != len(set(symbols)):
                raise ValueError("Reference gas mixture needs at least two unique species.")
            if not math.isclose(sum(s.mole_fraction for s in self.species_mole_fractions), 1.0,
                                rel_tol=0, abs_tol=1e-6):
                raise ValueError("Reference gas mole fractions must sum to one.")
        return self



class Source(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    source_id: str = Field(min_length=1)
    kind: Literal["external", "synthetic"]
    title: str = Field(min_length=1)
    url: HttpUrl | None = None
    doi: str | None = None
    dataset_version: str | None = None
    license_id: str | None = None
    sha256: str | None = None
    extraction_method: str | None = None

    @model_validator(mode="after")
    def validate_source(self) -> "Source":
        if not self.source_id.strip():
            raise ValueError("source_id must contain non-whitespace characters.")
        if self.kind == "external" and not (self.url or self.doi):
            raise ValueError("External source needs a source URL or DOI.")
        if self.sha256 is not None and not re.fullmatch(r"[0-9a-fA-F]{64}", self.sha256):
            raise ValueError("sha256 must be a 64-character hex digest.")
        return self


class Uncertainty(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    kind: Literal["absolute", "relative", "not_reported"]
    magnitude: FiniteReal | None = None
    unit: str | None = None
    confidence_level: FiniteReal | None = None

    @model_validator(mode="after")
    def validate_uncertainty(self) -> "Uncertainty":
        if self.kind == "not_reported":
            if self.magnitude is not None or self.unit is not None:
                raise ValueError("not_reported cannot provide a magnitude or unit.")
        elif self.magnitude is None or self.unit is None:
            raise ValueError("Reported uncertainty requires magnitude and unit.")
        if self.magnitude is not None and self.magnitude < 0:
            raise ValueError("Uncertainty cannot be negative.")
        if self.kind == "relative" and self.unit != "fraction":
            raise ValueError("Relative uncertainty uses the 'fraction' unit.")
        if self.confidence_level is not None and not 0 < self.confidence_level <= 1:
            raise ValueError("confidence_level must be in (0,1].")
        return self


State = Literal["present", "absent", "unknown", "not_observed"]


class Measurement(BaseModel):
    """Measured quantity OR qualitative state; neither implies another state.

    For a numerical observation provide ``quantity``; for flame/cool-flame/
    droplet-presence use ``state``. Both need explicit uncertainty reporting.
    """
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    measurement_id: str = Field(min_length=1)
    variable: str = Field(min_length=1)
    source_id: str = Field(min_length=1)
    acquisition_method: str = Field(min_length=1)
    time: Quantity | None = None
    quantity: Quantity | None = None
    state: State | None = None
    uncertainty: Uncertainty
    sensor: str | None = None
    coefficient_conditions: CoefficientConditions | None = None

    @model_validator(mode="after")
    def validate_measurement(self) -> "Measurement":
        if not self.source_id.strip():
            raise ValueError("Measurement source_id must contain non-whitespace characters.")
        if self.coefficient_conditions is not None and self.variable != "d2_coefficient":
            raise ValueError("coefficient_conditions is only valid for d2_coefficient records.")
        if (self.quantity is None) == (self.state is None):
            raise ValueError("Provide exactly one of quantity and state.")
        if self.time is not None:
            require_dimension(self.time, "time", "measurement.time")
        qualitative = {"visible_flame_state", "cool_flame_evidence", "droplet_presence"}
        if self.variable in qualitative and self.state is None:
            raise ValueError(f"{self.variable} must use a state label, not a numeric surrogate.")
        if self.quantity is not None and self.uncertainty.kind == "absolute":
            if self.uncertainty.unit != self.quantity.unit:
                raise ValueError("Absolute measurement uncertainty unit must match quantity unit.")
        return self


class ExperimentRun(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    investigation_id: str = Field(min_length=1)
    run_id: str = Field(min_length=1)
    facility: str = Field(min_length=1)
    apparatus: str = Field(min_length=1)
    objective: str = Field(min_length=1)
    sensors: tuple[str, ...] = ()
    experiment_date: str | None = None  # no inferred dates
