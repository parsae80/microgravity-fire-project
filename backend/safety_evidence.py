"""Measured-evidence summaries for the Safety Systems page (prevention, detection, suppression).

Every number is computed from the cleaned NASA PSI tests; nothing is modelled or estimated. Each block
names its investigations, PSI IDs and the limits of what the data can support.
"""
from __future__ import annotations

import math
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
    gas = df[df['investigation_id'].eq('ACME-CFI-G') & df['oxygen_location'].eq('ambient')]
    max_solid = float(solids['x_o2'].max()) * 100 if solids['x_o2'].notna().any() else None
    return {
        'solid_tests_by_oxygen': points,
        'max_solid_o2_pct': _num(max_solid),
        'bre_days': int(len(bre)), 'bre_flames_ignited': int(bre['flames_ignited'].sum()) if len(bre) else 0,
        'bre_o2_pct_range': [min(bre_o2), max(bre_o2)] if bre_o2 else None,
        'gas_flame_o2_pct_range': [_num(gas['x_o2'].min() * 100), _num(gas['x_o2'].max() * 100)] if len(gas) else None,
        'saffire_tests': table,
        'reading': 'Measured ambient O₂ of every loaded solid-material test (BASS-II, Saffire) and of the ACME BRE '
                   'material-emulator test days, against the ISS (21%) and the expected Moon base / rover atmosphere (≥30%).',
        'limits': [f'No loaded solid-material test was run above {max_solid:.1f}% O₂, so these data cannot show how '
                   'cabin materials behave at the ≥30% O₂ expected on the Moon.' if max_solid else 'No solid-material O₂ data.',
                   'BASS-II tables record conditions and gases but not whether each sample kept burning.',
                   'No pressure is recorded for BASS-II or Saffire, so the lower Moon-base pressure cannot be compared.',
                   'ACME BRE points are test days (O₂ levels at which flames ignited that day), not individual tests, and '
                   'BRE burns gas to emulate a material; it shows conditions, not how a real cabin material behaves.',
                   'Only gas flames (ACME BRE, CFI-G, Flame Design) reach 40% ambient O₂.'],
        'sources': _source('BASS-II', 'Saffire-I', 'Saffire-II', 'Saffire-III', 'ACME-BRE', 'ACME-CFI-G'),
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
                   'and much of the smoke was re-measured after aging.',
        'limits': ['The PSI table lists test conditions only; particle-size measurements are in the raw data files, '
                   'which are not loaded, so particle sizes below come from the SAME fact sheet.',
                   'No detection times or false-alarm rates were measured; those would need detector tests.'],
        'sources': _source('SAME-R', 'SAME'),
    }


def safety_evidence() -> dict[str, Any]:
    df = tests()
    if df.empty:
        return {'status': 'no_data'}
    return {'status': 'ok', 'suppression': suppression(df), 'prevention': prevention(df), 'detection': detection(df)}
