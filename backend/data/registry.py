"""Challenge-level investigation catalogue, NOT a catalogue of measured PSI outcomes.

These categories/hardware notes are derived from the supplied challenge brief.
Objectives and source URLs are deliberately absent until verified against PSI.
"""
from __future__ import annotations
from dataclasses import dataclass

@dataclass(frozen=True)
class InvestigationInfo:
    investigation_id: str
    title: str
    family: str
    hardware: str
    safety_functions: tuple[str, ...]
    notes: str = ''
    platform: str = 'ISS'
    material_class: str = 'model_fuel'
    oxygen_location: str = 'ambient'
    fuel_phase: str = 'unknown'
    objective: str | None = None
    source_refs: tuple[str, ...] = ()
    
    def to_dict(self) -> dict:
        return {**self.__dict__, 'safety_functions': list(self.safety_functions), 'source_refs': list(self.source_refs),
                'metadata_level': 'challenge_statement', 'objective_verified': self.objective is not None}


def _i(key, title, family, hw, funcs, *, platform='ISS', material='model_fuel', o2='ambient', phase='unknown', notes=''):
    return InvestigationInfo(key, title, family, hw, tuple(funcs), notes, platform, material, o2, phase)

REGISTRY = {item.investigation_id: item for item in [
    _i('FLEX', 'Flame Extinguishment Experiment', 'droplet', 'MDCA', ('prevention','suppression'), phase='liquid'),
    _i('FLEX-2', 'Flame Extinguishment Experiment 2', 'droplet', 'MDCA', ('prevention','suppression'), phase='liquid'),
    _i('CFI', 'Cool Flames Investigation', 'droplet', 'MDCA', ('prevention','suppression'), phase='liquid'),
    _i('BASS', 'Burning and Suppression of Solids', 'flow_duct', 'MSG duct', ('prevention','suppression'), material='emulated_material', phase='solid'),
    _i('BASS-II', 'Burning and Suppression of Solids II', 'flow_duct', 'MSG duct', ('prevention','suppression'), material='emulated_material', phase='solid'),
    _i('SPICE', 'SPICE investigation', 'flow_duct', 'MSG duct', ('prevention',), material='emulated_material', notes='Title/objective need PSI verification.'),
    _i('SLICE', 'SLICE investigation', 'flow_duct', 'MSG duct', ('prevention',), material='emulated_material', notes='Title/objective need PSI verification.'),
    _i('Saffire-I', 'Spacecraft Fire Experiment I', 'spacecraft_scale', 'Cygnus', ('prevention','suppression'), platform='Cygnus', material='cabin_material', phase='solid'),
    _i('Saffire-II', 'Spacecraft Fire Experiment II', 'spacecraft_scale', 'Cygnus', ('prevention','suppression'), platform='Cygnus', material='cabin_material', phase='solid'),
    _i('Saffire-III', 'Spacecraft Fire Experiment III', 'spacecraft_scale', 'Cygnus', ('prevention','suppression'), platform='Cygnus', material='cabin_material', phase='solid'),
    _i('ACME-BRE', 'ACME Burning Rate Emulator', 'gaseous', 'ACME/CIR', ('prevention',), phase='gas'),
    _i('ACME-CFI-G', 'ACME Coflow Flame Investigation — Gases', 'gaseous', 'ACME/CIR', ('prevention',), o2='burner_supplied', phase='gas', notes='Burner-supplied O2 (up to 85%) is NOT ambient oxygen.'),
    _i('ACME-E-FIELD', 'ACME Electric-Field Effects on Flames', 'gaseous', 'ACME/CIR', ('prevention',), phase='gas', notes='Electric field used to emulate buoyancy; not direct partial-gravity data.'),
    _i('SAME', 'Smoke Aerosol Measurement Experiment', 'detection', 'SAME', ('detection',), material='none'),
    _i('SAME-R', 'Smoke Aerosol Measurement Experiment Reflight', 'detection', 'SAME', ('detection',), material='none'),
    _i('DAFT', 'Dust and Aerosol Measurement Experiment', 'detection', 'DAFT', ('detection',), material='none'),
    _i('DAFT-2', 'Dust and Aerosol Measurement Experiment 2', 'detection', 'DAFT', ('detection',), material='none'),
]}
