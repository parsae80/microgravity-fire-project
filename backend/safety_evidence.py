"""Measured-evidence summaries for the Fire-safety insights page (prevention, detection, suppression).

Every number is computed from the cleaned NASA PSI tests; nothing is modelled or estimated. Each block
names its investigations, PSI IDs and the limits of what the data can support.
"""
from __future__ import annotations

import math
import re
from typing import Any

import pandas as pd

from backend.agent.data_services import tests
from backend.data.registry import REGISTRY

O2_BIN = 0.04  # FLEX oxygen groups of 4 percentage points
FEW_TESTS = 5  # groups smaller than this are flagged as unreliable


def _num(value: Any) -> float | None:
    return None if value is None or (isinstance(value, float) and math.isnan(value)) else round(float(value), 4)


def _source(*ids: str) -> list[dict[str, str | None]]:
    return [{'investigation_id': i, 'psi_id': REGISTRY[i].psi_id,
             'doi_url': f'https://doi.org/{REGISTRY[i].doi}' if REGISTRY[i].doi else None} for i in ids]


def suppression(df: pd.DataFrame) -> dict[str, Any]:
    flex = df[df['investigation_id'].eq('FLEX')].copy()
    flex['agent'] = 'No suppressant'
    flex.loc[flex['x_co2'].fillna(0).gt(0), 'agent'] = 'CO₂'
    flex.loc[flex['x_he'].fillna(0).gt(0), 'agent'] = 'Helium'
    known = flex.dropna(subset=['outcome_extinguished', 'x_o2'])
    known = known.assign(o2_bin=((known['x_o2'] / O2_BIN).round() * O2_BIN).round(2))
    points = []
    for (agent, o2), group in known.groupby(['agent', 'o2_bin']):
        points.append({'agent': agent, 'o2_pct': round(o2 * 100), 'n_known': int(len(group)),
                       'n_extinguished': int(group['outcome_extinguished'].sum()),
                       'share': round(float(group['outcome_extinguished'].mean()), 3),
                       'few_tests': len(group) < FEW_TESTS,
                       'suppressant_range': [_num(group['x_co2'].max() if agent == 'CO₂' else group['x_he'].max())] if agent != 'No suppressant' else None})
    cfig = df[df['investigation_id'].eq('ACME-CFI-G') & df['oxygen_location'].eq('ambient')].dropna(subset=['outcome_extinguished'])
    return {
        'flex_extinction_by_oxygen': points,
        'flex_counts': {'tests': int(len(flex)), 'known_outcome': int(len(known)),
                        'by_agent': flex['agent'].value_counts().to_dict()},
        'cfig_self_extinguished': {'tests': int(len(cfig)), 'n_yes': int(cfig['outcome_extinguished'].sum()),
                                   'o2_pct_range': [_num(cfig['x_o2'].min() * 100), _num(cfig['x_o2'].max() * 100)]},
        'reading': "Share of FLEX droplet flames that went out before the droplet burned away, by ambient O₂ and "
                   "suppressant. 'Completion' (burned out) counts as not extinguished; 'disruption' tests are excluded.",
        'limits': ['Single fuel droplets (methanol, heptane) in a 100-litre chamber, not cabin fires or extinguishers.',
                   f'Groups with fewer than {FEW_TESTS} tests are shown hollow and should not be read as trends.',
                   'Other conditions (pressure, droplet size, fuel) also vary between groups; this is descriptive.'],
        'sources': _source('FLEX', 'ACME-CFI-G'),
    }


def prevention(df: pd.DataFrame) -> dict[str, Any]:
    solid_ids = ['BASS-II', 'Saffire-I', 'Saffire-II', 'Saffire-III']
    solids = df[df['investigation_id'].isin(solid_ids)]
    points = []
    for _, r in solids.dropna(subset=['x_o2']).iterrows():
        outcome = ('Burned' if r['outcome_burned'] == 1 else 'Did not burn' if r['outcome_burned'] == 0
                   else 'Outcome not in table')
        points.append({'investigation_id': r['investigation_id'], 'test_id': r['test_id'], 'material': r['fuel_name'],
                       'o2_pct': round(float(r['x_o2']) * 100, 2), 'outcome': outcome})
    # ACME BRE emulates burning materials with a gas-fed burner; its table lists, per test day, the ambient O2
    # levels at which flames ignited. Each listed level becomes one point (a test day, not a single test).
    bre = df[df['investigation_id'].eq('ACME-BRE') & df['record_type'].eq('test_day')]
    for _, r in bre.iterrows():
        for value in str(r.get('ambient_o2_pct_values') or '').split(';'):
            if value.strip():
                points.append({'investigation_id': 'ACME-BRE', 'test_id': r['test_id'], 'material': f"{r['fuel_name']} (gas burner)",
                               'o2_pct': float(value), 'outcome': 'Flames ignited (BRE test day)'})
    bre_o2 = [p['o2_pct'] for p in points if p['investigation_id'] == 'ACME-BRE']
    saffire = solids[solids['investigation_id'].str.startswith('Saffire')]
    table = [{'test_id': r['test_id'], 'material': r['fuel_name'], 'thickness_mm': _num(r['thickness_mm']),
              'flow_cm_s': _num(r['flow_cm_s']), 'flow_direction': r['flow_direction'] if isinstance(r['flow_direction'], str) else None,
              'o2_pct': _num(r['x_o2'] * 100) if pd.notna(r['x_o2']) else None,
              'burned': None if pd.isna(r['outcome_burned']) else bool(r['outcome_burned']),
              'spread_rate_mm_s': _num(r['spread_rate_mm_s'])} for _, r in saffire.iterrows()]
    # BASS-II Summary Report tables (merged into the BASS-II data): spread rate at each airflow step for the
    # opposed-flow PMMA tests, and the outcome of each concurrent-flow SIBAL fabric test.
    b2 = df[df['investigation_id'].eq('BASS-II')]
    spread_points = []
    for _, r in b2.dropna(subset=['spread_rate_mm_s_values']).iterrows():
        flows = [float(v) for v in str(r['flow_cm_s_values']).split(';') if v.strip()]
        spreads = [float(v) for v in str(r['spread_rate_mm_s_values']).split(';') if v.strip()]
        for flow, spread in zip(flows, spreads):
            spread_points.append({'test_id': r['test_id'], 'thickness_mm': _num(r['thickness_mm']), 'width_mm': _num(r['width_mm']),
                                  'flow_cm_s': flow, 'spread_rate_mm_s': spread, 'o2_pct': _num(r['x_o2'] * 100)})
    fabric = []
    for _, r in b2[b2['flow_direction'].eq('concurrent')].iterrows():
        flows = [float(v) for v in str(r.get('flow_cm_s_values') or '').split(';') if v.strip()]
        result = r.get('result_as_reported') if isinstance(r.get('result_as_reported'), str) else ''
        label = ('No ignition' if r['outcome_burned'] == 0 else 'Quenched' if result.lower() == 'quenched'
                 else 'Blow-off' if result.lower() == 'blow-off' else 'No blow-off' if result.lower() == 'no blowoff'
                 else 'Burned (ending not summarised)')
        fabric.append({'test_id': r['test_id'], 'o2_pct': _num(r['x_o2'] * 100), 'flow_start_cm_s': flows[0] if flows else None,
                       'flow_end_cm_s': flows[-1] if flows else None, 'outcome': label, 'result_as_reported': result or None})
    gas = df[df['investigation_id'].eq('ACME-CFI-G') & df['oxygen_location'].eq('ambient')]
    max_solid = float(solids['x_o2'].max()) * 100 if solids['x_o2'].notna().any() else None
    return {
        'solid_tests_by_oxygen': points,
        'max_solid_o2_pct': _num(max_solid),
        'bre_days': int(len(bre)), 'bre_flames_ignited': int(bre['flames_ignited'].sum()) if len(bre) else 0,
        'bre_o2_pct_range': [min(bre_o2), max(bre_o2)] if bre_o2 else None,
        'gas_flame_o2_pct_range': [_num(gas['x_o2'].min() * 100), _num(gas['x_o2'].max() * 100)] if len(gas) else None,
        'saffire_tests': table,
        'bass2_spread_vs_flow': spread_points,
        'bass2_fabric_outcomes': fabric,
        'bass2_report': 'NASA/TM-20210011385 (BASS-II Summary Report), Tables 5.1 and 7.1',
        'reading': 'Measured ambient O₂ of every loaded solid-material test (BASS-II, Saffire) and of the ACME BRE '
                   'material-emulator test days, against the ISS (21%) and the expected Moon base / rover atmosphere (≥30%).',
        'limits': [f'No loaded solid-material test was run above {max_solid:.1f}% O₂, so these data cannot show how '
                   'cabin materials behave at the ≥30% O₂ expected on the Moon.' if max_solid else 'No solid-material O₂ data.',
                   'Spread rates and outcomes exist only for the 47 BASS-II tests in the Summary Report tables (PMMA sheets '
                   'and SIBAL fabric); the other BASS-II samples (rods, sphere) have conditions only.',
                   'All BASS-II tests ran at 1 atm (Summary Report) and Saffire records no pressure, so the lower Moon-base '
                   'pressure (≤10.2 psi) is not covered.',
                   'ACME BRE points are test days (O₂ levels at which flames ignited that day), not individual tests, and '
                   'BRE burns gas to emulate a material; it shows conditions, not how a real cabin material behaves.',
                   'Only gas flames (ACME BRE, CFI-G, Flame Design) reach 40% ambient O₂.'],
        'sources': _source('BASS-II', 'Saffire-I', 'Saffire-II', 'Saffire-III', 'ACME-BRE', 'ACME-CFI-G'),
    }


# Smoke particle sizes measured in low gravity (µm), from the NASA reports listed on the PSI pages.
# SAME-R: Table 1 of NTRS 20140006579 (baseline runs, unaged and aged 720 s);
# SAME: Table 1 of NTRS 20120012884 (baseline runs). Silicone did not converge in SAME.
SAMER_REPORT = {'label': 'SAME-R report, Table 1 (NTRS 20140006579)',
                'url': 'https://ntrs.nasa.gov/api/citations/20140006579/downloads/20140006579.pdf'}
SAME_REPORT = {'label': 'SAME report, Table 1 (NTRS 20120012884)',
               'url': 'https://ntrs.nasa.gov/api/citations/20120012884/downloads/20120012884.pdf'}
PARTICLE_SIZES = [
    # material, state, geometric mean Dg, count mean (M1/M0), diameter of average mass (M3/M0), sigma_g, study
    ('Kapton', 'Unaged', 0.042, 0.056, 0.101, 2.154, 'SAME-R'), ('Kapton', 'Aged 720 s', 0.089, 0.109, 0.161, 1.872, 'SAME-R'),
    ('Lampwick', 'Unaged', 0.090, 0.128, 0.258, 2.312, 'SAME-R'), ('Lampwick', 'Aged 720 s', 0.229, 0.276, 0.398, 1.834, 'SAME-R'),
    ('Silicone', 'Unaged', 0.128, 0.196, 0.465, 2.530, 'SAME-R'), ('Silicone', 'Aged 720 s', 0.269, 0.355, 0.619, 2.108, 'SAME-R'),
    ('Teflon', 'Unaged', 0.081, 0.101, 0.170, 2.198, 'SAME-R'), ('Teflon', 'Aged 720 s', 0.070, 0.105, 0.232, 2.442, 'SAME-R'),
    ('Pyrell', 'Unaged', 0.149, 0.204, 0.384, 2.211, 'SAME-R'), ('Pyrell', 'Aged 720 s', 0.293, 0.359, 0.539, 1.892, 'SAME-R'),
    ('Kapton', 'Baseline', 0.080, 0.105, 0.172, None, 'SAME'), ('Lampwick', 'Baseline', 0.186, 0.227, 0.420, None, 'SAME'),
    ('Silicone', 'Baseline', 0.189, None, None, None, 'SAME'), ('Teflon', 'Baseline', 0.159, 0.205, 0.219, None, 'SAME'),
]


def particle_sizes() -> dict[str, Any]:
    rows = [{'material': m, 'state': st, 'geometric_mean_um': dg, 'count_mean_um': cm, 'avg_mass_diameter_um': am,
             'sigma_g': sg, 'study': study} for m, st, dg, cm, am, sg, study in PARTICLE_SIZES]
    return {'rows': rows, 'sources': [SAMER_REPORT, SAME_REPORT],
            'reading': 'Smoke particle sizes measured in low gravity for each material, before and after 720 s of aging '
                       '(SAME-R), with the earlier SAME baseline results.'}


def detection(df: pd.DataFrame) -> dict[str, Any]:
    same = df[df['investigation_id'].eq('SAME-R')].copy()
    same['condition'] = same['heating_level'].fillna(same['flow_condition'].map({'none': 'no airflow', 'low': 'low airflow'}))
    order = ['baseline', 'low', 'mid', 'high', 'low airflow', 'no airflow']
    matrix = pd.crosstab(same['fuel_name'], same['condition']).reindex(columns=[c for c in order if c in set(same['condition'])], fill_value=0)
    return {
        'samer_test_matrix': {'materials': matrix.index.tolist(), 'conditions': matrix.columns.tolist(),
                              'counts': matrix.to_numpy().tolist()},
        'samer_counts': {'tests': int(len(same)), 'aging_measurements': int(same['aging_measurement'].astype('boolean').fillna(False).sum()),
                         'flow_cm_s_range': [_num(same['flow_cm_s'].min()), _num(same['flow_cm_s'].max())]},
        'reading': 'Which smoke conditions SAME-R measured: each material was heated at several levels and airflows, '
                   'and much of the smoke was re-measured after aging. The PSI page reports 66 flight test points '
                   '(July 16 – September 9, 2010); the table also lists the aging re-measurements.',
        'particle_sizes': particle_sizes(),
        'limits': ['Particle sizes are per-material averages from the SAME and SAME-R reports, not per test; per-test '
                   'sizes appear only as plotted points in the reports.',
                   'No detection times or false-alarm rates were measured; those would need detector tests.'],
        'sources': _source('SAME-R', 'SAME'),
    }


PSI_TO_KPA = 6.894757
COVERAGE_GROUPS = {
    'BASS-II': 'Solid materials', 'FLEX': 'Fuel droplets', 'CFI': 'Fuel droplets',
    'ACME-CFI-G': 'Gas flames', 'ACME-Flame-Design': 'Gas flames',
}
# Habitat atmospheres: the Moon-base / rover numbers are from the Space Apps challenge; the "considered" options
# are the NASA exploration atmospheres listed in the ACME BRE PSI objective (PSI-20).
ATMOSPHERE_MARKERS = [
    {'label': 'ISS / Earth', 'o2_pct': 21.0, 'psi': 14.7, 'source': 'Space Apps challenge'},
    {'label': 'Moon base / rover (expected)', 'o2_pct': 30.0, 'psi': 10.2, 'source': 'Space Apps challenge'},
    {'label': 'NASA option 26.5% / 10.2 psia', 'o2_pct': 26.5, 'psi': 10.2, 'source': 'ACME BRE PSI page (PSI-20)'},
    {'label': 'NASA option 34% / 8.2 psia', 'o2_pct': 34.0, 'psi': 8.2, 'source': 'ACME BRE PSI page (PSI-20)'},
]


def coverage(df: pd.DataFrame) -> dict[str, Any]:
    """Every ambient-oxygen test with both O2 and pressure, as (O2 %, psi) points per evidence group."""
    t = df[df['record_type'].eq('test') & df['oxygen_location'].eq('ambient') & df['x_o2'].notna()
           & df['pressure_kpa'].notna() & df['investigation_id'].isin(list(COVERAGE_GROUPS))].copy()
    t['o2_pct'] = (t['x_o2'] * 100).round(1)
    t['psi'] = (t['pressure_kpa'] / PSI_TO_KPA).round(1)
    t['group'] = t['investigation_id'].map(COVERAGE_GROUPS)
    points = [{'group': g, 'investigation_id': i, 'o2_pct': float(o), 'psi': float(p), 'n_tests': int(n)}
              for (g, i, o, p), n in t.groupby(['group', 'investigation_id', 'o2_pct', 'psi']).size().items()]
    near = t[(t['o2_pct'] >= 25) & (t['psi'] <= 11.5)]
    near_moon = [{'investigation_id': i, 'group': COVERAGE_GROUPS[i], 'n_tests': int(len(g)),
                  'o2_pct_range': [float(g['o2_pct'].min()), float(g['o2_pct'].max())],
                  'psi_range': [float(g['psi'].min()), float(g['psi'].max())]} for i, g in near.groupby('investigation_id')]
    return {
        'points': points, 'n_tests': int(len(t)), 'by_group': t['group'].value_counts().to_dict(),
        'markers': ATMOSPHERE_MARKERS, 'near_moon': near_moon,
        'near_moon_definition': 'ambient O₂ ≥ 25% and pressure ≤ 11.5 psi',
        'reading': 'Each dot is a set of tests at that ambient O₂ and pressure. Saffire records no pressure and burner-fed '
                   'O₂ tests are excluded, so they are not shown.',
        'sources': _source('BASS-II', 'FLEX', 'CFI', 'ACME-CFI-G', 'ACME-Flame-Design', 'ACME-BRE'),
    }


def _length_cm(text, sample_cm):
    """Burn length as reported in the Saffire tables -> cm ('Complete' = whole sample, '~ 0' = 0); None if unclear."""
    if not isinstance(text, str) or not text.strip(): return None
    t = text.strip().lower()
    if '&' in t or 'n/a' in t: return None  # mixed samples (e.g. PMMA & Nomex) are not one number
    if t.startswith('complete'): return sample_cm
    m = re.search(r'(\d+(?:\.\d+)?)\s*cm', t) or re.fullmatch(r'~?\s*(0)', t)
    return float(m.group(1)) if m else None


def gravity_pairs(df: pd.DataFrame) -> dict[str, Any]:
    """Saffire-II samples whose PSI table gives both a microgravity and a normal-gravity (1 g) burn length."""
    rows = []
    for _, r in df[df['investigation_id'].eq('Saffire-II')].iterrows():
        sample_cm = float(r['length_mm']) / 10 if pd.notna(r.get('length_mm')) else None
        ug_text, g_text = r.get('microgravity_burn_length_as_reported'), r.get('normal_gravity_burn_length_as_reported')
        ug, one_g = _length_cm(ug_text, sample_cm), _length_cm(g_text, sample_cm)
        rows.append({'test_id': r['test_id'], 'material': r['fuel_name'], 'thickness_mm': _num(r['thickness_mm']),
                     'flow_cm_s': _num(r['flow_cm_s']), 'flow_direction': r['flow_direction'] if isinstance(r['flow_direction'], str) else None,
                     'o2_pct': _num(r['x_o2'] * 100) if pd.notna(r['x_o2']) else None, 'sample_length_cm': sample_cm,
                     'ug_burn_as_reported': ug_text if isinstance(ug_text, str) else None,
                     'one_g_burn_as_reported': g_text if isinstance(g_text, str) else None,
                     'one_g_spread_as_reported': r.get('normal_gravity_spread_rate_as_reported') if isinstance(r.get('normal_gravity_spread_rate_as_reported'), str) else None,
                     'ug_burned_pct': _num(100 * ug / sample_cm) if ug is not None and sample_cm else None,
                     'one_g_burned_pct': _num(100 * one_g / sample_cm) if one_g is not None and sample_cm else None})
    paired = [r for r in rows if r['ug_burned_pct'] is not None and r['one_g_burned_pct'] is not None]
    return {
        'pairs': rows,
        'n_paired': len(paired),
        'n_one_g_at_least_ug': sum(r['one_g_burned_pct'] >= r['ug_burned_pct'] for r in paired),
        'n_ug_longer': sum(r['ug_burned_pct'] > r['one_g_burned_pct'] for r in paired),
        'reading': 'Saffire-II burned each sample in microgravity on the Cygnus vehicle; its PSI table also lists the burn length '
                   'and spread of the same sample type in normal gravity (1 g). Burn length is shown as a share of the 29 cm sample.',
        'limits': ['Only one pair per sample, at ~22% O₂ and 20 cm/s airflow in microgravity; how the 1 g tests were oriented '
                   'and ventilated is not in the table.',
                   'Microgravity and 1 g results may bound partial gravity only if gravity’s effect is steady between them; '
                   'PSI has no Moon (0.17 g) or Mars (0.38 g) combustion data to check this. LUCI and FM2 are expected to add some.',
                   'ACME E-FIELD mimicked partial gravity in gas flames by using an electric field to push on the ions in the flame; '
                   'it did not burn solid materials.',
                   'The PMMA microgravity value (~10 cm) is the length with significant visible damage; the flame stayed anchored at '
                   'the base of the sample. Sample 2-7 (PMMA joined to Nomex) is left out of the chart because the table gives no single burn length.'],
        'sources': _source('Saffire-II', 'ACME-E-FIELD'),
    }


def safety_evidence() -> dict[str, Any]:
    df = tests()
    if df.empty:
        return {'status': 'no_data'}
    return {'status': 'ok', 'suppression': suppression(df), 'prevention': {**prevention(df), 'gravity_bounds': gravity_pairs(df)}, 'detection': detection(df),
            'coverage': coverage(df)}
