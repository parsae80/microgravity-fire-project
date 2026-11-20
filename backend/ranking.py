"""Transparent *research relevance* scores, not fire-safety ratings."""
from __future__ import annotations
import math
from backend.config import HABITATS, DEFAULT_WEIGHTS, ATM_SCALES, SCALE_REALISM, MATERIAL_RELEVANCE
from backend.data.registry import DOCUMENTED_ATMOSPHERE, REGISTRY, psi_source_links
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

# When no test records both O2 and pressure (or, for smoke detection, there is no flame atmosphere), the
# atmosphere factor scores this value: above zero so missing metadata does not sink an investigation, below
# a measured match so it cannot lead on unknown conditions, and not dropped from the average.
UNMATCHED_ATMOS = .25
# Records per investigation are counted at the finest level PSI provides; coarser levels count for less data.
RECORD_LEVELS = (('test', 1.), ('test_day', .6), ('condition_summary', .4))
FULL_DATA_RECORDS = 100  # this many records (or more) gives full data volume

def _records(df, investigation_id):
    if df.empty: return df, None, 0.
    own = df[df['investigation_id'].eq(investigation_id)]
    for level, factor in RECORD_LEVELS:
        part = own[own['record_type'].eq(level)]
        if len(part): return part, level, factor
    return own.iloc[0:0], None, 0.

def _atmosphere(part, h):
    """Nearest single test to the habitat's (O2, pressure); None when no test records both at ambient."""
    if part.empty or h.x_o2 is None or h.pressure_kpa is None: return None, 0
    rows = part[part['oxygen_location'].eq('ambient') & part['x_o2'].notna() & part['pressure_kpa'].notna()]
    if rows.empty: return None, 0
    d2 = ((rows['x_o2'] - h.x_o2) / ATM_SCALES['x_o2']) ** 2 + ((rows['pressure_kpa'] - h.pressure_kpa) / ATM_SCALES['pressure_kpa']) ** 2
    return float(math.exp(-.5 * float(d2.min()))), int(d2.le(1.).sum())

def _documented_atmosphere(investigation_id, h):
    """Atmosphere match from mission documents (O2 range, nominal pressure); None when nothing is documented."""
    doc = DOCUMENTED_ATMOSPHERE.get(investigation_id)
    if not doc or h.x_o2 is None or h.pressure_kpa is None: return None
    lo, hi = doc['x_o2']
    x = max(lo, min(hi, h.x_o2)) if hi is not None else lo  # with no stated upper bound, use only the stated minimum
    d2 = ((x - h.x_o2) / ATM_SCALES['x_o2']) ** 2 + ((doc['pressure_kpa'] - h.pressure_kpa) / ATM_SCALES['pressure_kpa']) ** 2
    return float(math.exp(-.5 * d2))

def rank(habitat_key: str, weights: dict | None = None, functions: list[str] | None = None) -> list[dict]:
    if habitat_key not in HABITATS: raise ValueError(f'Unknown habitat: {habitat_key}')
    w = _weights(weights)
    focus = set(functions) if functions is not None else {'prevention','detection','suppression'}
    h = HABITATS[habitat_key]
    df = load_tests().tests
    results=[]
    for info in REGISTRY.values():
        part, level, level_factor = _records(df, info.investigation_id)
        ambient = part[part['oxygen_location'].eq('ambient')] if not part.empty else part
        xr, pr, fr = (_bounds(ambient,'x_o2'), _bounds(ambient,'pressure_kpa'), _bounds(part,'flow_cm_s'))
        detection = info.family == 'detection'
        # Smoke/aerosol detection tests have no flame atmosphere to match; flame tests are matched by their
        # nearest single test (both O2 and pressure), not by separate O2 and pressure ranges.
        atm, n_near = (None, 0) if detection else _atmosphere(part, h)
        basis = 'measured' if atm is not None else None
        if atm is None and not detection:
            atm = _documented_atmosphere(info.investigation_id, h)
            if atm is not None: basis = 'documented'
        # Data: share of records with a source reference, times record volume (log scale, full at 100), times
        # how fine the records are (per test > per test day > per condition summary).
        data = 0.
        if len(part):
            volume = min(1., math.log1p(len(part)) / math.log1p(FULL_DATA_RECORDS))
            data = float(part['source_ref'].notna().mean()) * volume * level_factor
        breakdown = {'atmos':atm,'material':MATERIAL_RELEVANCE.get(info.material_class,0.),
                     'scale':SCALE_REALISM.get(info.family,0.), 'data':data,
                     'function':len(focus.intersection(info.safety_functions))/max(1,len(focus)) if focus else 0.}
        score = sum(w[key] * (UNMATCHED_ATMOS if breakdown[key] is None else breakdown[key]) for key in KEYS)
        flags=['atmosphere_not_applicable_detection'] if detection else []
        if not len(part): flags.append('no_psi_records_loaded')
        elif not detection and atm is None: flags.append('atmosphere_not_recorded')
        if basis == 'documented': flags.append('atmosphere_from_documents')
        if level == 'test_day': flags.append('day_level_records_only')
        elif level == 'condition_summary': flags.append('summary_records_only')
        if h.gravity_g is not None and .05 < h.gravity_g < .95: flags.append('no_direct_partial_gravity_data')
        if h.assumption: flags.append('habitat_atmosphere_assumption')
        if len(part) and part['oxygen_location'].eq('burner_supplied').any(): flags.append('some_tests_burner_oxygen_not_ambient')
        elif not len(part) and info.oxygen_location=='burner_supplied': flags.append('burner_oxygen_not_ambient')
        if info.status != 'archived': flags.append(f'{info.status}_experiment_no_psi_data_yet')
        evidence = {'test':'measured_tests','test_day':'day_level_records','condition_summary':'summary_records'}.get(level,'metadata_only')
        source_refs = list(info.source_refs)
        if info.psi_id:
            links = psi_source_links(info.psi_id)
            for url in (links.get('url'), links.get('psi_record_url')):
                if url and url not in source_refs:
                    source_refs.append(url)
        results.append({'investigation_id':info.investigation_id,'title':info.title,'family':info.family,
                        'hardware':info.hardware,'score':round(score,5),'breakdown':{k:(round(v,5) if v is not None else None) for k,v in breakdown.items()},
                        'unmatched_atmosphere_value':UNMATCHED_ATMOS,'weights':w,'safety_functions':list(info.safety_functions),
                        'n_tests':int(len(part)),'record_level':level,'n_tests_near_habitat':n_near,'atmosphere_basis':basis,
                        'ranges':{'x_o2':xr,'pressure_kpa':pr,'flow_cm_s':fr}, 'flags':flags,
                        'notes':info.notes, 'status':info.status, 'objective':info.objective, 'evidence_level':evidence,
                        'source_refs':source_refs})
    # Investigations with loaded PSI records come first; catalog-only (planned or not yet downloaded) ones follow.
    return sorted(results,key=lambda r:(r['evidence_level']=='metadata_only',-r['score'],r['investigation_id']))
