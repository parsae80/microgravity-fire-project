"""Mission relevance of each PSI investigation for a habitat: research relevance, not a fire-safety rating.

    relevance = (applicability × credibility × decision value)^(1/3)

The geometric mean keeps the score on a 0-1 scale while staying multiplicative: an investigation that is weak on
any one factor (wrong conditions, almost no data, nothing that informs a safety choice) cannot rank high.

- Applicability: does the evidence transfer to this habitat? Atmosphere (O2 fraction and pressure, against the
  habitat's operating envelope), airflow past the flame (cabin ventilation, and buoyant flow [α·g·(T_f−T∞)/T∞]^(1/3) when
  ventilation stops in partial gravity, after T'ien and co-workers) and material (real cabin material, emulated material or model fuel).
- Credibility: how far can it be trusted? Distinct test conditions, record detail and sourcing, and whether a
  validated model trained on these tests covers the habitat's atmosphere.
- Decision value: does it inform a safety choice? Burn/extinguish outcomes near the habitat (the flammability
  boundary) and the match with the selected prevention, detection or suppression objective.
"""
from __future__ import annotations

import math
from functools import lru_cache

import pandas as pd

from backend.config import HABITATS, MATERIAL_RELEVANCE
from backend.data.registry import DOCUMENTED_ATMOSPHERE, REGISTRY, psi_source_links
from backend.data.loader import load_tests

FUNCTIONS = ('prevention', 'detection', 'suppression')

# Habitat operating envelope around the nominal atmosphere (off-nominal control band, cf. ISS 19.5-23.5% O2),
# used when the habitat has no stated range (exploration habitats state 30-34% O2 at 8.2-10.2 psia in config).
ENVELOPE_HALF = {'x_o2': .02, 'pressure_kpa': 7.0}
# Distance scales for "close to the habitat" (one standard unit) and the measurement tolerance of a test.
ATM_SCALE = {'x_o2': .05, 'pressure_kpa': 15.0}
TEST_TOLERANCE = {'x_o2': .01, 'pressure_kpa': 3.0}

# Airflow past a flame. Nominal cabin ventilation is ~8-20 cm/s (NASA-STD-3001 Vol. 2); when ventilation stops, a
# flame in partial gravity still sees the characteristic buoyant velocity u_g = [α·g·(T_f − T∞)/T∞]^(1/3)
# (Olson, Ferkul & T'ien 1988), with α ≈ 2.2e-5 m²/s for air near 300 K and a near-limit flame temperature of
# 1600 K: ≈9.8 cm/s at 1 g, ≈5.4 cm/s on the Moon, ≈7.1 cm/s on Mars and 0 in orbit.
VENTILATION_CM_S = 10.0
ALPHA_AIR_M2_S = 2.2e-5
T_AIR_K, T_FLAME_K = 300.0, 1600.0
FLOW_FACTOR_SIGMA = math.log(3.0)  # a tested flow within a factor of 3 of the habitat flow is "one unit" away
QUIESCENT_FAMILIES = {'droplet', 'gaseous', 'oxygen_fed'}  # tested without forced flow (0 cm/s)

NOT_APPLICABLE = .5  # e.g. smoke tests have no flame atmosphere to match: neutral, neither credit nor penalty
UNKNOWN = .3         # not recorded: above zero, below a measured match
FLOOR = .05          # keeps the geometric mean defined; a part at the floor is effectively missing

RECORD_LEVELS = (('test', 1.), ('test_day', .6), ('condition_summary', .4))
FULL_CONDITIONS = 30  # this many distinct test conditions (or more) gives full credit
CONDITION_COLUMNS = (('x_o2', 2), ('pressure_kpa', 0), ('flow_cm_s', 0), ('thickness_mm', 2), ('d0_mm', 1),
                     ('fuel_fraction', 2), ('burner_x_o2', 2), ('fuel_name', None), ('material', None))

GRADES = ((.7, 'strong', 'Strong transfer'), (.5, 'partial', 'Partial transfer'), (0., 'indirect', 'Indirect evidence'))


def buoyant_velocity_cm_s(gravity_g: float | None) -> float:
    g = max(float(gravity_g or 0.), 0.) * 9.81
    return (ALPHA_AIR_M2_S * g * (T_FLAME_K - T_AIR_K) / T_AIR_K) ** (1 / 3) * 100


def _f(x: float | None) -> float:
    return max(FLOOR, min(1., x if x is not None else UNKNOWN))


def _geo(*parts: float) -> float:
    return math.exp(sum(math.log(_f(p)) for p in parts) / len(parts))


def _records(df: pd.DataFrame, investigation_id: str):
    own = df[df['investigation_id'].eq(investigation_id)] if len(df) else df
    for level, factor in RECORD_LEVELS:
        part = own[own['record_type'].eq(level)]
        if len(part): return part, level, factor
    return own.iloc[0:0], None, 0.


def _pct(x: float) -> str: return f'{x * 100:.0f}%'


# --- Applicability -------------------------------------------------------------------------------------------

def _overlap(lo: float, hi: float, a: float, b: float) -> float:
    """Share of the habitat interval [a, b] covered by the tested interval [lo, hi]."""
    return max(0., min(hi, b) - max(lo, a)) / (b - a)


def _envelope(h) -> dict:
    """Habitat operating band: its stated range (e.g. 30-34% O2 for exploration habitats) or nominal ± ENVELOPE_HALF."""
    ranges = {'x_o2': h.x_o2_range, 'pressure_kpa': h.pressure_range_kpa}
    return {k: tuple(ranges[k]) if ranges[k] else (getattr(h, k) - ENVELOPE_HALF[k], getattr(h, k) + ENVELOPE_HALF[k]) for k in ENVELOPE_HALF}


def _band_gap(v, lo: float, hi: float):
    """Distance from a value (or Series) to the band [lo, hi]; 0 inside it."""
    return (lo - v).clip(lower=0) + (v - hi).clip(lower=0) if isinstance(v, pd.Series) else max(lo - v, 0.) + max(v - hi, 0.)


def _atm_d2(x, p, env: dict):
    return (_band_gap(x, *env['x_o2']) / ATM_SCALE['x_o2']) ** 2 + (_band_gap(p, *env['pressure_kpa']) / ATM_SCALE['pressure_kpa']) ** 2


def _habitat_text(h, env: dict) -> str:
    (x0, x1), (p0, p1) = env['x_o2'], env['pressure_kpa']
    if h.x_o2_range or h.pressure_range_kpa:
        o2 = f'{_pct(x0)}–{_pct(x1)}' if x1 > x0 else _pct(x0)
        kpa = f'{p0:.0f}–{p1:.0f}' if p1 > p0 else f'{p0:.0f}'
        return f'{o2} O₂ at {kpa} kPa'
    return f'{_pct(h.x_o2)} O₂ / {h.pressure_kpa:.0f} kPa'


def _atmosphere(part: pd.DataFrame, investigation_id: str, h) -> dict:
    if h.x_o2 is None or h.pressure_kpa is None:
        return {'value': UNKNOWN, 'basis': None, 'n_near': 0, 'text': 'Habitat atmosphere not set.', 'gaps': []}
    env = _envelope(h)
    doc = DOCUMENTED_ATMOSPHERE.get(investigation_id)
    rows = part[part['oxygen_location'].eq('ambient') & part['x_o2'].notna()] if len(part) else part
    if len(rows) and doc and doc.get('pressure_kpa') is not None and rows['pressure_kpa'].isna().any():
        rows = rows.assign(pressure_kpa=rows['pressure_kpa'].fillna(doc['pressure_kpa']))  # O2 per test, pressure from documents
    rows = rows[rows['pressure_kpa'].notna()] if len(rows) else rows
    if len(rows):
        x, p, basis = rows['x_o2'], rows['pressure_kpa'], 'measured'
        x_lo, x_hi, p_lo, p_hi = x.min(), x.max(), p.min(), p.max()
        d2 = _atm_d2(x, p, env)
        near, n_near = math.exp(-.5 * float(d2.min())), int(d2.le(1.).sum())
    elif doc:
        lo, hi = doc['x_o2']
        x_lo, x_hi = lo, (hi if hi is not None else lo)
        p_lo, p_hi = doc['pressure_kpa_range'] if doc.get('pressure_kpa_range') else (doc['pressure_kpa'], doc['pressure_kpa'])
        basis, n_near = 'documented', 0
        # Closest documented point to the habitat band.
        x = min(max(sum(env['x_o2']) / 2, x_lo), x_hi)
        pp = min(max(sum(env['pressure_kpa']) / 2, p_lo), p_hi)
        near = math.exp(-.5 * _atm_d2(x, pp, env))
    else:
        return {'value': UNKNOWN, 'basis': None, 'n_near': 0, 'text': 'O₂ and pressure are not recorded for these tests.',
                'gaps': ['No recorded O₂ or pressure to compare with the habitat']}
    tol_x, tol_p = TEST_TOLERANCE['x_o2'], TEST_TOLERANCE['pressure_kpa']
    bracket_x = _overlap(x_lo - tol_x, x_hi + tol_x, *env['x_o2'])
    bracket_p = _overlap(p_lo - tol_p, p_hi + tol_p, *env['pressure_kpa'])
    value = .5 * near + .25 * bracket_x + .25 * bracket_p
    tested = f'{_pct(x_lo)}–{_pct(x_hi)} O₂' if x_hi > x_lo else f'{_pct(x_lo)} O₂'
    tested += f' at {p_lo:.0f}–{p_hi:.0f} kPa' if p_hi > p_lo else f' at {p_lo:.0f} kPa'
    habitat = _habitat_text(h, env)
    cover = 'brackets' if min(bracket_x, bracket_p) > .9 else 'partly covers' if max(bracket_x, bracket_p) > 0 else 'does not reach'
    text = f'{"Tested" if basis == "measured" else "Documented"} {tested} {cover} the habitat ({habitat}).'
    gaps = []
    (ex0, ex1), (ep0, ep1) = env['x_o2'], env['pressure_kpa']
    if bracket_x < .9:
        gaps.append(f'No tests above {_pct(x_hi)} O₂; the habitat band reaches {_pct(ex1)}' if x_hi < ex1
                    else f'No tests below {_pct(x_lo)} O₂; the habitat band starts at {_pct(ex0)}')
    if bracket_p < .9:
        band = f'{ep0:.0f}–{ep1:.0f} kPa' if h.pressure_range_kpa else f'{h.pressure_kpa:.0f} kPa'
        gaps.append(f'No tests across {band} (tested {p_lo:.0f}–{p_hi:.0f} kPa)' if p_hi > p_lo else f'No tests at {band} (tested only {p_lo:.0f} kPa)')
    return {'value': value, 'basis': basis, 'n_near': n_near, 'text': text, 'gaps': gaps}


def _tested_flows(part: pd.DataFrame, family: str) -> list[float]:
    flows = [float(v) for v in part['flow_cm_s'].dropna()] if len(part) else []
    if len(part) and 'flow_cm_s_values' in part:
        for cell in part['flow_cm_s_values'].dropna():
            flows += [float(v) for v in str(cell).split(';') if v.strip().replace('.', '', 1).isdigit()]
    if not flows and len(part) and family in QUIESCENT_FAMILIES:
        flows = [0.]
    return sorted(set(round(f, 1) for f in flows))


def _flow_match(u: float, flows: list[float]) -> float:
    return max(math.exp(-.5 * (math.log((u + 1) / (t + 1)) / FLOW_FACTOR_SIGMA) ** 2) for t in flows)


def _flow(part: pd.DataFrame, family: str, h) -> dict:
    g = h.gravity_g or 0.
    u_b = buoyant_velocity_cm_s(g)
    still = f'buoyant flow {u_b:.1f} cm/s when ventilation stops' if u_b > .05 else 'still air when ventilation stops (0 g)'
    flows = _tested_flows(part, family)
    if not flows:
        return {'value': UNKNOWN, 'text': f'Airflow not recorded; the habitat sees {still} and ~{VENTILATION_CM_S:.0f} cm/s ventilation.',
                'gaps': ['Airflow past the sample is not recorded'], 'flows': []}
    worst, nominal = _flow_match(u_b, flows), _flow_match(VENTILATION_CM_S, flows)
    value = .5 * worst + .5 * nominal
    tested = 'quiescent (no forced flow)' if flows == [0.] else f'{flows[0]:g}–{flows[-1]:g} cm/s' if len(flows) > 1 else f'{flows[0]:g} cm/s'
    text = f'Tested {tested}; the habitat sees {still} and ~{VENTILATION_CM_S:.0f} cm/s ventilation.'
    gaps = []
    if worst < .6:
        gaps.append(f'No tests at the {u_b:.1f} cm/s buoyant flow of {g:g} g' if u_b > .05 else 'No tests in still air (ventilation off in 0 g)')
    if nominal < .6:
        gaps.append(f'No tests at cabin ventilation (~{VENTILATION_CM_S:.0f} cm/s)')
    if flows == [0.] and u_b > .05:
        text += ' Quiescent 0 g flames are the conservative bound for partial gravity.'
    return {'value': value, 'text': text, 'gaps': gaps, 'flows': flows}


MATERIAL_TEXT = {'cabin_material': 'Real cabin materials.', 'emulated_material': 'Materials that emulate cabin materials.',
                 'model_fuel': 'Model fuels (droplets, gases or plastics), not cabin materials.', 'none': 'No burning material (aerosol or dust tests).'}


# --- Credibility ---------------------------------------------------------------------------------------------

@lru_cache(maxsize=1)
def _models() -> tuple[dict, ...]:
    """Served models (validated or few-data) with the investigations they train on and their tested ranges."""
    try:
        from backend.models.specs import SPECS, add_derived_features
        from backend.models.store import load_artifact
        from backend.models.train import training_rows
    except Exception:  # model stack unavailable: ranking still works without the model term
        return ()
    tests = add_derived_features(load_tests().tests)
    out = []
    for spec in SPECS:
        try:
            artifact = load_artifact(spec)
        except ValueError:
            artifact = None
        if not artifact: continue
        rows = training_rows(spec, tests)
        out.append({'id': spec.id, 'label': spec.label, 'low_confidence': bool(artifact.get('low_confidence')),
                    'bounds': artifact.get('bounds', {}), 'investigations': frozenset(rows['investigation_id'].dropna().unique())})
    return tuple(out)


def _model(investigation_id: str, h) -> dict:
    best = {'value': 0., 'text': 'No validated model is trained on these tests.', 'model': None}
    for m in _models():
        if investigation_id not in m['investigations']: continue
        checks = {k: getattr(h, k) for k in ('x_o2', 'pressure_kpa') if k in m['bounds'] and getattr(h, k) is not None}
        inside = all(m['bounds'][k][0] <= v <= m['bounds'][k][1] for k, v in checks.items())
        ambient = 'x_o2' in m['bounds']  # oxygen-fed flames take burner oxygen, not the cabin atmosphere
        if inside and ambient:
            value = .6 if m['low_confidence'] else 1.
            text = f'{m["label"]} covers the habitat atmosphere{" (few data, use with caution)" if m["low_confidence"] else ""}.'
        else:
            value = .35 if not m['low_confidence'] else .2
            text = f'{m["label"]} is trained here but the habitat lies outside its tested range (extrapolation).'
        if value > best['value']:
            best = {'value': value, 'text': text, 'model': m['id']}
    return best


def _conditions(part: pd.DataFrame) -> int:
    if not len(part): return 0
    cols = []
    for col, digits in CONDITION_COLUMNS:
        if col not in part: continue
        s = part[col]
        cols.append(s.round(digits).astype(str) if digits is not None and pd.api.types.is_numeric_dtype(s) else s.astype(str).str.lower())
    return int(pd.concat(cols, axis=1).drop_duplicates().shape[0]) if cols else 1


# --- Decision value ------------------------------------------------------------------------------------------

def _boundary(part: pd.DataFrame, h, detection: bool = False) -> dict:
    if not len(part):
        return {'value': UNKNOWN * .5, 'text': 'No PSI records loaded yet.', 'gaps': []}
    if detection:
        return {'value': .7, 'text': 'Measured smoke and aerosol data from burning materials inform detector design and alarm thresholds.', 'gaps': []}
    outcomes = [c for c in ('outcome_extinguished', 'outcome_burned') if c in part]
    mixed = [c for c in outcomes if part[c].isin((0, 1)).any() and part[c].dropna().nunique() > 1]
    if mixed:
        rows = part[part['oxygen_location'].eq('ambient') & part['x_o2'].notna() & part['pressure_kpa'].notna()]
        if len(rows) and h.x_o2 is not None and h.pressure_kpa is not None:
            d2 = _atm_d2(rows['x_o2'], rows['pressure_kpa'], _envelope(h))
            near = rows[d2.le(4.)]
            if any(near[c].dropna().nunique() > 1 for c in mixed):
                return {'value': 1., 'text': 'Both burning and extinction were observed near the habitat atmosphere: the flammability boundary is mapped where it matters.', 'gaps': []}
        return {'value': .7, 'text': 'Both burning and extinction were observed, so a flammability boundary is mapped, but not near the habitat atmosphere.',
                'gaps': ['Burn/extinguish boundary not tested near the habitat atmosphere']}
    if any(part[c].dropna().nunique() == 1 for c in outcomes):
        return {'value': .45, 'text': 'Only one outcome was observed (always burned or always went out), so no boundary is mapped.',
                'gaps': ['Only one outcome observed, no flammability boundary']}
    return {'value': .45, 'text': 'Measured quantities (spread or burning rates, smoke, flame size) inform design but no burn/extinguish outcome is recorded.',
            'gaps': []}


# --- Ranking -------------------------------------------------------------------------------------------------

def rank(habitat_key: str, functions: list[str] | None = None) -> list[dict]:
    if habitat_key not in HABITATS: raise ValueError(f'Unknown habitat: {habitat_key}')
    focus = set(functions) if functions is not None else set(FUNCTIONS)
    unknown = focus - set(FUNCTIONS)
    if unknown: raise ValueError(f'Unknown safety function(s): {", ".join(sorted(unknown))}')
    h = HABITATS[habitat_key]
    df = load_tests().tests
    results = []
    for info in REGISTRY.values():
        part, level, level_factor = _records(df, info.investigation_id)
        detection = info.family == 'detection'

        # Applicability
        atm = ({'value': NOT_APPLICABLE, 'basis': None, 'n_near': 0, 'gaps': [],
                'text': 'Smoke and aerosol tests have no flame atmosphere to match (neutral).'} if detection
               else _atmosphere(part, info.investigation_id, h))
        flow = _flow(part, info.family, h)
        material = MATERIAL_RELEVANCE.get(info.material_class, 0.)
        if detection and info.material_class == 'none': material = NOT_APPLICABLE
        applicability = _geo(atm['value'], flow['value'], material)

        # Credibility
        n_cond = _conditions(part)
        conditions = min(1., math.log1p(n_cond) / math.log1p(FULL_CONDITIONS))
        quality = float(part['source_ref'].notna().mean()) * level_factor if len(part) else 0.
        model = _model(info.investigation_id, h)
        credibility = .4 * conditions + .3 * quality + .3 * model['value']

        # Decision value
        boundary = _boundary(part, h, detection)
        # Share of the objectives this study can serve that are selected: a single-purpose study is not penalised
        # when several objectives are selected, and drops to 0 when its objective is not selected.
        served = focus.intersection(info.safety_functions)
        objective = len(served) / min(len(focus), len(info.safety_functions)) if focus and info.safety_functions else 0.
        decision = .5 * boundary['value'] + .5 * objective

        score = _geo(applicability, credibility, decision)
        grade = next((key, label) for cut, key, label in GRADES if score >= cut)
        level_text = {'test': 'per-test records', 'test_day': 'per-test-day records', 'condition_summary': 'condition summaries'}.get(level, '')
        cred_text = (f'{n_cond} distinct test condition{"s" if n_cond != 1 else ""} in {len(part)} {level_text}. {model["text"]}' if len(part)
                     else 'No PSI records loaded yet.')
        goals = ', '.join(g for g in info.safety_functions if g in focus) or 'none of the selected objectives'
        gaps = atm['gaps'] + flow['gaps'] + boundary['gaps']
        if info.material_class == 'model_fuel': gaps.append('No cabin materials tested')
        if len(part) and model['value'] < .6: gaps.append('No validated model covers the habitat atmosphere')

        flags = []
        if not len(part): flags.append('no_psi_records_loaded')
        if atm['basis'] == 'documented': flags.append('atmosphere_from_documents')
        if level == 'test_day': flags.append('day_level_records_only')
        elif level == 'condition_summary': flags.append('summary_records_only')
        if h.gravity_g is not None and .05 < h.gravity_g < .95: flags.append('no_direct_partial_gravity_data')
        if h.assumption: flags.append('habitat_atmosphere_assumption')
        if len(part) and part['oxygen_location'].eq('burner_supplied').any(): flags.append('some_tests_burner_oxygen_not_ambient')
        elif not len(part) and info.oxygen_location == 'burner_supplied': flags.append('burner_oxygen_not_ambient')
        if info.status != 'archived': flags.append(f'{info.status}_experiment_no_psi_data_yet')

        evidence = {'test': 'measured_tests', 'test_day': 'day_level_records', 'condition_summary': 'summary_records'}.get(level, 'metadata_only')
        source_refs = list(info.source_refs)
        if info.psi_id:
            links = psi_source_links(info.psi_id)
            for url in (links.get('url'), links.get('psi_record_url')):
                if url and url not in source_refs: source_refs.append(url)
        r5 = lambda v: round(float(v), 5)
        results.append({
            'investigation_id': info.investigation_id, 'title': info.title, 'family': info.family, 'hardware': info.hardware,
            'score': r5(score), 'grade': grade[0], 'grade_label': grade[1],
            'breakdown': {'applicability': r5(applicability), 'credibility': r5(credibility), 'decision': r5(decision)},
            'parts': {'atmosphere': r5(atm['value']), 'airflow': r5(flow['value']), 'material': r5(material),
                      'conditions': r5(conditions), 'record_quality': r5(quality), 'model_coverage': r5(model['value']),
                      'flammability_boundary': r5(boundary['value']), 'objective_match': r5(objective)},
            'reasons': {'applicability': ' '.join([atm['text'], flow['text'], MATERIAL_TEXT.get(info.material_class, '')]).strip(),
                        'credibility': cred_text,
                        'decision': f'{boundary["text"]} Serves: {goals}.'},
            'gaps': list(dict.fromkeys(gaps))[:4],
            'model_id': model['model'], 'n_conditions': n_cond, 'tested_flows_cm_s': flow['flows'],
            'habitat_flow': {'buoyant_cm_s': round(buoyant_velocity_cm_s(h.gravity_g), 2), 'ventilation_cm_s': VENTILATION_CM_S},
            'safety_functions': list(info.safety_functions), 'n_tests': int(len(part)), 'record_level': level,
            'n_tests_near_habitat': atm['n_near'], 'atmosphere_basis': atm['basis'], 'flags': flags,
            'notes': info.notes, 'status': info.status, 'objective': info.objective, 'evidence_level': evidence,
            'source_refs': source_refs})
    # Investigations with loaded PSI records come first; catalog-only (planned or not yet downloaded) ones follow.
    return sorted(results, key=lambda r: (r['evidence_level'] == 'metadata_only', -r['score'], r['investigation_id']))
