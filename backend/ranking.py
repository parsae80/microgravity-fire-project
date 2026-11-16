"""Transparent *research relevance* scores, not fire-safety ratings."""
from __future__ import annotations
import math
from backend.config import HABITATS, DEFAULT_WEIGHTS, ATM_SCALES, SCALE_REALISM, MATERIAL_RELEVANCE
from backend.data.registry import REGISTRY
from backend.data.loader import load_tests

KEYS = tuple(DEFAULT_WEIGHTS)

def _weights(raw: dict | None) -> dict:
    raw = raw or DEFAULT_WEIGHTS
    aliases = {'atmosphere':'atmos','materials':'material','data_availability':'data','safety_function':'function'}
    values = dict(DEFAULT_WEIGHTS)
    for k,v in raw.items():
        k = aliases.get(k,k)
        if k not in values: raise ValueError(f'Unknown weight: {k}')
        number = float(v)
        if not math.isfinite(number) or number < 0: raise ValueError('Weights must be finite and nonnegative')
        values[k] = number
    total = sum(values.values())
    if total <= 0: raise ValueError('At least one ranking weight must be positive')
    return {k: v/total for k,v in values.items()}

def _bounds(part, col):
    vals = part[col].dropna() if col in part else []
    return [float(vals.min()),float(vals.max())] if len(vals) else None

def rank(habitat_key: str, weights: dict | None = None, functions: list[str] | None = None) -> list[dict]:
    if habitat_key not in HABITATS: raise ValueError(f'Unknown habitat: {habitat_key}')
    w = _weights(weights)
    focus = set(functions) if functions is not None else {'prevention','detection','suppression'}
    h = HABITATS[habitat_key]
    df = load_tests().tests
    results=[]
    for info in REGISTRY.values():
        part = df[df['investigation_id'].eq(info.investigation_id) & df['record_type'].eq('test')] if not df.empty else df
        ambient = part[part['oxygen_location'].eq('ambient')] if not part.empty else part
        xr, pr, fr = (_bounds(ambient,'x_o2'), _bounds(ambient,'pressure_kpa'), _bounds(part,'flow_cm_s'))
        # Atmospheric similarity is only scored from measured ambient test conditions.
        atm = 0.
        if xr and pr and h.x_o2 is not None and h.pressure_kpa is not None:
            mid_x = max(xr[0], min(xr[1],h.x_o2))
            mid_p = max(pr[0], min(pr[1],h.pressure_kpa))
            dx = abs(mid_x-h.x_o2)/ATM_SCALES['x_o2']
            dp = abs(mid_p-h.pressure_kpa)/ATM_SCALES['pressure_kpa']
            atm = math.exp(-.5*(dx*dx + dp*dp))
        # Smoke/aerosol detection tests have no flame atmosphere (O2, pressure) to match a habitat against,
        # so for them the atmosphere factor is not applicable and the score is averaged over the other
        # factors. Their data quality counts sourced tests with a recorded material and airflow.
        detection = info.family == 'detection'
        usable = 0.
        if len(part):
            needed = (part['fuel_name'].notna() & part['flow_cm_s'].notna()) if detection else \
                     (part['x_o2'].notna() & part['pressure_kpa'].notna())
            usable = float((part['source_ref'].notna() & needed).mean())
        breakdown = {'atmos':None if detection else atm,'material':MATERIAL_RELEVANCE.get(info.material_class,0.),
                     'scale':SCALE_REALISM.get(info.family,0.), 'data':usable,
                     'function':len(focus.intersection(info.safety_functions))/max(1,len(focus)) if focus else 0.}
        applicable = [key for key in KEYS if breakdown[key] is not None]
        total = sum(w[key] for key in applicable)
        score = sum(w[key]*breakdown[key] for key in applicable)/total if total > 0 else 0.
        flags=['atmosphere_not_applicable_detection'] if detection else []
        if not len(part): flags.append('no_psi_tests_loaded')
        elif not usable: flags.append('no_sourced_usable_atmospheric_rows')
        if h.gravity_g is not None and .05 < h.gravity_g < .95: flags.append('no_direct_partial_gravity_data')
        if h.assumption: flags.append('habitat_atmosphere_assumption')
        if len(part) and part['oxygen_location'].eq('burner_supplied').any(): flags.append('some_tests_burner_oxygen_not_ambient')
        elif not len(part) and info.oxygen_location=='burner_supplied': flags.append('burner_oxygen_not_ambient')
        if info.status != 'archived': flags.append(f'{info.status}_experiment_no_psi_data_yet')
        results.append({'investigation_id':info.investigation_id,'title':info.title,'family':info.family,
                        'hardware':info.hardware,'score':round(score,5),'breakdown':{k:(round(v,5) if v is not None else None) for k,v in breakdown.items()},
                        'weights':w,'safety_functions':list(info.safety_functions),'n_tests':int(len(part)),
                        'ranges':{'x_o2':xr,'pressure_kpa':pr,'flow_cm_s':fr}, 'flags':flags,
                        'notes':info.notes, 'status':info.status, 'objective':info.objective, 'evidence_level':'measured_tests' if len(part) else 'metadata_only',
                        'source_refs':list(info.source_refs)})
    return sorted(results,key=lambda r:(-r['score'],r['investigation_id']))
