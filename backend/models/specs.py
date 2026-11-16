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
    ModelSpec('flow_burned','Flow-duct burned outcome','flow_duct','classification','outcome_burned',None),
    ModelSpec('flow_spread','Flow-duct spread rate','flow_duct','regression','spread_rate_mm_s','mm/s'),
    ModelSpec('gaseous_burned','Gaseous burned outcome','gaseous','classification','outcome_burned',None),
    ModelSpec('spacecraft_spread','Spacecraft-scale spread rate','spacecraft_scale','regression','spread_rate_mm_s','mm/s'),
]

def specs_for(family: str) -> list[ModelSpec]:
    return [s for s in SPECS if s.family == family]


# Fuels a model was trained on, encoded as numeric features. FLEX burned only methanol and heptane.
FUEL_FEATURES = {'fuel_is_heptane': {'heptane': 1.0, 'n-heptane': 1.0, 'methanol': 0.0}}


def add_derived_features(df):
    """Add numeric fuel features to a tests DataFrame (unknown fuels stay empty, so those rows are not used)."""
    out = df.copy()
    for name, mapping in FUEL_FEATURES.items():
        out[name] = out['fuel_name'].astype('string').str.strip().str.lower().map(mapping).astype(float)
    return out


def derive_inputs(features: list[str], inputs: dict) -> dict:
    """Fill fuel features from inputs['fuel_name']; leaves them missing for fuels the model never saw."""
    out = dict(inputs)
    for name, mapping in FUEL_FEATURES.items():
        if name in features and out.get(name) is None:
            out[name] = mapping.get(str(out.get('fuel_name') or '').strip().lower())
    return out
