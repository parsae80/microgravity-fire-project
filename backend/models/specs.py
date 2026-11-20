"""Prediction target catalogue, independent of whether model artifacts exist."""
from __future__ import annotations
from dataclasses import dataclass

@dataclass(frozen=True)
class ModelSpec:
    id: str
    label: str
    family: str
    kind: str
    target: str
    units: str | None = None

SPECS = [
    ModelSpec('droplet_extinguished','Droplet extinction outcome','droplet','classification','outcome_extinguished',None),
    ModelSpec('droplet_k','Droplet d²-law K','droplet','regression','k_mm2_s','mm²/s'),
    ModelSpec('flow_burned','Solid burned or not (BASS-II)','flow_duct','classification','outcome_burned',None),
    ModelSpec('flow_spread','Flame spread rate, PMMA sheets (BASS-II)','flow_duct','regression','spread_rate_mm_s','mm/s'),
    # Every CFI-G flame burned, so 'burned' carries no information; whether the flame self-extinguished before the
    # fuel flow was stopped does (PSI-159 'Self-ext or flow term' column).
    ModelSpec('gaseous_extinguished','Gas-flame self-extinction (ACME CFI-G)','gaseous','classification','outcome_extinguished',None),
    # FLEX: droplet diameter when the flame went out (smaller = flame survived longer).
    ModelSpec('droplet_d_ext','Droplet extinction diameter (FLEX)','droplet','regression','d_ext_mm','mm'),
    # FLEX: how long the droplet flame lasted.
    ModelSpec('droplet_burn_time','Droplet burn time (FLEX)','droplet','regression','burn_time_s','s'),
    # FLEX: the droplet broke apart (disruption / microexplosion) instead of burning out or going out.
    ModelSpec('droplet_disrupted','Droplet breakup (FLEX)','droplet','classification','outcome_disrupted',None),
    # CFI-G inverse ('inside-out') flames: an O2/N2 stream from the burner into a chamber of fuel gas and N2,
    # i.e. a flame fed by an oxygen leak, up to 85% O2.
    ModelSpec('oxygen_fed_extinguished','Oxygen-fed flame self-extinction (ACME CFI-G)','oxygen_fed','classification','outcome_extinguished',None),
    # CFI-G inverse flames: yellow (sooty) vs blue (soot-free) flame colour; 'limit' and unrecorded rows excluded.
    ModelSpec('oxygen_fed_sooty','Oxygen-fed flame is sooty (ACME CFI-G)','oxygen_fed','classification','outcome_sooty',None),
    ModelSpec('spacecraft_spread','Spacecraft-scale spread rate','spacecraft_scale','regression','spread_rate_mm_s','mm/s'),
]

def specs_for(family: str) -> list[ModelSpec]:
    return [s for s in SPECS if s.family == family]


# Fuels a model was trained on, encoded as numeric features. FLEX burned only methanol and heptane;
# ACME CFI-G burned butane, propane and ethane (butane is the baseline).
FUEL_FEATURES = {'fuel_is_heptane': {'heptane': 1.0, 'n-heptane': 1.0, 'methanol': 0.0},
                 'fuel_is_propane': {'propane': 1.0, 'butane': 0.0, 'ethane': 0.0},
                 'fuel_is_ethane': {'ethane': 1.0, 'butane': 0.0, 'propane': 0.0},
                 # BASS-II solids: SIBAL fabric vs PMMA sheets; the flame-spread data are PMMA only.
                 'material_is_sibal': {'sibal': 1.0, 'pmma': 0.0},
                 'material_is_pmma': {'pmma': 1.0}}


def add_derived_features(df):
    """Add numeric fuel features to a tests DataFrame (unknown fuels stay empty, so those rows are not used)."""
    out = df.copy()
    for name, mapping in FUEL_FEATURES.items():
        out[name] = out['fuel_name'].astype('string').str.strip().str.lower().map(mapping).astype(float)
    # Outcome labels derived from text columns: FLEX test ending and CFI-G flame colour.
    end = out['test_end'].astype('string').str.strip().str.lower()
    out['outcome_disrupted'] = end.map({'disruption': 1.0, 'extinction': 0.0, 'completion': 0.0}).astype(float)
    colour = out['flame_color'].astype('string').str.strip().str.lower()
    out['outcome_sooty'] = colour.map(lambda c: float('yellow' in c) if isinstance(c, str) and c and c != 'limit' else float('nan')).astype(float)
    # Thin-sheet flame spread scales with 1/thickness (classical opposed-flow theory).
    thick = out['thickness_mm'].astype(float)
    out['inv_thickness_mm'] = 1.0 / thick.where(thick > 0)
    return out


def derive_inputs(features: list[str], inputs: dict) -> dict:
    """Fill fuel features from inputs['fuel_name']; leaves them missing for fuels the model never saw."""
    out = dict(inputs)
    for name, mapping in FUEL_FEATURES.items():
        if name in features and out.get(name) is None:
            out[name] = mapping.get(str(out.get('fuel_name') or '').strip().lower())
    if 'inv_thickness_mm' in features and out.get('inv_thickness_mm') is None and out.get('thickness_mm'):
        out['inv_thickness_mm'] = 1.0 / float(out['thickness_mm']) if float(out['thickness_mm']) > 0 else None
    return out
