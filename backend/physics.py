"""Dashboard physics feature adapter; never estimates unknown burning constants."""
from __future__ import annotations
from typing import Any
from backend.science_tools.physics import calculate_partial_o2, calculate_d2_burning_time, validate_conditions

def physics_row(inputs: dict[str, Any]) -> dict[str, Any]:
    result: dict[str, Any] = {'thermal_regime': 'unknown'}
    if validate_conditions(inputs)['status'] != 'ok':
        return result
    x = inputs.get('x_o2', inputs.get('oxygen_fraction'))
    p = inputs.get('pressure_kpa')
    if x is not None and p is not None and inputs.get('oxygen_location','ambient') == 'ambient':
        result.update(calculate_partial_o2(x,p))
    elif inputs.get('oxygen_location') == 'burner_supplied':
        result['oxygen_note'] = 'Burner-supplied O2 is not ambient oxygen; ambient partial pressure withheld.'
    # NEVER infer the burning-rate constant from an untrained physics stub.
    if inputs.get('d0_mm') is not None and inputs.get('k_mm2_s') is not None:
        result.update(calculate_d2_burning_time(inputs['d0_mm'],inputs['k_mm2_s']))
    return result
