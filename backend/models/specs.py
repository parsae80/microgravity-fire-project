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
