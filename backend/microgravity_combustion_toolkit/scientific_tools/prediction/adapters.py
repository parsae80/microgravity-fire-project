"""Explicit adapters from the existing experiment-case/provenance models.

Do not fabricate missing measurements; these adapters merely copy reported
values with explicit SI conversion. Scientific applicability is checked later.
"""
from __future__ import annotations

from ..cases import ExperimentCase
from ..provenance import Measurement
from .cool_flame import CoolFlameConditions
from .coefficient_transfer import TransferConditions, CoefficientTransferQuery


def _droplet(case: ExperimentCase) -> None:
    if not isinstance(case, ExperimentCase):
        raise TypeError("case must be a validated ExperimentCase.")
    if case.geometry.kind != "single_droplet" or case.fuel.phase != "liquid":
        raise ValueError("Only single liquid-droplet cases can be mapped to these conditions.")


def cool_flame_conditions_from_case(case: ExperimentCase) -> CoolFlameConditions:
    """Map available case measurements, leaving unknowns as None."""
    _droplet(case)
    return CoolFlameConditions(
        fuel_identifier=case.fuel.chemical_identifier or None,
        fuel_phase="liquid", geometry_kind="single_droplet",
        fuel_composition_type=(case.fuel.composition_type
                               if case.fuel.composition_type != "not_reported" else None),
        gas_composition_location=case.atmosphere.composition_location,
        flow_reference_frame=case.flow.reference_frame,
        initial_diameter_m=case.geometry.initial_diameter.si_value,
        pressure_pa=case.atmosphere.pressure.si_value,
        pressure_reference="absolute",
        temperature_k=case.atmosphere.temperature.si_value,
        gas_mole_fractions=case.atmosphere.composition_map(),
        support=case.geometry.support,
        flow_speed_m_s=case.flow.speed.si_value if case.flow.speed is not None else None,
        flow_direction=case.flow.direction if case.flow.direction != "unknown" else None,
        gravity_m_s2=(case.gravity.effective_acceleration.si_value
                      if case.gravity.effective_acceleration is not None else None),
        gravity_basis=(case.gravity.measurement_basis
                       if case.gravity.measurement_basis != "not_reported" else None),
    )


def transfer_conditions_from_case(
    case: ExperimentCase, *, burning_regime: str | None,
    fit_excludes_initial_transient: bool | None,
) -> TransferConditions:
    """The target burn regime and fitting basis must be explicitly supplied."""
    _droplet(case)
    known = cool_flame_conditions_from_case(case).model_dump()
    known.update(
        burning_regime=burning_regime,
        fit_excludes_initial_transient=fit_excludes_initial_transient,
        fuel_composition_type=(case.fuel.composition_type
                               if case.fuel.composition_type != "not_reported" else None),
    )
    return TransferConditions.model_validate(known)


def transfer_conditions_from_coefficient(record: Measurement) -> TransferConditions:
    """Read measured coefficient source conditions without copying target values."""
    if not isinstance(record, Measurement) or record.variable != "d2_coefficient":
        raise ValueError("A d2_coefficient Measurement is required.")
    ref = record.coefficient_conditions
    if ref is not None and ref.pressure_reference not in ("absolute", "not_reported"):
        raise ValueError("Coefficient reference pressure must be absolute, not gauge.")
    if ref is None:
        raise ValueError("Coefficient lacks recorded reference conditions.")
    return TransferConditions(
        fuel_identifier=ref.chemical_identifier,
        fuel_phase="liquid", geometry_kind="single_droplet",
        gas_composition_location=ref.gas_composition_location,
        flow_reference_frame=ref.flow_reference_frame,
        initial_diameter_m=ref.initial_diameter.si_value if ref.initial_diameter else None,
        pressure_pa=ref.pressure.si_value if ref.pressure else None,
        pressure_reference="absolute" if ref.pressure_reference == "absolute" else None,
        temperature_k=ref.temperature.si_value if ref.temperature else None,
        gas_mole_fractions=({v.species: v.mole_fraction for v in ref.species_mole_fractions}
                            if ref.species_mole_fractions is not None else None),
        support=ref.support if ref.support in ("free", "tethered") else None,
        flow_speed_m_s=ref.flow_speed.si_value if ref.flow_speed else None,
        flow_direction=ref.flow_direction if ref.flow_direction != "unknown" else None,
        gravity_m_s2=ref.effective_acceleration.si_value if ref.effective_acceleration else None,
        gravity_basis=(ref.gravity_measurement_basis
                       if ref.gravity_measurement_basis != "not_reported" else None),
        burning_regime=ref.burning_regime if ref.burning_regime != "not_reported" else None,
        fuel_composition_type=(ref.fuel_composition_type
                               if ref.fuel_composition_type != "not_reported" else None),
        fit_excludes_initial_transient=ref.fit_excludes_initial_transient,
    )


def coefficient_query_from_case(
    source_record: Measurement, target_case: ExperimentCase, *,
    target_burning_regime: str | None, target_fit_excludes_initial_transient: bool | None,
    source_run_id: str,
) -> CoefficientTransferQuery:
    """Build a transfer request, preserving the original coefficient's source ID."""
    if source_record.quantity is None or source_record.quantity.dimension != "d2_rate":
        raise ValueError("Coefficient record must have a d2_rate quantity.")
    return CoefficientTransferQuery(
        source=transfer_conditions_from_coefficient(source_record),
        target=transfer_conditions_from_case(
            target_case, burning_regime=target_burning_regime,
            fit_excludes_initial_transient=target_fit_excludes_initial_transient,
        ),
        coefficient_m2_s=source_record.quantity.si_value,
        coefficient_source_id=source_record.source_id,
        source_run_id=source_run_id,
    )
