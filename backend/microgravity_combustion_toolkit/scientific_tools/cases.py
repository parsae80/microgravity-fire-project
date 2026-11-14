"""Immutable, reproducible experimental configuration; *not* a fire prediction."""
from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .quantities import FiniteReal, Quantity, require_dimension
from .provenance import ExperimentRun, Measurement, Source


class SpeciesFraction(BaseModel):
    """One gas constituent, immutable and with an explicit mole basis."""
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    species: str = Field(min_length=1)
    mole_fraction: FiniteReal

    @model_validator(mode="after")
    def range_check(self) -> "SpeciesFraction":
        if not 0 <= self.mole_fraction <= 1:
            raise ValueError("Species mole fraction must be in [0,1].")
        return self


class Atmosphere(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    pressure: Quantity
    pressure_reference: Literal["absolute"]  # explicitly provided: no default
    temperature: Quantity
    composition_basis: Literal["mole_fraction"]  # no mass/mole ambiguity
    composition_location: str = Field(min_length=1)
    species_mole_fractions: tuple[SpeciesFraction, ...] = Field(min_length=2)

    @model_validator(mode="after")
    def validate_mixture(self) -> "Atmosphere":
        require_dimension(self.pressure, "pressure", "atmosphere.pressure")
        require_dimension(self.temperature, "temperature", "atmosphere.temperature")
        if self.pressure.value <= 0:
            raise ValueError("Experiment-case chamber pressure must be > 0 absolute.")
        symbols = [component.species for component in self.species_mole_fractions]
        if len(symbols) != len(set(symbols)):
            raise ValueError("Gas mixture contains duplicate species names.")
        if "O2" not in symbols:
            raise ValueError("Atmosphere must explicitly include O2, including when O2=0.")
        if not math.isclose(sum(c.mole_fraction for c in self.species_mole_fractions), 1.0,
                            rel_tol=0.0, abs_tol=1e-6):
            raise ValueError("All species mole fractions must explicitly sum to 1 within 1e-6.")
        return self

    def composition_map(self) -> dict[str, float]:
        return {c.species: c.mole_fraction for c in self.species_mole_fractions}


class Fuel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    name: str = Field(min_length=1)
    phase: Literal["liquid", "solid", "gas"]
    chemical_identifier: str | None = None
    material_class: str | None = None


class Geometry(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    kind: Literal["single_droplet", "solid_sample", "gas_burner"]
    shape: str = Field(min_length=1)
    characteristic_length: Quantity
    initial_diameter: Quantity | None = None
    support: Literal["free", "tethered", "mounted", "not_reported"]
    boundary_description: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_geometry(self) -> "Geometry":
        require_dimension(self.characteristic_length, "length", "geometry.characteristic_length")
        if self.characteristic_length.value <= 0:
            raise ValueError("Geometry characteristic length must be >0.")
        if self.initial_diameter is not None:
            require_dimension(self.initial_diameter, "length", "geometry.initial_diameter")
            if self.initial_diameter.value <= 0:
                raise ValueError("Initial diameter must be >0.")
        if self.kind == "single_droplet":
            if self.shape.lower() != "sphere" or self.initial_diameter is None:
                raise ValueError("Single droplet requires shape='sphere' and initial_diameter.")
            if self.support not in ("free", "tethered"):
                raise ValueError("Single droplet requires free or tethered support.")
        return self


class Flow(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    speed: Quantity | None  # explicit null only when flow was not reported
    direction: Literal["quiescent", "toward_sample", "away_from_sample", "crossflow", "unknown"]
    time_basis: Literal["steady", "transient", "not_reported"]
    reference_frame: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_flow(self) -> "Flow":
        if self.speed is None:
            if self.direction != "unknown" or self.time_basis != "not_reported":
                raise ValueError("Unknown flow speed requires direction='unknown' and time_basis='not_reported'.")
            return self
        require_dimension(self.speed, "speed", "flow.speed")
        is_zero = self.speed.si_value == 0
        if is_zero != (self.direction == "quiescent"):
            raise ValueError("Exactly zero flow requires 'quiescent'; nonzero flow cannot be 'quiescent'.")
        return self


class GravityEnvironment(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    effective_acceleration: Quantity | None  # explicit null for unreported acceleration
    measurement_basis: Literal["effective_residual", "surface_acceleration", "not_reported"]
    jitter_characterization: Literal["measured", "not_measured", "not_reported"]
    jitter_rms: Quantity | None = None

    @model_validator(mode="after")
    def validate_gravity(self) -> "GravityEnvironment":
        if self.effective_acceleration is None:
            if self.measurement_basis != "not_reported":
                raise ValueError("Unknown effective acceleration requires measurement_basis='not_reported'.")
        else:
            require_dimension(self.effective_acceleration, "acceleration", "gravity.effective_acceleration")
            if self.measurement_basis == "not_reported":
                raise ValueError("A stated acceleration must identify its measurement basis.")
        if self.jitter_rms is not None:
            require_dimension(self.jitter_rms, "acceleration", "gravity.jitter_rms")
        if self.jitter_characterization == "measured" and self.jitter_rms is None:
            raise ValueError("Measured gravity jitter requires jitter_rms.")
        if self.jitter_characterization != "measured" and self.jitter_rms is not None:
            raise ValueError("jitter_rms requires jitter_characterization='measured'.")
        return self


class ExperimentCase(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)
    case_id: str = Field(min_length=1)
    origin: Literal["synthetic", "experimental"]
    run: ExperimentRun
    fuel: Fuel
    geometry: Geometry
    atmosphere: Atmosphere
    flow: Flow
    gravity: GravityEnvironment
    sources: tuple[Source, ...] = Field(min_length=1)
    measurements: tuple[Measurement, ...] = ()
    notes: str | None = None

    @model_validator(mode="after")
    def validate_case(self) -> "ExperimentCase":
        phases = {"single_droplet": "liquid", "solid_sample": "solid", "gas_burner": "gas"}
        if self.fuel.phase != phases[self.geometry.kind]:
            raise ValueError("Fuel phase conflicts with experimental geometry.")
        source_ids = [s.source_id for s in self.sources]
        if len(source_ids) != len(set(source_ids)):
            raise ValueError("Case source identifiers must be unique.")
        if self.origin == "experimental" and not any(s.kind == "external" for s in self.sources):
            raise ValueError("Experimental cases require a real external source.")
        if self.origin == "synthetic" and not all(s.kind == "synthetic" for s in self.sources):
            raise ValueError("Synthetic cases must not imply external experimental evidence.")
        if len({m.measurement_id for m in self.measurements}) != len(self.measurements):
            raise ValueError("Measurement identifiers must be unique.")
        if any(m.source_id not in source_ids for m in self.measurements):
            raise ValueError("Each measurement must reference an existing case source_id.")
        return self

    def si_summary(self) -> dict[str, object]:
        """Pure SI view of numeric setup; the source record retains original units."""
        return {
            "pressure": self.atmosphere.pressure.si(),
            "temperature": self.atmosphere.temperature.si(),
            "flow_speed": self.flow.speed.si() if self.flow.speed else None,
            "effective_acceleration": self.gravity.effective_acceleration.si() if self.gravity.effective_acceleration else None,
            "characteristic_length": self.geometry.characteristic_length.si(),
            "initial_diameter": self.geometry.initial_diameter.si() if self.geometry.initial_diameter else None,
            "composition_mole_fractions": self.atmosphere.composition_map(),
        }
