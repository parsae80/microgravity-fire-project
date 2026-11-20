"""Deterministic data services for Prometheus AI over the cleaned NASA PSI tests.

Every answer is computed with pandas from data/nasa_psi/experiments/cleaned/ (via backend.data.loader)
and the investigation registry; nothing is estimated by the language model. Each result carries
`records`: one citable evidence record per investigation, whose `source_id` (e.g. "PSI-69:FLEX") the
model cites and whose `url` is the dataset DOI when known.
"""
from __future__ import annotations

import math
import re
from functools import lru_cache
from typing import Any

import pandas as pd

from backend.config import DATA_DIR
from backend.data.loader import COLUMNS, load_tests
from backend.data.registry import REGISTRY, InvestigationInfo, psi_source_links

# Columns shown to the model for individual tests, in order of usefulness.
ROW_COLUMNS = [
    'test_id', 'investigation_id', 'fuel_name', 'oxygen_location', 'x_o2', 'burner_x_o2', 'x_co2', 'x_he',
    'pressure_kpa', 'flow_cm_s', 'flow_direction', 'd0_mm', 'thickness_mm', 'outcome_burned',
    'outcome_extinguished', 'k_mm2_s', 'spread_rate_mm_s', 'd_ext_mm', 'burn_time_s', 'test_end', 'flame_type',
    'cool_flame', 'sample_shape', 'heating_level', 'flow_condition', 'net_aging_s', 'record_type', 'test_date',
    'ambient_o2_pct_values', 'fuel_concentrations', 'flames_ignited', 'flow_mode', 'source_ref',
    'source_file', 'source_url', 'psi_record_url',
]
MEASURED = ['k_mm2_s', 'd_ext_mm', 'burn_time_s', 'spread_rate_mm_s', 'net_aging_s']
RANGES = ['x_o2', 'burner_x_o2', 'x_co2', 'x_he', 'pressure_kpa', 'flow_cm_s', 'd0_mm', 'thickness_mm']
ALIASES = {'CFI-G': 'ACME-CFI-G', 'BRE': 'ACME-BRE', 'E-FIELD': 'ACME-E-FIELD', 'CLD': 'ACME-CLD',
           'S-FLAME': 'ACME-s-Flame', 'FLAME DESIGN': 'ACME-Flame-Design', 'SAFFIRE-1': 'Saffire-I',
           'SAFFIRE-2': 'Saffire-II', 'SAFFIRE-3': 'Saffire-III', 'SAFFIRE 1': 'Saffire-I',
           'SAFFIRE 2': 'Saffire-II', 'SAFFIRE 3': 'Saffire-III', 'FLEX2': 'FLEX-2', 'BASS2': 'BASS-II',
           'BASS 2': 'BASS-II', 'SAME-2': 'SAME-R'}
FILTER_HELP = ('metadata_filters keys (all optional): investigation_id, fuel_name, oxygen_location (ambient or '
               'burner_supplied), family, min_/max_ + any numeric column (x_o2, burner_x_o2, x_co2, x_he, '
               'pressure_kpa, flow_cm_s, d0_mm, thickness_mm, k_mm2_s, spread_rate_mm_s), outcome_burned (0/1), '
               'outcome_extinguished (0/1), and exact text on test_end, flame_type, sample_shape, heating_level, '
               'flow_condition, record_type (default "test"; also "test_day", "condition_summary", "session"). '
               'Example: {"investigation_id": "FLEX", "min_x_co2": 0.01}. '
               'Gas amounts are mole fractions (30% = 0.30); pressure is kPa.')


def _round(value: Any) -> Any:
    if isinstance(value, float):
        if math.isnan(value):
            return None
        return float(f'{value:.4g}')
    return value


def _source_id(info: InvestigationInfo) -> str:
    return f'{info.psi_id or "registry"}:{info.investigation_id}'


def _file_stamp() -> tuple:
    return tuple(sorted((p.name, p.stat().st_mtime) for p in DATA_DIR.glob('*.csv'))) if DATA_DIR.is_dir() else ()


@lru_cache(maxsize=2)
def _tests_cached(stamp: tuple) -> pd.DataFrame:
    """Loader-normalized core columns plus the extra measured columns kept in each cleaned CSV."""
    core = load_tests().tests
    if core.empty:
        return core
    extras = []
    for path in sorted(DATA_DIR.glob('*.csv')):
        frame = pd.read_csv(path, low_memory=False)
        keep = ['investigation_id', 'test_id'] + [c for c in frame.columns if c not in COLUMNS]
        extras.append(frame[keep].astype({'test_id': str, 'investigation_id': str}))
    extra = pd.concat(extras, ignore_index=True).drop_duplicates(['investigation_id', 'test_id'])
    return core.merge(extra, on=['investigation_id', 'test_id'], how='left')


def tests() -> pd.DataFrame:
    return _tests_cached(_file_stamp())


def resolve_investigation(text: Any) -> str | None:
    """Map 'cfi-g', 'Saffire 2', 'FLEX' ... to a registry ID."""
    if not text or not isinstance(text, (str, int, float)):
        return None
    key = str(text).strip().upper()
    for investigation_id in REGISTRY:
        if investigation_id.upper() == key:
            return investigation_id
    return ALIASES.get(key)


def mentioned_investigations(text: str) -> list[str]:
    """Investigation IDs named in free text, longest names first so 'FLEX-2' wins over 'FLEX'."""
    upper = f' {text.upper()} '
    names = sorted({**{k.upper(): k for k in REGISTRY}, **ALIASES}.items(), key=lambda kv: -len(kv[0]))
    found: list[str] = []
    for name, investigation_id in names:
        pattern = rf'(?<![A-Z0-9-]){re.escape(name)}(?![A-Z0-9]|-[A-Z0-9])'
        if re.search(pattern, upper):
            upper = re.sub(pattern, ' ', upper)
            if investigation_id not in found:
                found.append(investigation_id)
    return found


def _ranges(part: pd.DataFrame) -> dict[str, list[float]]:
    out = {}
    for column in RANGES:
        if column in part and part[column].notna().any():
            out[column] = [_round(float(part[column].min())), _round(float(part[column].max()))]
    return out


def _summary(investigation_id: str, part: pd.DataFrame) -> dict[str, Any]:
    info = REGISTRY[investigation_id]
    summary: dict[str, Any] = {
        'source_id': _source_id(info), 'investigation_id': investigation_id, 'title': info.title,
        'status': info.status, 'psi_id': info.psi_id, 'doi': info.doi,
        'source_files': sorted(set(part['source_file'].dropna().astype(str))) if 'source_file' in part else [],
    }
    if len(part) and 'record_type' in part:
        other = part[part['record_type'].ne('test')]
        if len(other):
            summary['summary_records'] = other['record_type'].value_counts().to_dict()
            if 'flames_ignited' in other and other['flames_ignited'].notna().any():
                summary['flames_ignited_on_test_days'] = int(other['flames_ignited'].sum())
        part = part[part['record_type'].eq('test')]
    summary['n_tests'] = int(len(part))
    if len(part):
        summary['measured_ranges'] = _ranges(part)
        summary['fuels'] = part['fuel_name'].dropna().value_counts().head(8).to_dict()
        for column in ('outcome_burned', 'outcome_extinguished'):
            known = part[column].dropna()
            if len(known):
                summary[column] = {'n_known': int(len(known)), 'n_yes': int(known.sum()),
                                   'fraction_yes': _round(float(known.mean()))}
        for column in MEASURED:
            if column in part and part[column].notna().any():
                values = part[column].dropna()
                summary[column] = {'n': int(len(values)), 'min': _round(float(values.min())),
                                   'mean': _round(float(values.mean())), 'max': _round(float(values.max()))}
    return summary


def _record(summary: dict[str, Any]) -> dict[str, Any]:
    """Evidence record the orchestrator can verify and cite."""
    info = REGISTRY[summary['investigation_id']]
    facts = {k: v for k, v in summary.items() if k not in ('source_id', 'investigation_id', 'title', 'doi', 'source_files')}
    provenance = {'source_ref': f'NASA PSI {info.psi_id} experimental table' if info.psi_id else 'investigation registry'}
    links = psi_source_links(info.psi_id)
    provenance.update({k: v for k, v in links.items() if k in ('url', 'psi_record_url')})
    if summary.get('source_files'):
        provenance['source_file'] = ', '.join(summary['source_files'])
    return {'source_id': summary['source_id'], 'source_title': f'{info.title} ({info.investigation_id})',
            'section': 'NASA PSI test data' if summary.get('n_tests') else 'investigation catalog',
            'text': str(facts), 'provenance': provenance}


def _rows(part: pd.DataFrame, limit: int) -> list[dict[str, Any]]:
    columns = [c for c in ROW_COLUMNS if c in part and part[c].notna().any()]
    return [{k: _round(v) for k, v in row.items() if not (isinstance(v, float) and math.isnan(v)) and v is not None}
            for row in part[columns].head(limit).to_dict('records')]


# --- Services used by ai_engine.agents.tool_registry ------------------------------------------------

def search_investigations(query: str, limit: int = 5) -> dict[str, Any]:
    """Rank catalog entries by word overlap with the query; named investigations come first."""
    df = tests()
    named = mentioned_investigations(query)
    words = {w for w in re.findall(r'[a-z0-9]+', query.lower()) if len(w) > 2}
    scored = []
    for investigation_id, info in REGISTRY.items():
        text = ' '.join(str(x) for x in (investigation_id, info.title, info.objective, info.notes, info.family,
                                         info.hardware, info.design_conditions, *info.fuels, *info.sensors,
                                         *info.measurement_types, *info.safety_functions, info.gravity) if x).lower()
        score = 100 if investigation_id in named else sum(1 for w in words if w in text)
        if score:
            scored.append((score, investigation_id))
    scored.sort(key=lambda item: (-item[0], item[1]))
    results = []
    for _, investigation_id in scored[:limit]:
        info = REGISTRY[investigation_id]
        part = df[df['investigation_id'].eq(investigation_id)] if not df.empty else df
        summary = _summary(investigation_id, part)
        summary.update({'objective': info.objective, 'family': info.family, 'hardware': info.hardware,
                        'safety_functions': list(info.safety_functions), 'documented_fuels': list(info.fuels),
                        'sensors': list(info.sensors), 'varied_vars': list(info.varied_vars),
                        'design_conditions': info.design_conditions, 'notes': info.notes})
        results.append({k: v for k, v in summary.items() if v not in (None, [], '', {})})
    return {'status': 'ok' if results else 'no_match', 'n_results': len(results), 'investigations': results,
            'records': [_record(r) for r in results]}


def query_experimental_data(query: str, filters: dict[str, Any] | None = None, limit: int = 5) -> dict[str, Any]:
    """Filter the loaded NASA PSI tests and return counts, ranges, outcome rates and example rows."""
    df = tests()
    if df.empty:
        return {'status': 'no_data', 'n_matching': 0, 'records': [], 'message': 'No PSI tests are loaded.'}
    filters = dict(filters or {})
    applied: dict[str, Any] = {}
    inferred: dict[str, Any] = {}
    requested = filters.pop('investigation_id', None)
    # The model sometimes passes several investigations at once, e.g. ["FLEX", "CFI"].
    if isinstance(requested, (list, tuple, set)):
        several = [i for i in (resolve_investigation(r) for r in requested) if i]
        several = list(dict.fromkeys(several))
        requested = several[0] if len(several) == 1 else None
        if len(several) > 1:
            df = df[df['investigation_id'].isin(several)]
            applied['investigation_id'] = several
    investigation = resolve_investigation(requested)
    if not investigation and 'investigation_id' not in applied:
        named = [i for i in mentioned_investigations(query) if i in set(df['investigation_id'])]
        if len(named) == 1:
            investigation = named[0]
            inferred['investigation_id'] = investigation
        elif len(named) > 1:
            df = df[df['investigation_id'].isin(named)]
            inferred['investigation_id'] = named
    if investigation:
        df = df[df['investigation_id'].eq(investigation)]
        applied['investigation_id'] = investigation
    if 'fuel_name' not in filters:
        fuels = [f for f in df['fuel_name'].dropna().unique() if re.search(rf'\b{re.escape(str(f))}\b', query.lower())]
        if len(fuels) == 1:
            filters['fuel_name'] = fuels[0]
            inferred['fuel_name'] = fuels[0]
    ignored: dict[str, Any] = {}
    if 'record_type' not in filters:  # tests by default; ask for record_type 'test_day' etc. to see summaries
        df = df[df['record_type'].eq('test')]
    for key, value in filters.items():
        bound = re.fullmatch(r'(min|max)_(.+)', key)
        column = bound.group(2) if bound else key
        if column not in df:
            ignored[key] = 'unknown column'
            continue
        # Accept {'min_x': 1}, {'x': 1} and operator objects such as {'x': {'gt': 0}} or {'x': {'min': 0.2}}.
        conditions = ([('ge' if bound.group(1) == 'min' else 'le', value)] if bound else
                      list(value.items()) if isinstance(value, dict) else [('eq', value)])
        try:
            for op, operand in conditions:
                op = {'min': 'ge', 'gte': 'ge', '>=': 'ge', 'max': 'le', 'lte': 'le', '<=': 'le', '>': 'gt',
                      '<': 'lt', '==': 'eq', 'equals': 'eq'}.get(str(op).lower(), str(op).lower())
                numeric = pd.api.types.is_numeric_dtype(df[column])
                if op in ('ge', 'le', 'gt', 'lt') or (op == 'eq' and numeric):
                    df = df[getattr(df[column], op)(float(operand))]
                elif op in ('eq', 'ne'):
                    match = df[column].astype(str).str.lower().eq(str(operand).lower())
                    df = df[match if op == 'eq' else ~match]
                else:
                    raise ValueError(f'unsupported operator {op}')
            applied[key] = value
        except (TypeError, ValueError) as exc:
            ignored[key] = f'invalid filter: {exc}'
    summaries = [_summary(i, part) for i, part in df.groupby('investigation_id')]
    return {
        'status': 'ok' if len(df) else 'no_match',
        'n_matching': int(len(df)),
        'filters_applied': applied,
        'filters_inferred_from_question': inferred,
        'filters_ignored': ignored,
        'by_investigation': summaries,
        'example_tests': _rows(df, min(max(limit, 1), 10)),
        'note': 'Values are NASA PSI measurements as converted; gravity is approximately 0 g (ISS/Cygnus).',
        'records': [_record(s) for s in summaries],
    }


def compare_experiments(investigation_a: str, investigation_b: str) -> dict[str, Any]:
    """Side-by-side catalog attributes and measured ranges for two investigations."""
    ids = [resolve_investigation(investigation_a) or (mentioned_investigations(investigation_a) or [None])[0],
           resolve_investigation(investigation_b) or (mentioned_investigations(investigation_b) or [None])[0]]
    if None in ids:
        return {'status': 'unknown_investigation', 'requested': [investigation_a, investigation_b],
                'known_ids': sorted(REGISTRY), 'records': []}
    df = tests()
    sides = []
    for investigation_id in ids:
        info = REGISTRY[investigation_id]
        part = df[df['investigation_id'].eq(investigation_id)] if not df.empty else df
        summary = _summary(investigation_id, part)
        summary.update({'objective': info.objective, 'family': info.family, 'hardware': info.hardware,
                        'platform': info.platform, 'fuel_phase': info.fuel_phase,
                        'safety_functions': list(info.safety_functions), 'documented_fuels': list(info.fuels),
                        'sample_shape': info.sample_shape, 'sensors': list(info.sensors),
                        'varied_vars': list(info.varied_vars), 'design_conditions': info.design_conditions})
        sides.append(summary)
    a, b = sides
    overlap = {}
    for column in RANGES:
        ra, rb = a.get('measured_ranges', {}).get(column), b.get('measured_ranges', {}).get(column)
        if ra and rb:
            low, high = max(ra[0], rb[0]), min(ra[1], rb[1])
            overlap[column] = [low, high] if low <= high else 'no overlap'
    return {
        'status': 'ok', 'a': a, 'b': b,
        'same_hardware': a['hardware'] == b['hardware'],
        'same_family': a['family'] == b['family'],
        'shared_safety_functions': sorted(set(a['safety_functions']) & set(b['safety_functions'])),
        'overlapping_measured_ranges': overlap,
        'note': 'Descriptive comparison only; different investigations are not controlled experiments.',
        'records': [_record(a), _record(b)],
    }


def _rate_table(part: pd.DataFrame, by: pd.Series, outcome: str) -> list[dict[str, Any]]:
    rows = []
    for key, group in part.groupby(by, observed=True):
        known = group[outcome].dropna()
        if len(known):
            rows.append({'group': str(key), 'n_tests': int(len(group)), 'n_known': int(len(known)),
                         'fraction_yes': _round(float(known.mean()))})
    return rows


def run_scientific_analysis(question: str, evidence: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Outcome rates by oxygen, pressure, suppressant and fuel for the investigation(s) in the question."""
    df = tests()
    named = [i for i in mentioned_investigations(question) if not df.empty and i in set(df['investigation_id'])]
    if not named:
        named = [str(e.get('investigation_id')) for e in evidence or [] if e.get('investigation_id') in REGISTRY]
    if not named:
        return {'status': 'need_investigation', 'records': [],
                'message': 'Name an investigation with loaded tests: ' + ', '.join(sorted(set(df['investigation_id'])))}
    results = []
    for investigation_id in dict.fromkeys(named):
        part = df[df['investigation_id'].eq(investigation_id)]
        outcome = 'outcome_extinguished' if part['outcome_extinguished'].notna().any() else 'outcome_burned'
        analysis: dict[str, Any] = {'investigation_id': investigation_id, 'n_tests': int(len(part)),
                                    'outcome_analysed': outcome}
        if part[outcome].notna().any():
            o2 = part['x_o2'].where(part['x_o2'].notna(), part['burner_x_o2'])
            if o2.notna().any():
                analysis['by_oxygen_fraction'] = _rate_table(part, ((o2 / 0.05).round() * 0.05).round(2), outcome)
            if part['pressure_kpa'].notna().any():
                analysis['by_pressure_kpa'] = _rate_table(part, pd.cut(part['pressure_kpa'], [0, 75, 125, 175, 250, 400]), outcome)
            if part['x_co2'].fillna(0).gt(0).any() or part['x_he'].fillna(0).gt(0).any():
                agent = (part['x_co2'].fillna(0).gt(0).map({True: 'CO2', False: ''}) +
                         part['x_he'].fillna(0).gt(0).map({True: '+He', False: ''})).replace({'': 'none', '+He': 'He'})
                analysis['by_suppressant'] = _rate_table(part, agent, outcome)
            analysis['by_fuel'] = _rate_table(part, part['fuel_name'].fillna('unknown'), outcome)
        if part['k_mm2_s'].notna().any():
            analysis['burning_rate_k_by_fuel'] = {
                fuel: {'n': int(len(g)), 'mean': _round(float(g.mean())), 'min': _round(float(g.min())),
                       'max': _round(float(g.max()))} for fuel, g in part.groupby('fuel_name')['k_mm2_s'] if g.notna().any()}
        results.append(analysis)
    summaries = [_summary(i, df[df['investigation_id'].eq(i)]) for i in dict.fromkeys(named)]
    return {'status': 'ok', 'analyses': results,
            'note': "fraction_yes is the share of tests with that outcome (1 = extinguished or burned). Groups with "
                    "few tests are not reliable; this is descriptive, not a fitted model.",
            'records': [_record(s) for s in summaries]}


SERVICES = {
    'search_investigations': search_investigations,
    'query_experimental_data': query_experimental_data,
    'compare_experiments': compare_experiments,
    'run_scientific_analysis': run_scientific_analysis,
}
