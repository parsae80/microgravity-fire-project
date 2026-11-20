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
    # Per agent and O2 group: median burning-rate constant K and the share of the droplet's volume left when the
    # flame went out, (d_ext/d0)^3 (more fuel left = the flame was put out earlier).
    flex = flex.assign(o2_bin=((flex['x_o2'] / O2_BIN).round() * O2_BIN).round(2),
                       fuel_left=(flex['d_ext_mm'] / flex['d0_mm']) ** 3)
    trends = []
    for (agent, o2), g in flex.dropna(subset=['x_o2']).groupby(['agent', 'o2_bin']):
        k, left = g['k_mm2_s'].dropna(), g.loc[g['test_end'].eq('Extinction'), 'fuel_left'].dropna()
        trends.append({'agent': agent, 'o2_pct': round(o2 * 100),
                       'k_median': _num(k.median()) if len(k) else None, 'n_k': int(len(k)),
                       'fuel_left_median': _num(left.clip(upper=1).median()) if len(left) else None, 'n_left': int(len(left))})
    flex_map = [{'test_id': r.test_id, 'agent': r.agent, 'fuel': str(r.fuel_name), 'o2_pct': round(float(r.x_o2) * 100, 1),
                 'diluent_pct': round(float((r.x_co2 if r.agent == 'CO₂' else r.x_he if r.agent == 'Helium' else 0) or 0) * 100, 1),
                 'end': str(r.test_end), 'pressure_kpa': _num(r.pressure_kpa)}
                for r in flex.dropna(subset=['x_o2']).itertuples() if isinstance(r.test_end, str)]
    cfig = df[df['investigation_id'].eq('ACME-CFI-G') & df['oxygen_location'].eq('ambient')].dropna(subset=['outcome_extinguished'])
    return {
        'flex_trends': trends,
        'flex_map': flex_map,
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
                   'material-emulator test days, against the ISS (21%) and the Moon base / rover band (30–34% O₂; the challenge expects 30% or more).',
        'limits': [f'No loaded solid-material test was run above {max_solid:.1f}% O₂, so these data cannot show how '
                   'cabin materials behave in the 30–34% O₂ band expected on the Moon.' if max_solid else 'No solid-material O₂ data.',
                   'Spread rates and outcomes exist only for the 47 BASS-II tests in the Summary Report tables (PMMA sheets '
                   'and SIBAL fabric); the other BASS-II samples (rods, sphere) have conditions only.',
                   'All BASS-II tests ran at 1 atm (Summary Report) and Saffire records no pressure, so the lower Moon-base '
                   'pressure (8.2–10.2 psi) is not covered.',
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


# SPICE final report (PSI-107), Table 1: laminar smoke points of non-buoyant jet flames in co-flowing air on the ISS.
# fuel, burner diameter range (mm), co-flow range (cm/s), smoke-point flame length range (mm), fuel flow range (mg/s), n.
SPICE_SMOKE_POINTS = [
    ('Ethylene', (0.76, 1.6), (18, 58), (37, 105), (1.62, 3.89), 6),
    ('Propane', (0.76, 1.6), (16, 45), (46, 105), (1.80, 3.84), 6),
    ('Propylene', (0.41, 1.6), (5.4, 57), (13, 59), (0.39, 1.73), 20),
    ('Propylene 75% (N₂)', (0.76, 1.6), (13, 65), (15, 44), (0.64, 1.98), 13),
    ('Propylene 50% (N₂)', (0.76, 1.6), (11, 49), (22, 50), (1.45, 3.29), 7),
]
SPICE_REPORT = {'label': 'SPICE final report, Table 1 (PSI-107)', 'url': 'https://doi.org/10.60555/9kbh-e962'}


def spice_smoke_points() -> dict[str, Any]:
    rows = [{'fuel': f, 'burner_mm': list(d), 'coflow_cm_s': list(u), 'smoke_point_mm': list(l), 'fuel_flow_mg_s': list(m), 'n': n}
            for f, d, u, l, m, n in SPICE_SMOKE_POINTS]
    return {'rows': rows, 'total': sum(r['n'] for r in rows), 'source': SPICE_REPORT,
            'reading': 'The smoke point is the flame length at which a flame starts to release soot (smoke). Shorter '
                       'smoke points mean a fuel smokes sooner. Each bar spans the smoke points SPICE measured for that '
                       'fuel across burner sizes and co-flow speeds.',
            'implication': 'How soon a flame smokes depends on the fuel and the airflow: faster co-flow lengthened smoke '
                           'points, so in still air a fire can start releasing detectable smoke while it is still small. '
                           'Smoke point is also one of the properties ACME BRE used to make a gas flame behave like a real material.',
            'limits': ['Gas-jet flames of four fuels, not burning cabin materials.',
                       'Ranges summarise several burner diameters and co-flow speeds; individual points are only plotted in the report.']}


def spice_test_points(df: pd.DataFrame) -> list[dict[str, Any]]:
    """Every SPICE test in the PSI-107 table: co-flow speed, fuel flow, nozzle diameter and fuel (with dilution)."""
    s = df[df['investigation_id'].eq('SPICE')].dropna(subset=['flow_cm_s', 'fuel_flow_mg_s'])
    s = s[s['fuel_flow_mg_s'].gt(0)]
    out = []
    for r in s.itertuples():
        frac = float(r.fuel_fraction) if pd.notna(r.fuel_fraction) else 1.0
        fuel = str(r.fuel_name).capitalize() + ('' if frac >= 0.999 else f' {round(frac * 100)}% (N₂)')
        out.append({'test_id': r.test_id, 'fuel': fuel, 'coflow_cm_s': _num(r.flow_cm_s), 'fuel_flow_mg_s': _num(r.fuel_flow_mg_s),
                    'nozzle_mm': round(float(r.nozzle_diameter_mm), 2) if pd.notna(r.nozzle_diameter_mm) else None})
    return out


def smoke_size_factors() -> dict[str, Any]:
    """How much each factor changes the smoke's diameter of average mass, from the SAME-R report.
    Material spread is computed from Table 1 (unaged); the others are stated in the report text for Figures 7-9."""
    unaged = {m: am for m, st, _, _, am, _, study in PARTICLE_SIZES if study == 'SAME-R' and st == 'Unaged'}
    lo_m, hi_m = min(unaged, key=unaged.get), max(unaged, key=unaged.get)
    return {
        'factors': [
            {'factor': 'Material', 'low': 1.0, 'high': round(unaged[hi_m] / unaged[lo_m], 2), 'basis': 'Table 1 (computed)',
             'note': f'{hi_m} smoke {unaged[hi_m]} µm vs {lo_m} {unaged[lo_m]} µm (unaged, 8 cm/s)'},
            {'factor': 'Low airflow (8 → 0 cm/s)', 'low': 1.0, 'high': 2.5, 'basis': 'Figure 7 (report text)',
             'note': 'Lower airflow keeps smoke concentrated longer; up to a factor of 2.5, largest for Kapton'},
            {'factor': 'Aging (30 → 2000 s)', 'low': 1.55, 'high': 2.0, 'basis': 'Figure 8 (report text)',
             'note': 'Smoke held in a poorly ventilated space grows 55–100% as particles coagulate'},
            {'factor': 'Gravity (0 g vs 1 g, ≥ 8 cm/s)', 'low': 1.0, 'high': 1.0, 'basis': 'Figure 9 (report text)',
             'note': 'Low- and normal-gravity sizes correlate with a slope of 1 at 8 cm/s or more'},
        ],
        'reading': 'How much each condition changed the size of the smoke particles (diameter of average mass, the size '
                   'that matters for light-scattering detectors), as a multiple of the smaller value.',
        'implication': 'At cabin ventilation speeds, smoke made in ground tests is a good stand-in for microgravity smoke, '
                       'but smoke trapped in a still or enclosed space, such as an avionics enclosure, can be up to 2.5× larger. '
                       'Small Teflon and Kapton smoke gives a weak signal, while dust is large, so a detector that measures '
                       'more than one size moment can tell smoke from dust.',
        'source': SAMER_REPORT,
    }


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
        'size_factors': smoke_size_factors(),
        'smoke_points': spice_smoke_points(),
        'spice_points': spice_test_points(df),
        'samer_points': [{'test_id': r.test_id, 'material': str(r.fuel_name), 'flow_cm_s': _num(r.flow_cm_s),
                          'aging_s': _num(r.net_aging_s), 'aged': bool(r.aging_measurement) if pd.notna(r.aging_measurement) else False,
                          'heating': r.heating_level if isinstance(r.heating_level, str) else None}
                         for r in same.itertuples() if pd.notna(r.net_aging_s) and pd.notna(r.flow_cm_s)],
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


def _all(n, verb, none=False):
    if n == 1: return f'{verb} in the only test'
    if n == 2: return f"{verb} in {'either' if none else 'both'} test{'' if none else 's'}"
    return f"{verb} in {'any of the' if none else 'all'} {n} tests"


def _pct(v):
    return None if v is None or pd.isna(v) else round(float(v) * 100, 1)


def flammability_limits(df: pd.DataFrame, prev: dict) -> dict[str, Any]:
    """Observed flammability bounds computed from the loaded tests: the edges of what burned or went out.
    These are limits *observed within the tested conditions*, not certified material limits."""
    rows = []
    def add(experiment, subject, condition, observed, kind, n, inv, source=None):
        rows.append({'experiment': experiment, 'subject': subject, 'condition': condition, 'observed': observed,
                     'kind': kind, 'n_tests': int(n), 'investigation_id': inv, 'source': source})
    # Solids: BASS-II and Saffire burn / no-burn edges by O2.
    pts = pd.DataFrame(prev['solid_tests_by_oxygen'])
    for (inv, mat), g in pts[pts['outcome'].isin(['Burned', 'Did not burn'])].groupby(['investigation_id', 'material']):
        burned, unburned = g[g['outcome'].eq('Burned')], g[g['outcome'].eq('Did not burn')]
        if len(unburned) == 0:
            add(inv, mat, f"{burned['o2_pct'].min():.1f}–{burned['o2_pct'].max():.1f}% O₂",
                f"{_all(len(burned), 'Burned')}; lowest O₂ that burned {burned['o2_pct'].min():.1f}%", 'No lower limit reached', len(g), inv)
        elif len(burned) == 0:
            add(inv, mat, f"{unburned['o2_pct'].min():.1f}–{unburned['o2_pct'].max():.1f}% O₂",
                f"{_all(len(unburned), 'Did not burn', none=True)}", 'Not flammable at these conditions', len(g), inv)
        else:
            add(inv, mat, f"{g['o2_pct'].min():.1f}–{g['o2_pct'].max():.1f}% O₂",
                f"Burned down to {burned['o2_pct'].min():.1f}% O₂; failed to ignite up to {unburned['o2_pct'].max():.1f}% O₂",
                'Near the limit (airflow decides)', len(g), inv)
    # Solids: BASS-II SIBAL fabric airflow limits (Summary Report table 7.1).
    fab = pd.DataFrame(prev['bass2_fabric_outcomes'])
    q = fab[fab['outcome'].eq('Quenched')]
    if len(q):
        add('BASS-II', 'sibal', f"{q['o2_pct'].min():.1f}–{q['o2_pct'].max():.1f}% O₂, concurrent flow",
            f"Flame went out when airflow was slowed to {q['flow_end_cm_s'].min():g}–{q['flow_end_cm_s'].max():g} cm/s",
            'Low-airflow (quenching) limit', len(q), 'BASS-II', prev.get('bass2_report'))
    b = fab[fab['outcome'].eq('Blow-off')]
    if len(b):
        add('BASS-II', 'sibal', f"{b['o2_pct'].min():.1f}% O₂, concurrent flow",
            f"Flame blew off at {b['flow_end_cm_s'].max():g} cm/s", 'High-airflow (blow-off) limit', len(b), 'BASS-II', prev.get('bass2_report'))
    # Material emulator: lowest ambient O2 at which ACME BRE flames ignited.
    bre = pts[pts['investigation_id'].eq('ACME-BRE')]
    for mat, g in bre.groupby('material'):
        add('ACME-BRE', mat, f"{g['o2_pct'].min():.0f}–{g['o2_pct'].max():.0f}% O₂, still air",
            f"Flames ignited down to {g['o2_pct'].min():.0f}% O₂", 'Lowest O₂ that ignited (test-day records)', len(g), 'ACME-BRE')
    # Droplets (FLEX): O2 at which flames kept burning vs went out, per fuel and suppressant.
    t = df[df['record_type'].eq('test')]
    f = t[t['investigation_id'].eq('FLEX')].dropna(subset=['outcome_extinguished', 'x_o2']).copy()
    f['agent'] = 'no suppressant'
    f.loc[f['x_co2'].fillna(0).gt(0), 'agent'] = 'CO₂ added'
    f.loc[f['x_he'].fillna(0).gt(0), 'agent'] = 'helium added'
    for (fuel, agent), g in f.groupby(['fuel_name', 'agent']):
        kept, out = g[g['outcome_extinguished'].eq(0)], g[g['outcome_extinguished'].eq(1)]
        if len(kept) == 0:
            obs, kind = f"Went out in all {len(g)} tests up to {_pct(out['x_o2'].max())}% O₂", 'Suppressed across the tested range'
        else:
            obs = (f"Kept burning from {_pct(kept['x_o2'].min())}% O₂; went out in {len(out)} of {len(g)} tests "
                   f"(up to {_pct(out['x_o2'].max())}% O₂)")
            kind = 'Lowest O₂ where a flame kept burning'
        add('FLEX', f"{fuel} droplet", f"{agent}, {_pct(g['x_o2'].min())}–{_pct(g['x_o2'].max())}% O₂", obs, kind, len(g), 'FLEX')
    # Gas flames (ACME CFI-G, ambient O2): lowest O2 at which a flame kept burning until fuel shut-off.
    c = t[t['investigation_id'].eq('ACME-CFI-G') & t['oxygen_location'].eq('ambient')].dropna(subset=['outcome_extinguished', 'x_o2'])
    for fuel, g in c.groupby('fuel_name'):
        kept = g[g['outcome_extinguished'].eq(0)]
        if len(kept):
            add('ACME-CFI-G', f"{fuel} gas flame", f"{_pct(g['x_o2'].min())}–{_pct(g['x_o2'].max())}% O₂",
                f"Self-extinguished in every test below {_pct(kept['x_o2'].min())}% O₂; kept burning in {len(kept)} tests above it",
                'Lowest O₂ where a flame kept burning', len(g), 'ACME-CFI-G')
    gas = [float(c[c['fuel_name'].eq(fu) & c['outcome_extinguished'].eq(0)]['x_o2'].min()) * 100 for fu in c['fuel_name'].dropna().unique()
           if c[c['fuel_name'].eq(fu) & c['outcome_extinguished'].eq(0)].shape[0]]
    headline = {'gas_kept_o2_pct': [round(min(gas)), round(max(gas))] if gas else None,
                'quench_flow_cm_s': [float(q['flow_end_cm_s'].min()), float(q['flow_end_cm_s'].max())] if len(q) else None}
    return {'rows': rows, 'headline': headline,
            'reading': 'The edges of burning seen in the loaded PSI tests: the lowest oxygen at which something kept '
                       'burning, where it failed to ignite, and the airflows at which flames went out.',
            'limits': ['Observed within the tested conditions only; a true limit may lie beyond the tested range.',
                       'Solid-material limits were measured at or below 22.2% O₂ and 1 atm; none at Moon-base oxygen.',
                       'ACME BRE rows are test-day records of O₂ levels where flames ignited, not individual tests.'],
            'sources': _source('BASS-II', 'Saffire-I', 'Saffire-II', 'ACME-BRE', 'FLEX', 'ACME-CFI-G')}


def efield_evidence(df: pd.DataFrame) -> dict[str, Any]:
    """ACME E-FIELD as a stand-in for partial gravity: an electric field drives an 'ion wind' through the flame.
    Flight campaign counts come from the PSI-22 table; velocities and effects from the E-FIELD requirements document."""
    days = df[df['investigation_id'].eq('ACME-E-FIELD')]
    ignited = pd.to_numeric(days.get('flames_ignited'), errors='coerce') if 'flames_ignited' in days else pd.Series(dtype=float)
    g_levels = [('Microgravity (ISS)', 0.0), ('Moon', 0.17), ('Mars', 0.38), ('Earth', 1.0)]
    # Buoyant velocity of a ~1 cm flame scales roughly with sqrt(g·L); ~1 m/s at 1 g (requirements document).
    buoyant = [{'label': label, 'gravity_g': g, 'velocity_m_s': round(math.sqrt(g), 2)} for label, g in g_levels]
    return {
        'test_days': int(len(days)), 'flames_ignited': int(ignited.sum()) if len(ignited) else 0,
        'fuels': sorted(days['fuel_name'].dropna().unique().tolist()) if len(days) else [],
        'buoyant_velocity': buoyant, 'ion_wind_m_s': 1.0,
        'effects': ['Reshaping of the reaction zone', 'Enhanced flammability limits', 'Controlled heat transfer',
                    'Reduced or enhanced soot formation', 'Forced extinguishment'],
        'reading': 'An electric field pushes on the ions inside a flame and drives an “ion wind” of about 1 m/s, the same '
                   'order as the buoyant flow around a 1 cm flame on Earth. By changing the voltage, E-FIELD can add a '
                   'flow comparable to what lunar or Martian gravity would produce.',
        'limits': ['Buoyant velocities for the Moon and Mars are scaled from 1 g (∝ √g); they are estimates, not measurements.',
                   'This is the bulk flow rising around a whole flame. Mission relevance uses a different, smaller scale: the '
                   'buoyant velocity at the edge of a spreading flame, [α·g·(T_f − T∞)/T∞]^(1/3) (≈10 cm/s at 1 g, ≈5 cm/s on the Moon).',
                   'The PSI-22 table lists test days and flames ignited, not measured flame results; the flight results '
                   'are in the 2022 Combustion and Flame paper listed on the PSI page.',
                   'E-FIELD burned gas flames (methane and ethylene), not solid cabin materials.'],
        'documents': [{'label': 'E-FIELD Flames requirements document (PSI-22)', 'url': 'https://doi.org/10.60555/se5a-8c73'},
                      {'label': 'Flight results: Combustion and Flame 2022', 'url': 'http://dx.doi.org/10.1016/j.combustflame.2022.112443'}],
        'sources': _source('ACME-E-FIELD'),
    }


def bre_evidence(df: pd.DataFrame) -> dict[str, Any]:
    """ACME BRE: a gas burner that emulates a solid material, burned in still air across O2 levels.
    Counts come from the PSI-20 table (per test day); findings and the property link from the PSI-20 investigation page."""
    days = df[df['investigation_id'].eq('ACME-BRE')].copy()
    if days.empty:
        return {}
    ignited = pd.to_numeric(days.get('flames_ignited'), errors='coerce').fillna(0)
    levels_per_day = days['ambient_o2_pct_values'].fillna('').astype(str).map(
        lambda s: sorted({float(v) for v in re.split(r'[;,]', s) if v.strip()}))
    counts: dict[float, int] = {}
    for levels in levels_per_day:
        for v in levels:
            counts[v] = counts.get(v, 0) + 1
    only_21 = levels_per_day.map(lambda lv: lv == [21.0])
    elevated = levels_per_day.map(lambda lv: any(v >= 26.5 for v in lv))
    burners = sorted({int(v) for v in pd.to_numeric(days['burner_diameter_mm'], errors='coerce').dropna()})
    fractions = sorted({round(float(v) * 100) for v in pd.to_numeric(days['fuel_fraction_in_bottle'], errors='coerce').dropna()})
    return {
        'test_days': int(len(days)), 'flames_ignited': int(ignited.sum()),
        'fuels': sorted(days['fuel_name'].dropna().unique().tolist()), 'burner_diameters_mm': burners, 'fuel_percent_in_bottle': fractions,
        'o2_levels': [{'o2_pct': k, 'test_days': counts[k]} for k in sorted(counts)],
        'days_only_21': int(only_21.sum()), 'flames_only_21': int(ignited[only_21].sum()),
        'days_elevated': int(elevated.sum()), 'flames_elevated': int(ignited[elevated].sum()),
        'properties': [
            {'property': 'Heat of combustion', 'role': 'Energy released per unit of fuel burned, set by the fuel gas and its dilution'},
            {'property': 'Heat of gasification', 'role': 'Energy needed to turn the solid into fuel vapour, emulated by the fuel flow per unit heat flux into the burner'},
            {'property': 'Smoke point', 'role': 'How sooty and radiant the flame is, set by the choice of methane or ethylene'},
            {'property': 'Surface heat flux and re-radiation', 'role': 'Measured at the porous burner, which stands in for the material surface'},
        ],
        'reading': 'BRE feeds gas through a porous burner so that the flame behaves like a burning solid with chosen material '
                   'properties. In still air on the ISS, flames reached quasi-steady burning corresponding to materials such as '
                   'PMMA and nylon at elevated oxygen, while flames at 21% O₂ self-extinguished within a short time.',
        'implication': 'Turning off ventilation, a standard step in fighting a spacecraft fire, may not put out a fire in the '
                       'oxygen-enriched atmospheres planned for the Moon. BRE suggests NASA Test 2 (cone calorimeter), which '
                       'measures these same material properties, could be used to build microgravity flammability maps for real materials.',
        'limits': ['The PSI-20 table gives test days, the O₂ levels used that day and the number of flames ignited, not '
                   'per-test burn or extinction results.',
                   'Chamber pressure was varied but is not identified per test.',
                   'The findings above are stated on the PSI-20 investigation page as preliminary.'],
        'documents': [{'label': 'ACME BRE investigation (PSI-20)', 'url': 'https://doi.org/10.60555/vb93-3y72'},
                      {'label': 'Flammability maps for microgravity burning, Combustion and Flame 2023', 'url': 'http://dx.doi.org/10.1016/j.combustflame.2023.112809'},
                      {'label': 'Steady burning in a quiescent ambient, Proc. Combustion Institute 2023', 'url': 'http://dx.doi.org/10.1016/j.proci.2022.08.107'}],
        'sources': _source('ACME-BRE'),
    }


def safety_evidence() -> dict[str, Any]:
    df = tests()
    if df.empty:
        return {'status': 'no_data'}
    return {'status': 'ok', 'suppression': suppression(df), 'prevention': (lambda p: {**p, 'gravity_bounds': gravity_pairs(df), 'flammability_limits': flammability_limits(df, p), 'efield': efield_evidence(df), 'bre': bre_evidence(df)})(prevention(df)), 'detection': detection(df),
            'coverage': coverage(df)}
