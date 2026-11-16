"""Project configuration; habitat atmospheres are scenarios, not safety ratings."""
from __future__ import annotations
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / 'data' / 'nasa_psi' / 'experiments' / 'cleaned'
ARTIFACTS_DIR = BASE_DIR / 'artifacts'
PSI_TO_KPA = 6.894757
ATM_TO_KPA = 101.325
KPA_TO_PSI = 1 / PSI_TO_KPA
MICROGRAVITY_MAX_G = 0.05
NORMAL_GRAVITY_MIN_G = 0.95
MIN_ROWS_TO_TRAIN = 12
CONFORMAL_ALPHA = 0.10
MAX_CV_SPLITS = 5
THIN_AREA_DENSITY_KG_M2 = None
ATM_SCALES = {'x_o2': .10, 'pressure_kpa': 20.0}
SCALE_REALISM = {'droplet': .25, 'gaseous': .25, 'flow_duct': .6, 'spacecraft_scale': 1., 'detection': .5}
MATERIAL_RELEVANCE = {'cabin_material': 1., 'emulated_material': .7, 'model_fuel': .3, 'none': 0.}
DEFAULT_WEIGHTS = {'atmos': .2, 'material': .2, 'scale': .2, 'data': .2, 'function': .2}
ENVELOPE_X_EDGES = (0.1, 1.0, 10)
ENVELOPE_P_EDGES_KPA = (10, 110, 11)

@dataclass(frozen=True)
class Habitat:
    key: str
    label: str
    x_o2: float | None
    pressure_kpa: float | None
    gravity_g: float | None
    assumption: bool = False
    note: str = ''

    def to_dict(self) -> dict:
        return {'key': self.key, 'label': self.label, 'x_o2': self.x_o2,
                'pressure_kpa': self.pressure_kpa, 'gravity_g': self.gravity_g,
                'atmosphere_is_assumption': self.assumption, 'note': self.note,
                'p_o2_kpa': self.x_o2 * self.pressure_kpa if self.x_o2 is not None and self.pressure_kpa is not None else None}

# Nominal Earth/ISS and challenge-statement conceptual habitats; no Mars atmospheric measurement.
HABITATS = {
    'iss': Habitat('iss', 'ISS (nominal)', .21, 14.7 * PSI_TO_KPA, 0., False, 'Nominal cabin scenario; not a PSI experiment.'),
    'moon_base': Habitat('moon_base', 'Lunar base (conceptual)', .30, 10.2 * PSI_TO_KPA, .17, True, 'Conceptual habitat atmosphere; no direct lunar-gravity PSI combustion data.'),
    'rover': Habitat('rover', 'Pressurized rover (conceptual)', .30, 10.2 * PSI_TO_KPA, .17, True, 'Conceptual rover atmosphere; no direct lunar-gravity PSI data.'),
    'mars_base': Habitat('mars_base', 'Mars base (assumed lunar-base atmosphere)', .30, 10.2 * PSI_TO_KPA, .38, True, 'ASSUMPTION: lunar-base atmosphere reused; no direct Martian-gravity PSI data.'),
    'spacesuit': Habitat('spacesuit', 'Spacesuit (illustrative atmosphere)', 1.0, 4.3 * PSI_TO_KPA, None, False, 'Oxygen-rich suit atmosphere; not a fire-safety certification.'),
}
# Legacy alias (the frontend may already have a spacecraft preset).
HABITATS['spacecraft'] = Habitat('spacecraft', 'Exploration spacecraft (conceptual)', .30, 10.2 * PSI_TO_KPA, 0., True, 'Conceptual spacecraft atmosphere, not an official flight atmosphere.')

@dataclass(frozen=True)
class AppConfig:
    project_name: str = 'Flame in Freefall'
    api_title: str = 'Flame in Freefall API'
    data_file: Path = BASE_DIR / 'data' / 'mock_telemetry.csv'
    default_material: str = 'unknown'

CONFIG = AppConfig()
