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
    # Operating band around the nominal point, when the atmosphere is a range rather than one value.
    x_o2_range: tuple[float, float] | None = None
    pressure_range_kpa: tuple[float, float] | None = None

    def to_dict(self) -> dict:
        return {'key': self.key, 'label': self.label, 'x_o2': self.x_o2,
                'pressure_kpa': self.pressure_kpa, 'gravity_g': self.gravity_g,
                'x_o2_range': list(self.x_o2_range) if self.x_o2_range else None,
                'pressure_range_kpa': list(self.pressure_range_kpa) if self.pressure_range_kpa else None,
                'atmosphere_is_assumption': self.assumption, 'note': self.note,
                'p_o2_kpa': self.x_o2 * self.pressure_kpa if self.x_o2 is not None and self.pressure_kpa is not None else None}

# Nominal Earth/ISS and challenge-statement conceptual habitats; no Mars atmospheric measurement.
# Exploration habitats: the challenge expects 30% O2 or more for the Moon base and rovers, and the NASA-considered
# exploration atmospheres listed in the ACME BRE objectives (PSI-20) are 10.2 psia / 26.5% and 8.2 psia / 34% O2.
# Band used: 30-34% O2 at 8.2-10.2 psia; the nominal point (30%, 10.2 psia) stays the input for predictions.
EXPLORATION_O2 = (.30, .34)
EXPLORATION_P_KPA = (8.2 * PSI_TO_KPA, 10.2 * PSI_TO_KPA)
_BAND = {'x_o2_range': EXPLORATION_O2, 'pressure_range_kpa': EXPLORATION_P_KPA}
HABITATS = {
    'iss': Habitat('iss', 'ISS (nominal)', .21, 14.7 * PSI_TO_KPA, 0., False, 'Nominal cabin scenario; not a PSI experiment.'),
    'moon_base': Habitat('moon_base', 'Lunar base (conceptual)', .30, 10.2 * PSI_TO_KPA, .17, True, 'Conceptual habitat atmosphere; no direct lunar-gravity PSI combustion data.', **_BAND),
    'rover': Habitat('rover', 'Pressurized rover (conceptual)', .30, 10.2 * PSI_TO_KPA, .17, True, 'Conceptual rover atmosphere; no direct lunar-gravity PSI data.', **_BAND),
    'mars_base': Habitat('mars_base', 'Mars base (assumed lunar-base atmosphere)', .30, 10.2 * PSI_TO_KPA, .38, True, 'ASSUMPTION: lunar-base atmosphere reused; no direct Martian-gravity PSI data.', **_BAND),
    'spacesuit': Habitat('spacesuit', 'Spacesuit (illustrative atmosphere)', 1.0, 4.3 * PSI_TO_KPA, None, False, 'Oxygen-rich suit atmosphere; not a fire-safety certification.'),
}
# Earth confined spaces (challenge: applications of PSI data on Earth). Sea-level air in 1 g; the pressure band runs from a
# pressurised airliner cabin (cabin altitude up to 8,000 ft, about 10.9 psi, 14 CFR 25.841) to sea level (submarines).
HABITATS['earth_sealed'] = Habitat('earth_sealed', 'Sealed space on Earth (submarine, aircraft cabin)', .21, 14.7 * PSI_TO_KPA, 1.0, False,
                                   'Earth gravity (1 g) and normal air; for ranking only. The predictive models are trained on microgravity tests.',
                                   pressure_range_kpa=(10.9 * PSI_TO_KPA, 14.7 * PSI_TO_KPA))
# Legacy alias (the frontend may already have a spacecraft preset).
HABITATS['spacecraft'] = Habitat('spacecraft', 'Exploration spacecraft (conceptual)', .30, 10.2 * PSI_TO_KPA, 0., True, 'Conceptual spacecraft atmosphere, not an official flight atmosphere.', **_BAND)

@dataclass(frozen=True)
class AppConfig:
    project_name: str = 'Prometheus'
    api_title: str = 'Prometheus API'
    data_file: Path = BASE_DIR / 'data' / 'mock_telemetry.csv'
    default_material: str = 'unknown'

CONFIG = AppConfig()
