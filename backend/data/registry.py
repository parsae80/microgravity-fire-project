"""Investigation catalogue: documented descriptions, NOT measured PSI outcomes.

Every descriptive field (objective, fuels, samples, sensors, variables, design conditions) is taken
from the NASA fact sheets in data/research/nasa-glenn-combustion-science/ or the Space Apps challenge
statement, and each entry lists those sources in `source_refs`. Fields left empty are not documented
locally yet and must be filled from PSI, not guessed. `design_conditions` are planned/documented test
ranges, not measured values; measured ranges come only from loaded PSI test files.
"""
from __future__ import annotations
from dataclasses import dataclass, replace

# Sources (the URL written in each corpus file).
_CHALLENGE = 'https://www.spaceappschallenge.org/2026/challenges/flame-in-freefall/?tab=details'  # NASA Space Apps 2026 challenge: Flame in Freefall
_OVERVIEW = 'https://www.nasa.gov/glenn/glenn-expertise-space-exploration/physical-sciences-program/combustion-science/'
_PDF = 'https://www.nasa.gov/wp-content/uploads/2025/07/'
_BASS = _PDF + 'burning-and-suppression-of-solids-bass.pdf'
_FLEX = _PDF + 'flame-extinguishment-experiment-flex.pdf'
_SAME = _PDF + 'smoke-aerosol-measurement-experiment-same.pdf'
_DAFT = _PDF + 'dust-and-aerosol-measurement-feasibility-test-daft.pdf'
_SAFFIRE = _PDF + 'spacecraft-fire-safety-demonstration-saffire.pdf'
_SPICE = _PDF + 'smoke-point-in-co-flow-experiment-spice.pdf'
_SLICE = _PDF + 'structure-liftoff-in-combustion-experiment-slice.pdf'
_FM2 = _OVERVIEW + 'flammability-of-materials-on-the-moon-fm2/'
_SOFIE = _OVERVIEW + 'solid-fuel-ignition-and-extinction-sofie/'
_FLARE = _OVERVIEW + 'flammability-limits-at-reduced-g-experiment-flare/'

_VERIFY = 'Not yet described in the local NASA sources; verify title and objective in PSI.'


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
    # archived = flown, data may be in PSI; current = active NASA project; future = planned, no PSI data yet.
    status: str = 'archived'
    gravity: str = 'microgravity'
    fuels: tuple[str, ...] = ()
    sample_shape: str | None = None
    sensors: tuple[str, ...] = ()
    measurement_types: tuple[str, ...] = ()
    varied_vars: tuple[str, ...] = ()
    fixed_vars: tuple[str, ...] = ()
    design_conditions: str | None = None
    psi_id: str | None = None
    doi: str | None = None

    def to_dict(self) -> dict:
        documented = bool(self.objective and any(s.startswith('http') for s in self.source_refs))
        return {**self.__dict__,
                'safety_functions': list(self.safety_functions), 'source_refs': list(self.source_refs),
                'fuels': list(self.fuels), 'sensors': list(self.sensors),
                'measurement_types': list(self.measurement_types),
                'varied_vars': list(self.varied_vars), 'fixed_vars': list(self.fixed_vars),
                'sample_size_mm': None,
                'metadata_level': 'nasa_fact_sheet' if documented else 'challenge_statement',
                'objective_verified': documented}


def _i(key, title, family, hw, funcs, *, platform='ISS', material='model_fuel', o2='ambient', phase='unknown',
       notes='', **documented):
    return InvestigationInfo(key, title, family, hw, tuple(funcs), notes, platform, material, o2, phase,
                             **{k: tuple(v) if isinstance(v, list) else v for k, v in documented.items()})


_FLEX_COMMON = dict(
    sensors=['MDCA droplet imaging in the Combustion Integrated Rack (CIR)'],
    measurement_types=['droplet burning rate', 'flame extinction', 'flame radiation', 'soot concentration',
                       'soot temperature'],
)
_BASS_COMMON = dict(
    sensors=['video and still cameras', 'anemometer (duct air flow)', 'radiometer (flame output)',
             'mass flow controller (N2 suppressant)'],
)
# Saffire PSI pages: instruments on the Cygnus vehicle measure oxygen, carbon dioxide, heat, pressure and flame
# growth, and two video cameras view the flame.
_SAFFIRE_SENSORS = ['oxygen and carbon-dioxide sensors', 'heat and pressure sensors', 'two video cameras (flame growth)']
_SAFFIRE_COMMON = dict(
    platform='Cygnus', material='cabin_material', phase='solid', sensors=_SAFFIRE_SENSORS,
    sample_shape='Large flat samples in a flow duct inside the departed Cygnus vehicle',
)
_ACME = dict(platform='ISS', phase='gas')
# ACME diagnostics, from the ACME Engineering Implementation Report (PSI-22 documents): five video cameras (color,
# CH* and OH* imaging, soot pyrometry and soot volume fraction), radiometers, thermocouple rakes (2 type-K and 2 type-B
# each) and thin-filament pyrometry with a crew-replaceable array of five SiC fibers.
_ACME_SENSORS = ['five video cameras (color, CH* and OH* imaging, soot pyrometry)', 'radiometers',
                 'thermocouple rakes (type K and B)', 'thin-filament pyrometry (5 SiC fibers)']
_ACME_SPHERE = '6.35 mm porous stainless-steel spherical burner'
_ACME_ENG = 'https://doi.org/10.60555/se5a-8c73'  # PSI-22: ACME Engineering Implementation Report

REGISTRY = {item.investigation_id: item for item in [
    # --- Droplet flames (MDCA in the CIR) ---------------------------------------------------------
    _i('FLEX', 'Flame Extinguishment Experiment', 'droplet', 'MDCA / CIR', ('prevention', 'suppression'),
       phase='liquid', source_refs=[_FLEX, _OVERVIEW, _CHALLENGE],
       objective='Assess and quantify the effectiveness of inert-gas suppressants in microgravity and obtain the '
                 'most conservative estimate of the limiting oxygen index for steady combustion.',
       fuels=['methanol', 'heptane'], sample_shape='Free-floating or tethered spherical fuel droplet',
       varied_vars=['oxygen mole fraction', 'suppressant type (CO2, helium)', 'suppressant concentration',
                    'diluent (mainly N2, some helium)', 'pressure', 'fuel type', 'initial droplet diameter'],
       design_conditions='Planned: O2 mole fraction 0.10-0.50; suppressant 0 to ~0.70 mole fraction; '
                         'pressure 0.5-1.0 atm; initial droplet diameter 2-5 mm.',
       **_FLEX_COMMON),
    _i('FLEX-2', 'Flame Extinguishment Experiment 2', 'droplet', 'MDCA / CIR', ('prevention', 'suppression'),
       phase='liquid', source_refs=[_FLEX, _CHALLENGE],
       objective='Study droplet combustion with fuels and conditions that mimic real combustors: sub-buoyant '
                 'convective flow, two-droplet arrays, and bi-component and surrogate fuels.',
       fuels=['pure fuels', 'bi-component fuel mixtures', 'surrogate fuels'],
       sample_shape='Single droplets (2-4 mm), tethered droplets in convective flow, two-droplet arrays',
       varied_vars=['fuel and fuel mixture', 'ambient conditions', 'convective flow', 'droplet configuration'],
       notes='Four test groups (pure fuel, fuel mixture, convective flow, binary array), 30-60 tests each.',
       **_FLEX_COMMON),
    _i('CFI', 'Cool Flames Investigation', 'droplet', 'MDCA / CIR', ('prevention', 'suppression'),
       phase='liquid', source_refs=[_CHALLENGE], fuels=['n-dodecane', 'n-dodecane/iso-dodecane'],
       sample_shape='Free-floating spherical fuel droplet in the MDCA', sensors=_FLEX_COMMON['sensors'],
       notes='Burning droplets of liquid fuel in the MDCA (challenge statement); fuels from the PSI-39 table.'),

    # --- Solid and gas fuels in the SPICE flow duct (MSG) ------------------------------------------
    _i('BASS', 'Burning and Suppression of Solids', 'flow_duct', 'SPICE flow duct / MSG',
       ('prevention', 'suppression'), material='emulated_material', phase='solid',
       source_refs=[_BASS, _OVERVIEW, _CHALLENGE],
       objective='Examine the burning and extinction of a wide variety of solid fuel samples in microgravity '
                 'to guide strategies for extinguishing accidental fires.',
       fuels=['SIBAL cotton-fiberglass fabric', 'Nomex', 'Ultem', 'PMMA', 'wax-saturated fiberglass',
              'paraffin wax', 'Japan wax'],
       sample_shape='41 samples: thin flat (12 cm x 1-2 cm), thick flat PMMA (5 x 1 cm, 1-2 mm thick), '
                    'PMMA spheres (1-2 cm), candles in 6 x 25 mm ceramic tubes',
       measurement_types=['flame shape and appearance vs flow speed', 'flame spread rate', 'flame dynamics',
                          'time to extinction vs fuel geometry, N2 flow and nozzle distance'],
       varied_vars=['fuel and geometry', 'air flow speed', 'N2 suppressant flow rate'],
       design_conditions='Air flow 5-50 cm/s; N2 suppressant 0-500 cc/min; 89 test points.',
       **_BASS_COMMON),
    _i('BASS-II', 'Burning and Suppression of Solids II', 'flow_duct', 'SPICE flow duct / MSG',
       ('prevention', 'suppression'), material='emulated_material', phase='solid',
       source_refs=[_BASS, _CHALLENGE],
       objective='Find the worst case for material flammability in spacecraft environments, including the minimum '
                 'oxygen concentration or flow velocity at which materials burn, and compare it with the '
                 'terrestrial upward-burning screening test.',
       fuels=['acrylic (PMMA) films and sheets', 'black or clear acrylic rods', 'SIBAL cotton-fiberglass fabric'],
       sample_shape='100 samples: thin flat (10 cm x 1-2 cm), acrylic rods, section of a large acrylic sphere',
       measurement_types=['flame shape vs O2 and flow', 'concurrent and opposed flame spread rate',
                          'limiting flame length', 'extinction limits', 'fuel regression rate'],
       varied_vars=['ambient oxygen concentration', 'ventilation flow velocity', 'fuel type', 'thickness',
                    'geometry'],
       notes='Results: thin and thick fuel spread rates, a thin-to-thick transition formula; models predicted '
             'higher spread rates than observed.',
       **_BASS_COMMON),
    _i('BASS-M', 'Burning and Suppression of Solids - Milliken', 'flow_duct', 'SPICE flow duct / MSG',
       ('prevention',), material='cabin_material', phase='solid', source_refs=[_BASS],
       objective='Test whether flame-retardant-treated cotton textiles self-extinguish in microgravity air flows '
                 'and compare the results with the terrestrial upward-burning screening test.',
       fuels=['cotton textiles treated with flame retardants', 'untreated control textile'],
       sample_shape='44 textile samples (11 textile types x 4) with integrated hot-wire igniters',
       measurement_types=['flame shape vs flow speed', 'flame spread rate', 'time to extinction'],
       varied_vars=['textile treatment', 'air flow rate'],
       **_BASS_COMMON),
    _i('SPICE', 'Smoke Point In Co-flow Experiment', 'flow_duct', 'SPICE flow duct / MSG', ('prevention',),
       phase='gas', source_refs=[_SPICE, _OVERVIEW, _CHALLENGE],
       objective='Determine the point at which gas-jet flames (like a butane-lighter flame) begin to emit soot in '
                 'microgravity, because soot dominates the heat a fire emits.',
       fuels=['propylene', 'propane', 'ethylene', 'fuel mixtures'],
       sample_shape='Laminar gas-jet flame from a 0.41, 0.76 or 1.6 mm nozzle in co-flowing air (5.4-65 cm/s)',
       sensors=['Nikon D100 still camera (top window)', 'video camera (via a 45° mirror)', 'thermopile radiometer'],
       measurement_types=['laminar smoke point', 'flame shape', 'flame stabilization height', 'temperature field'],
       varied_vars=['fuel', 'nozzle diameter', 'co-flow velocity'],
       notes='About 250 tests; more than 70 smoke points identified.'),
    _i('SLICE', 'Structure & Liftoff In Combustion Experiment', 'flow_duct', 'SPICE flow duct / MSG',
       ('prevention',), phase='gas', source_refs=[_SLICE, _OVERVIEW, _CHALLENGE],
       objective='Characterize the structure and base of coflow diffusion flames from attached to lifted '
                 'conditions and identify liftoff velocity limits; precursor to ACME CLD Flame.',
       fuels=['methane', 'ethylene', 'nitrogen-diluted methane and ethylene'],
       sample_shape='Coflow laminar diffusion flame from 0.4-3.2 mm burner tubes (SPICE nozzles plus new 2.1 and 3.2 mm tubes)',
       sensors=['video camera', 'upgraded Nikon still camera with blue-green filter', 'ceramic pyrometry fiber'],
       measurement_types=['flame structure', 'flame base / stabilization', 'liftoff velocity limits'],
       varied_vars=['fuel and dilution', 'burner diameter', 'flow conditions'],
       fixed_vars=['oxidizer: coflowing air']),

    # --- Spacecraft-scale fires (Cygnus) ----------------------------------------------------------
    _i('Saffire-I', 'Spacecraft Fire Safety Demonstration I', 'spacecraft_scale', 'Cygnus flow duct',
       ('prevention', 'suppression'), source_refs=[_SAFFIRE, _CHALLENGE],
       objective='Investigate large-scale flame growth and material flammability limits in space, ignited in a '
                 'Cygnus cargo vehicle after it leaves the ISS.',
       fuels=['SIBAL cotton-fiberglass blend'], notes='Sample 0.4 m x 1 m, hot-wire ignition; completed July 2016.',
       **_SAFFIRE_COMMON),
    _i('Saffire-II', 'Spacecraft Fire Safety Demonstration II', 'spacecraft_scale', 'Cygnus flow duct',
       ('prevention', 'suppression'), source_refs=[_SAFFIRE, _CHALLENGE],
       objective='Build on Saffire-I and expand the test portfolio with new materials.',
       fuels=['SIBAL cotton-fiberglass blend', 'Nomex', 'spacecraft-window acrylic'],
       notes='Nine samples; completed November 2016.', **_SAFFIRE_COMMON),
    _i('Saffire-III', 'Spacecraft Fire Safety Demonstration III', 'spacecraft_scale', 'Cygnus flow duct',
       ('prevention', 'suppression'), source_refs=[_SAFFIRE, _CHALLENGE],
       objective='Burn the same cotton-fiberglass blend as Saffire-I at a higher flow velocity.',
       fuels=['SIBAL cotton-fiberglass blend'], varied_vars=['flow velocity'], notes='Launched April 2017.',
       **_SAFFIRE_COMMON),
    _i('Saffire-IV', 'Spacecraft Fire Safety Demonstration IV', 'spacecraft_scale', 'Cygnus flow duct',
       ('prevention', 'suppression'), source_refs=[_SAFFIRE],
       objective='Burn the Saffire-II materials at different pressures and oxygen levels for comparison.',
       fuels=['SIBAL cloth (75% cotton, 25% fiberglass)', 'Saffire-II materials'],
       varied_vars=['pressure', 'oxygen concentration'], notes='Ignited May 11, 2020.', **_SAFFIRE_COMMON),
    _i('Saffire-V', 'Spacecraft Fire Safety Demonstration V', 'spacecraft_scale', 'Cygnus flow duct',
       ('prevention', 'suppression'), source_refs=[_SAFFIRE],
       objective='Examine fire growth across the pressures and oxygen concentrations expected in future '
                 'exploration spacecraft.',
       varied_vars=['pressure', 'oxygen concentration'], **_SAFFIRE_COMMON),
    _i('Saffire-VI', 'Spacecraft Fire Safety Demonstration VI', 'spacecraft_scale', 'Cygnus flow duct',
       ('prevention', 'detection', 'suppression'), source_refs=[_SAFFIRE],
       objective='Test flammability at different oxygen levels and demonstrate fire detection, combustion-product '
                 'monitoring and post-fire cleanup.',
       varied_vars=['oxygen concentration'], notes='Last of the Saffire series.', **_SAFFIRE_COMMON),

    # --- Gas flames (ACME in the CIR) -------------------------------------------------------------
    # A gas burner set to emulate solid materials (PMMA, nylon) via heat of combustion, heat of gasification and smoke point.
    _i('ACME-BRE', 'ACME Burning Rate Emulator', 'gaseous', 'ACME / CIR', ('prevention',), material='emulated_material',
       source_refs=[_CHALLENGE, _OVERVIEW],
       objective='Study materials flammability in still atmospheres as a function of material properties, while '
                 'burning gaseous fuels.',
       fuels=['ethylene', 'methane', 'ethylene diluted 50% with nitrogen'],
       sample_shape='Flat porous gas burner, 25 or 50 mm outlet, standing in for a burning solid surface',
       sensors=_ACME_SENSORS[:2] + ['burner thermocouples', 'two heat-flux transducers in the burner face'],
       varied_vars=['ambient O₂ (21-40%)', 'chamber pressure', 'fuel and its nitrogen dilution', 'burner size (25 or 50 mm)'],
       **_ACME),
    _i('ACME-CFI-G', 'ACME Cool Flames Investigation with Gases', 'gaseous', 'ACME / CIR', ('prevention',),
       o2='burner_supplied', source_refs=[_CHALLENGE],
       objective='Study cool flames with an inside-out spherical flame: an O2-N2 mixture of up to 85% oxygen flows '
                 'from a spherical burner into a chamber of nitrogen and a flammable gas such as propane.',
       fuels=['propane (example)'], sample_shape=_ACME_SPHERE + ' (normal and inside-out flames)', sensors=_ACME_SENSORS,
       design_conditions='Normal flames: ambient O2 18-40% at 0.5-3 bar. Inverse flames: burner-supplied O2 up to 85% '
                         '(highest O2 of any microgravity test in PSI).',
       notes='Normal flames burn fuel in an O2/N2 atmosphere (ambient oxygen). Inverse flames feed O2 from the burner '
             'into a fuel atmosphere; that burner O2 is NOT cabin oxygen.', **_ACME),
    _i('ACME-E-FIELD', 'ACME Electric-Field Effects on Laminar Diffusion Flames', 'gaseous', 'ACME / CIR',
       ('prevention',), source_refs=[_CHALLENGE],
       objective='Use an electric field acting on the ions in flames to mimic partial gravity.',
       fuels=['methane', 'ethylene'],
       sample_shape='Coflow burner (2.16 mm fuel tube in a 25 mm air tube), then a 2.1 mm gas-jet burner, with an applied electric field',
       sensors=_ACME_SENSORS + ['ion-current measurement'],
       varied_vars=['electric-field voltage', 'fuel and flow rate', 'burner (coflow or gas jet)'],
       notes='Electric field emulates buoyancy; this is not direct partial-gravity data.', **_ACME),
    _i('ACME-CLD', 'ACME Coflow Laminar Diffusion Flame', 'gaseous', 'ACME / CIR', ('prevention',),
       source_refs=[_SLICE], fuels=('methane', 'ethylene'),
       objective='Characterize weak coflow diffusion flames of methane and ethylene (flame shape, lift-off height, '
                 'temperature, extinction limits and sooting) as velocity and fuel dilution change, to test '
                 'computational models (PSI-21).',
       sample_shape='Coflow burner: 2.16 mm fuel tube inside a 25 mm coflow tube with a honeycomb outlet',
       sensors=_ACME_SENSORS, varied_vars=['fuel velocity', 'fuel dilution with nitrogen'],
       notes='SLICE, run in the SPICE flow duct, was its precursor. PSI gives results per test day.', **_ACME),
    _i('ACME-Flame-Design', 'ACME Flame Design', 'gaseous', 'ACME / CIR', ('prevention',),
       objective='Find the soot-inception limits of normal and inverse spherical diffusion flames of ethylene and '
                 'methane, and how flow rate, stoichiometry, inert dilution (N₂ or CO₂) and pressure change flame '
                 'temperature, size and soot (PSI-10).',
       sample_shape=_ACME_SPHERE + ' (normal and inverse flames)', sensors=_ACME_SENSORS,
       varied_vars=['flow rate', 'stoichiometric mixture fraction (Zst)', 'inert dilution (N₂ or CO₂)', 'pressure'],
       notes='One of the six ACME experiments; "inverse" flames have oxidizer flowing from the burner into fuel.', **_ACME),
    _i('ACME-s-Flame', 'ACME Structure and Response of Spherical Diffusion Flames', 'gaseous', 'ACME / CIR',
       ('prevention',), source_refs=[_ACME_ENG],
       fuels=['ethylene', 'methane', 'hydrogen', 'hydrogen/methane'], sample_shape=_ACME_SPHERE + ' (normal and inverse flames)',
       sensors=_ACME_SENSORS, varied_vars=['fuel and oxygen concentrations', 'normal or inverse flame', 'flow rate'],
       notes='One of the six ACME experiments; fuels from the PSI-23 table, burner and sensors from the ACME '
             'Engineering Implementation Report.', **_ACME),

    # --- Smoke and aerosol detection --------------------------------------------------------------
    _i('SAME', 'Smoke Aerosol Measurement Experiment', 'detection', 'SAME / MSG', ('detection',), material='cabin_material',
       source_refs=[_SAME, _OVERVIEW, _CHALLENGE],
       objective='Measure the size distribution of smoke particles from spacecraft materials and evaluate the '
                 'ionization (Shuttle) and photoelectric (ISS) smoke detectors in microgravity.',
       fuels=['Teflon', 'Kapton', 'silicone rubber', 'cellulose', 'dibutyl phthalate on a porous wick'],
       sample_shape='30 heated samples (6 each of 5 materials)',
       sensors=['ionization smoke detector (Shuttle)', 'photoelectric smoke detector (ISS)', 'aerosol instruments'],
       measurement_types=['particle size distribution', 'particle number and mass concentration'],
       varied_vars=['material', 'air flow rate', 'heating temperature', 'smoke aging time'],
       notes='Expedition 15. Most particle mass is in particles larger than 1 micron (except Teflon).'),
    _i('SAME-R', 'Smoke Aerosol Measurement Experiment Reflight', 'detection', 'SAME / MSG', ('detection',),
       material='cabin_material', source_refs=[_SAME, _CHALLENGE],
       objective='Reflight of SAME, with results compared against ground tests that used a reference '
                 'particle-sizing instrument.',
       fuels=['Teflon', 'Kapton', 'cotton', 'silicone rubber', 'Pyrell'],
       sample_shape='Material samples heated below ignition by an electric heater; airflow quiescent to 8 cm/s, smoke aged 11-800 s',
       sensors=['thermal precipitator (TEM samples)', 'aerosol instruments', 'commercial smoke detector',
                'ISS and Shuttle smoke detectors'],
       measurement_types=['particle number concentration', 'diameter concentration', 'mass concentration'],
       notes='Expedition 24 (July-September 2010).'),
    _i('DAFT', 'Dust and Aerosol Measurement Feasibility Test', 'detection', 'P-Trak particle counter',
       ('detection',), material='none', source_refs=[_DAFT, _OVERVIEW, _CHALLENGE],
       objective='Check that a modified P-Trak ultrafine particle counter works in microgravity before SAME, and '
                 'characterize dust particles in the ISS air.',
       fuels=['Arizona Road Dust (ARD fine) test dust'],
       sample_shape='Test-dust aerosol made with ISS nitrogen, plus cabin air sampled near racks and in Node 1',
       sensors=['P-Trak ultrafine particle counter (isopropyl-alcohol condensation)', 'DustTrak aerosol monitor'],
       varied_vars=['instrument (modified P-Trak or DustTrak)', 'sampled location on the ISS'],
       measurement_types=['ultrafine particle counts', 'background dust levels'],
       notes='Average particle sizes were larger on orbit than on Earth.'),
    _i('DAFT-2', 'Dust and Aerosol Measurement Feasibility Test 2', 'detection', 'P-Trak particle counter',
       ('detection',), material='none', source_refs=[_DAFT, _CHALLENGE],
       sensors=['P-Trak ultrafine particle counter'], fuels=['Arizona Road Dust (ARD fine) test dust'],
       sample_shape='Test-dust aerosol and ISS cabin air',
       notes='Second DAFT run; PSI-47 covers both DAFT and DAFT-2.'),

    # --- Current and future (partial-gravity) experiments: no PSI data yet -------------------------
    _i('FM2', 'Flammability of Materials on the Moon', 'flow_duct', 'Sealed autonomous chamber', ('prevention',),
       platform='Moon', material='emulated_material', phase='solid', status='current', gravity='lunar',
       source_refs=[_FM2, _OVERVIEW, _CHALLENGE],
       objective='First observations and measurements of flame spread on the Moon, to check whether some '
                 'materials are more flammable in partial gravity than in 1 g.',
       fuels=['four fuel samples'], sample_shape='Four samples burned individually',
       sensors=['cameras', 'flame and fuel temperature sensors', 'oxygen sensor', 'carbon-dioxide sensor'],
       measurement_types=['flame size, intensity and color', 'flame spread rate', 'temperatures', 'O2 and CO2'],
       design_conditions='Atmospheres planned for future lunar habitats or vehicles.',
       notes='Future source of partial-gravity data for PSI.'),
    _i('LUCI', 'Lunar-g Combustion Investigation', 'flow_duct', 'Not documented locally', ('prevention',),
       platform='Moon', status='future', gravity='lunar', source_refs=[_CHALLENGE],
       notes='Named in the challenge as a future source of partial-gravity data. Experiment type is a placeholder. '
             + _VERIFY),
    _i('SoFIE', 'Solid Fuel Ignition and Extinction', 'flow_duct', 'SoFIE / CIR', ('prevention', 'suppression'),
       material='cabin_material', phase='solid', status='current', source_refs=[_SOFIE, _OVERVIEW],
       objective='Explore fire growth and fire-safety techniques in space; NASA-STD-6001 1 g testing may not be '
                 'conservative in low gravity.',
       fuels=['PMMA', 'thick solid spheres', 'cylindrical fuel samples', 'spacecraft materials'],
       notes='Five investigations: RTDFS, NCA (O2 up to 85%), GEL, MIST, SMuRF.'),
    _i('FLARE', 'Flammability Limits At Reduced-g Experiment', 'flow_duct', 'JAXA Solid Combustion hardware',
       ('prevention',), material='emulated_material', phase='solid', status='current', platform='ISS (Kibo)',
       source_refs=[_FLARE, _OVERVIEW],
       objective='Correlate material flammability limits in normal gravity and microgravity so ground data can '
                 'estimate a material\'s microgravity flammability limit.',
       notes='JAXA-led; aims to propose a new spacecraft material screening test.'),
]}

# NASA PSI dataset IDs (psi.nasa.gov search, Nov 2026) and the DOIs copied from each PSI landing page.
# Investigations absent here are not in PSI (Saffire IV-VI, BASS-M, SoFIE, FLARE, FM2, LUCI).
PSI_IDS = {
    'FLEX': 'PSI-69', 'FLEX-2': 'PSI-68', 'CFI': 'PSI-39', 'BASS': 'PSI-26', 'BASS-II': 'PSI-25',
    'Saffire-I': 'PSI-98', 'Saffire-II': 'PSI-99', 'Saffire-III': 'PSI-100', 'SAME': 'PSI-102', 'SAME-R': 'PSI-101',
    'DAFT': 'PSI-47', 'DAFT-2': 'PSI-47', 'SPICE': 'PSI-107', 'SLICE': 'PSI-106', 'ACME-BRE': 'PSI-20',
    'ACME-CFI-G': 'PSI-159', 'ACME-E-FIELD': 'PSI-22', 'ACME-CLD': 'PSI-21', 'ACME-s-Flame': 'PSI-23',
    'ACME-Flame-Design': 'PSI-10',
}
DOIS = {'FLEX': '10.60555/mbq8-0451', 'FLEX-2': '10.60555/byp8-h018', 'CFI': '10.60555/m6pj-a914',
        'BASS': '10.60555/58h4-dy80', 'BASS-II': '10.60555/4qc4-de67', 'Saffire-I': '10.60555/0t15-1z43',
        'Saffire-II': '10.60555/2chp-m469', 'Saffire-III': '10.60555/040q-4h36', 'ACME-BRE': '10.60555/vb93-3y72',
        'ACME-CFI-G': '10.60555/cyt1-kh64', 'SAME': '10.60555/gd4k-8h62', 'SAME-R': '10.60555/2np7-jv14',
        'DAFT': '10.60555/ztgj-d202', 'DAFT-2': '10.60555/ztgj-d202',
        'ACME-Flame-Design': '10.60555/w4zy-bt45', 'ACME-CLD': '10.60555/23e1-9950',
        'ACME-E-FIELD': '10.60555/se5a-8c73', 'SPICE': '10.60555/9kbh-e962'}
REGISTRY = {key: replace(info, psi_id=PSI_IDS.get(key), doi=DOIS.get(key)) for key, info in REGISTRY.items()}


def psi_source_links(psi_id: str | None) -> dict[str, str]:
    """Return the stable PSI DOI (when known) and the browseable NASA record URL."""
    if not psi_id:
        return {}
    record_url = f'https://psi.nasa.gov/physci/repo/data/investigations/{psi_id}'
    doi = next((DOIS[inv] for inv, value in PSI_IDS.items()
                if value == psi_id and inv in DOIS), None)
    return {
        'url': f'https://doi.org/{doi}' if doi else record_url,
        'psi_record_url': record_url,
        **({'doi': doi} if doi else {}),
    }

# Test atmosphere stated in mission documents, for investigations whose PSI tables do not record O2 or pressure
# per test. Used (and labelled) as documented, not measured. Pressure is "ISS cabin ambient" in the documents;
# its value is the nominal ISS cabin pressure used by the ISS habitat preset (14.7 psi).
DOCUMENTED_ATMOSPHERE: dict[str, dict] = {
    'SPICE': {'x_o2': [0.19, 0.24], 'pressure_kpa': 101.325, 'pressure': 'ISS cabin pressure',
              'note': 'The glovebox was flushed with ISS cabin air between burns; cabin O₂ is held at 19–24%; '
                      'the glovebox runs about 1.3 mbar below cabin pressure.',
              'sources': ['SPICE Final Report (2012), PSI-107', 'SPICE Science Verification Report RPT-002 (2007), PSI-107']},
    'BASS': {'x_o2': [0.21, None], 'pressure_kpa': 101.325, 'pressure': 'ISS cabin pressure',
             'note': 'Burned in the ISS cabin atmosphere inside the glovebox; testing restricted to 21% O₂ or more; '
                     'ambient pressure (the requirements list "Shuttle ambient pressure", carried over from SPICE).',
             'sources': ['BASS Science Requirements Document (2010), PSI-26']},
    # O2 per test day is in the PSI-20 table; pressure was varied but is not identified per test, so the pressure
    # range is the set of NASA-considered atmospheres the BRE objectives list (8.2, 10.2 and 14.7 psia).
    'ACME-BRE': {'x_o2': [0.21, 0.40], 'pressure_kpa': None, 'pressure_kpa_range': [56.537, 101.353],
                 'pressure': '8.2–14.7 psia (planned exploration atmospheres; not identified per test)',
                 'note': 'The PSI-20 table lists 21–40% O₂ per test day; chamber pressure was varied but is not identified '
                         'per test. The objectives target NASA-considered atmospheres of 14.7 psia / 21%, 10.2 psia / 26.5% '
                         'and 8.2 psia / 34% O₂.',
                 'sources': ['PSI-20 experimental table, ACME BRE', 'ACME BRE investigation page (PSI-20), objectives']},
}
