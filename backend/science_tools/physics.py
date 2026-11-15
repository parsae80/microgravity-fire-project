"""Pure scientific utilities. Values are calculated, never represented as PSI observations."""
from __future__ import annotations
import math
from typing import Any
from backend.config import PSI_TO_KPA, ATM_TO_KPA, MICROGRAVITY_MAX_G, NORMAL_GRAVITY_MIN_G

UNITS = {'kpa': 1., 'psi': PSI_TO_KPA, 'atm': ATM_TO_KPA}

def finite(value: Any, label: str, *, nonnegative: bool = False, positive: bool = False) -> float:
    try:
        number = float(value)
    except (ValueError, TypeError) as exc:
        raise ValueError(f'{label} must be a finite number') from exc
    if not math.isfinite(number) or (nonnegative and number < 0) or (positive and number <= 0):
        raise ValueError(f'{label} must be {"positive" if positive else "nonnegative" if nonnegative else "finite"}')
    return number

def convert_pressure(value: float, from_unit: str, to_unit: str) -> float:
    src, dst = from_unit.lower(), to_unit.lower()
    if src not in UNITS or dst not in UNITS:
        raise ValueError('Pressure units must be kPa, psi, or atm')
    return finite(value, 'pressure', nonnegative=True) * UNITS[src] / UNITS[dst]

def normalize_oxygen(value: float, unit: str) -> float:
    if unit not in ('percent', 'fraction'):
        raise ValueError('Oxygen unit must explicitly be percent or fraction')
    x = finite(value, 'oxygen', nonnegative=True) / (100 if unit == 'percent' else 1)
    if x > 1: raise ValueError('Oxygen fraction must be between 0 and 1')
    return x

def calculate_partial_o2(oxygen_fraction: float, total_pressure_kpa: float) -> dict:
    x = normalize_oxygen(oxygen_fraction, 'fraction')
    kpa = x * finite(total_pressure_kpa, 'pressure', nonnegative=True)
    return {'p_o2_kpa': kpa, 'p_o2_psi': convert_pressure(kpa, 'kpa', 'psi'), 'formula': 'p_O2 = x_O2 * P_total', 'units': {'p_o2_kpa': 'kPa', 'p_o2_psi': 'psi'}, 'status': 'ok'}

def classify_gravity(g: float | None) -> str:
    if g is None: return 'unknown'
    value = finite(g, 'gravity', nonnegative=True)
    if value <= MICROGRAVITY_MAX_G: return 'microgravity'
    if value < NORMAL_GRAVITY_MIN_G: return 'partial_gravity_no_direct_data'
    if value <= 1.05: return 'earth_like'
    return 'outside_supported_range'

def validate_conditions(inputs: dict) -> dict:
    """Validate initial conditions; never treat missing conditions as measurements."""
    errors = []
    nonnegative = ('pressure_kpa','pressure_psi','gravity_g','flow_cm_s','k_mm2_s','d0_mm','density_kg_m3','thickness_mm')
    strictly_positive = ('k_mm2_s','d0_mm','density_kg_m3','thickness_mm')
    fractions = ('x_o2','x_co2','x_he','x_n2','x_ar','x_xe','burner_x_o2')
    values={}
    for key in (*nonnegative,*fractions):
        if inputs.get(key) is None: continue
        try:
            if key in fractions: val=normalize_oxygen(inputs[key],'fraction')
            else: val=finite(inputs[key],key,nonnegative=True,positive=(key in strictly_positive))
            values[key]=val
        except ValueError as exc: errors.append(str(exc))
    if inputs.get('oxygen_location') is not None and inputs['oxygen_location'] not in ('ambient','burner_supplied'):
        errors.append('oxygen_location must be ambient or burner_supplied')
    if inputs.get('fuel_name') is not None and not isinstance(inputs['fuel_name'],str):
        errors.append('fuel_name must be a string')
    # Fractions describe a physical mixture only if provided as ambient gas components.
    mixture = [values[k] for k in ('x_o2','x_co2','x_he','x_n2','x_ar','x_xe') if k in values]
    if sum(mixture)>1.000001 and inputs.get('oxygen_location','ambient')=='ambient':
        errors.append('Ambient gas mole fractions must sum to <= 1')
    return {'status':'invalid_input' if errors else 'ok','errors':errors}

def compare_atmospheres(a: dict, b: dict) -> dict:
    def convert(h: dict) -> dict:
        x = normalize_oxygen(h['oxygen'], h['oxygen_unit'])
        p = convert_pressure(h['pressure'], h['pressure_unit'], 'kpa')
        return {'x_o2': x, 'pressure_kpa': p, **calculate_partial_o2(x,p)}
    left, right = convert(a), convert(b)
    return {'status':'ok', 'a':left,'b':right, 'delta_p_o2_kpa': right['p_o2_kpa']-left['p_o2_kpa'], 'limitations':['Equal oxygen partial pressure does not imply equal flammability.','Values are input scenarios, not NASA measurements.']}

def calculate_d2_burning_time(d0_mm: float, k_mm2_s: float, *, k_source: str = 'user_supplied') -> dict:
    d = finite(d0_mm, 'd0_mm', positive=True)
    k = finite(k_mm2_s, 'k_mm2_s', positive=True)
    return {'status':'ok','burn_time_s': d*d/k,'formula':'d(t)^2 = d0^2 - K*t', 'inputs':{'d0_mm':d,'k_mm2_s':k,'k_source':k_source},'limitations':['Idealized d²-law result, not a measured extinction time.','Applicability depends on fuel, environment and burning regime.']}
