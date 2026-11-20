import type { InvestigationSummary, SafetyEvidence, SafetyFunction } from '@/lib/types'

/**
 * Content for the "Safety Systems" section. Every finding is taken from the NASA fact sheets in
 * data/research/ or the Space Apps challenge statement, and names its source. Equipment entries say
 * what the research *informs*; they are not product claims or certifications.
 */

export interface Source {
  label: string
  url?: string
}

const PDF = 'https://www.nasa.gov/wp-content/uploads/2025/07/'
export const SOURCES = {
  challenge: { label: 'NASA Space Apps 2026 challenge: Flame in Freefall', url: 'https://www.spaceappschallenge.org/2026/challenges/flame-in-freefall/?tab=details' },
  bass: { label: 'BASS fact sheet', url: `${PDF}burning-and-suppression-of-solids-bass.pdf` },
  flex: { label: 'FLEX fact sheet', url: `${PDF}flame-extinguishment-experiment-flex.pdf` },
  same: { label: 'SAME fact sheet', url: `${PDF}smoke-aerosol-measurement-experiment-same.pdf` },
  daft: { label: 'DAFT fact sheet', url: `${PDF}dust-and-aerosol-measurement-feasibility-test-daft.pdf` },
  saffire: { label: 'Saffire fact sheet', url: `${PDF}spacecraft-fire-safety-demonstration-saffire.pdf` },
  spice: { label: 'SPICE fact sheet', url: `${PDF}smoke-point-in-co-flow-experiment-spice.pdf` },
  saffirePsi: { label: 'Saffire-I PSI page', url: 'https://doi.org/10.60555/0t15-1z43' },
  brePsi: { label: 'ACME BRE PSI page', url: 'https://doi.org/10.60555/vb93-3y72' },
  samerPsi: { label: 'SAME-R PSI page', url: 'https://doi.org/10.60555/2np7-jv14' },
  daftPsi: { label: 'DAFT PSI page', url: 'https://doi.org/10.60555/ztgj-d202' },
  flexPsi: { label: 'FLEX PSI page', url: 'https://doi.org/10.60555/mbq8-0451' },
  cfigPsi: { label: 'ACME CFI-G PSI page', url: 'https://doi.org/10.60555/cyt1-kh64' },
  flare: {
    label: 'FLARE page',
    url: 'https://www.nasa.gov/glenn/glenn-expertise-space-exploration/physical-sciences-program/combustion-science/flammability-limits-at-reduced-g-experiment-flare/',
  },
  fm2: {
    label: 'FM2 page',
    url: 'https://www.nasa.gov/glenn/glenn-expertise-space-exploration/physical-sciences-program/combustion-science/flammability-of-materials-on-the-moon-fm2/',
  },
  detector: { label: 'NASA spinoff: Fire Detector', url: 'https://spinoff.nasa.gov/node/9407' },
  fireAttire: { label: 'NASA spinoff: New Technology for Fire Attire', url: 'https://spinoff.nasa.gov/node/9918' },
  airTanks: { label: 'NASA spinoff: Fireman’s air tanks', url: 'https://spinoff.nasa.gov/node/9582' },
  saffireImpact: { label: 'Saffire-I PSI page, research impacts', url: 'https://doi.org/10.60555/0t15-1z43' },
  bass2Psi: { label: 'BASS-II PSI page, research impacts', url: 'https://doi.org/10.60555/4qc4-de67' },
  bassPsi: { label: 'BASS PSI page, research impacts', url: 'https://doi.org/10.60555/58h4-dy80' },
  samePsi: { label: 'SAME PSI page, research impacts', url: 'https://doi.org/10.60555/gd4k-8h62' },
  flexImpact: { label: 'FLEX PSI page, research impacts', url: 'https://doi.org/10.60555/mbq8-0451' },
  cldPsi: { label: 'ACME CLD PSI page, research impacts', url: 'https://doi.org/10.60555/23e1-9950' },
  efieldPsi: { label: 'ACME E-FIELD PSI page, research impacts', url: 'https://doi.org/10.60555/se5a-8c73' },
  cfiPsi: { label: 'CFI PSI page, research impacts', url: 'https://doi.org/10.60555/m6pj-a914' },
  flameDesign: { label: 'ACME Flame Design final report (PSI-10)', url: 'https://doi.org/10.60555/w4zy-bt45' },
  spiceReport: { label: 'SPICE final report (PSI-107)', url: 'https://doi.org/10.60555/9kbh-e962' },
  slicePsi: { label: 'SLICE PSI page (PSI-106)', url: 'https://doi.org/10.60555/pm12-rg61' },
  guide: { label: 'A Researcher’s Guide to ISS Combustion Science (NASA, 2015)', url: 'https://www.nasa.gov/missions/station/a-researchers-guide-to-combustion-science/' },
  hrr: { label: 'Babrauskas & Peacock 1992 (NIST)', url: 'https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=913061' },
  coneCal: { label: 'NBSIR 82-2611 cone calorimeter (NBS)', url: 'https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nbsir82-2611.pdf' },
  nistMfd: { label: 'NIST Material Flammability Database', url: 'https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=956810' },
} satisfies Record<string, Source>

export interface Finding {
  text: string
  source: Source
  /** What the finding means for equipment or testing (our interpretation, shown as "Why it matters"). */
  implication?: string
}

export interface Equipment {
  name: string
  /** What the research contributes to this equipment. */
  informs: string
  investigations: string[]
}

/** Investigations split by how directly their evidence bears on this step. */
export interface EvidenceTiers {
  /** Directly study this step with real materials or detectors. */
  direct: string[]
  /** Combustion studies that inform the step indirectly (model fuels, gas flames). */
  supporting: string[]
  /** Current/future experiments or ones not in PSI: no measurements to analyse yet. */
  unavailable: string[]
}

export interface EarthUse {
  setting: string
  text: string
  investigations: string[]
  source: Source
}

export interface Pillar {
  id: SafetyFunction
  tiers: EvidenceTiers
  name: string
  question: string
  summary: string
  findings: Finding[]
  equipment: Equipment[]
  gaps: Finding[]
  /** Where this step's space research applies to fire safety on Earth (from PSI "Research impacts" and NASA sources). */
  earth: EarthUse[]
  ask: string
}

export const PILLARS: Pillar[] = [
  {
    id: 'prevention',
    tiers: {
      direct: ['BASS', 'BASS-II', 'Saffire-I', 'Saffire-II', 'Saffire-III', 'ACME-BRE'],
      supporting: ['FLEX', 'ACME-CFI-G', 'SPICE', 'SLICE', 'CFI'],
      unavailable: ['BASS-M', 'Saffire-IV', 'Saffire-V', 'Saffire-VI', 'SoFIE', 'FLARE', 'FM2', 'LUCI'],
    },
    name: 'Prevention',
    question: 'Will this material burn in this cabin?',
    summary: 'Control ignition sources and choose materials that will not sustain a flame in the planned atmosphere.',
    findings: [
      {
        text: 'Materials in microgravity, with adequate ventilation, may burn as well as or better than in normal gravity under otherwise identical conditions (the hypothesis BASS and BASS-II tested).',
        implication: 'Ground flammability results may not be conservative for a ventilated spacecraft, so materials need checking in microgravity flows.',
        source: SOURCES.bass,
      },
      {
        text: 'In the low-speed airflows of microgravity or partial gravity, some materials burn at lower oxygen concentrations than in normal gravity, and they ignite more easily because less heat is carried away by natural convection. The assumed safety margin from quiescent tests may not hold where ventilation feeds the flame.',
        implication: 'Oxygen limits measured in 1 g are not a safe upper bound for Moon or Mars habitats, where buoyant flow is weak; screening needs low-speed flow tests.',
        source: SOURCES.guide,
      },
      {
        text: 'ACME Flame Design showed that steady flames are possible without buoyancy: some spherical gas flames on the ISS burned at steady state for up to 870 s (14.5 minutes).',
        implication: 'A small fire in still microgravity air does not necessarily burn itself out; it can persist for many minutes and must be found and put out.',
        source: SOURCES.flameDesign,
      },
      {
        text: 'SLICE studied how gas-jet flames stay attached to or lift off their burner in microgravity, aiming to find the liftoff velocity limits for different fuels and burner sizes, with and without nitrogen dilution; its PSI page lists insights into flame stability among its fire-safety impacts.',
        implication: 'How much flow detaches a small gas flame from its source matters for judging how ventilation affects a gas-leak fire in a cabin.',
        source: SOURCES.slicePsi,
      },
      {
        text: 'In slow airflow, flames over solids can spread preferentially into the oncoming flow, the opposite of normal gravity, and an external radiant heat flux makes materials ignite and spread faster.',
        implication: 'Fire-growth models and material tests for spacecraft must include the flow direction and nearby hot surfaces, not only the 1 g upward-burning case.',
        source: SOURCES.guide,
      },
      {
        text: 'NASA screens materials with a 1 g upward-burning test (NASA-STD-6001 Test 1) that does not consider low-gravity effects.',
        implication: 'A screening method that accounts for low gravity (the aim of FLARE) is needed before choosing cabin materials.',
        source: SOURCES.bass,
      },
      {
        text: 'BASS-II measured thin and thick fuel spread rates; models predicted higher spread rates than observed, so they need improvement.',
        implication: 'Fire-growth models used to plan detection and suppression need calibrating against flight data.',
        source: SOURCES.bass,
      },
      {
        text: 'Saffire tests the hypothesis that designing spacecraft fire-safety systems from Earth fires and Earth fire standards carries inherent risk, because fire behaves very differently in low gravity, and that risk grows for missions farther from Earth.',
        source: SOURCES.saffirePsi,
        implication: 'Equipment for exploration vehicles needs low-gravity fire data, not only ground-test ratings.',
      },
      {
        text: 'ACME BRE, which burns gas to emulate materials such as PMMA and nylon, found these flames kept burning in still, oxygen-enriched air; its PSI page suggests NASA may want to use its cone-calorimeter flammability test (Test 2) more.',
        source: SOURCES.brePsi,
        implication: 'Material screening for oxygen-enriched cabins may need heat-release testing, not only the 1 g upward-burning test.',
      },
      {
        text: 'The highest-oxygen microgravity flames in PSI (ACME CFI-G, up to 85% O₂) were “inside-out” flames: the chamber held nitrogen and fuel gas, and an oxygen–nitrogen mix flowed out of the spherical burner. Its ambient-oxygen tests reached about 40% O₂, but burned fuel gases, not cabin materials.',
        implication: 'These tests show how gas flames behave where oxygen is fed locally, not how fabrics or plastics burn in a whole cabin at 30–34% O₂, so they cannot stand in for Moon-base material data. The ranking flags them as burner-fed oxygen.',
        source: SOURCES.cfigPsi,
      },
      {
        text: 'On Earth (1 g), heat release rate is the best predictor of fire hazard. In a NIST HAZARD I room simulation, doubling a chair’s heat release rate cut the time to death from more than 600 s to 180 s; doubling material toxicity or halving the ignition delay left it above 600 s. The authors note the oxygen index (LOI) test has never been correlated to any aspect of full-scale fires.',
        implication: 'Ranking cabin materials by oxygen limit or ignition alone can miss the hazard; heat release rate should be part of the screen, and its microgravity behavior still needs flight data.',
        source: SOURCES.hrr,
      },
      {
        text: 'The cone calorimeter (later ASTM E1354 / ISO 5660) measures heat release rate from oxygen depletion, with mass loss, under radiant heating from 0 to over 100 kW/m². Its developer reported linearity within 5% (2% over most of the range).',
        implication: 'This is the bench test behind NASA-STD-6001 Test 2, which ACME BRE’s PSI page suggests using more; its data are measured in 1 g, so they need checking against low-gravity results.',
        source: SOURCES.coneCal,
      },
      {
        text: 'NIST’s Material Flammability Database calibrates pyrolysis properties (kinetics, heats of combustion, conductivity, emissivity) from milligram- and bench-scale tests, then validates fire-model predictions against flame spread tests up to 2.44 m panels of 18 solids.',
        implication: 'A comparable open, version-controlled property database for spacecraft materials would let fire-growth models be calibrated before flight, which BASS-II showed is needed.',
        source: SOURCES.nistMfd,
      },
      {
        text: 'Before Saffire-I, the largest fire experiment in space was about the size of an index card. Saffire-I burned a 0.4 m × 1 m fabric sample.',
        implication: 'Saffire is the only spacecraft-scale fire-growth evidence; small-sample results should be checked against it.',
        source: SOURCES.saffire,
      },
    ],
    equipment: [
      {
        name: 'Material screening test for low gravity',
        informs: 'Data to correlate 1 g and microgravity flammability limits, so ground tests can estimate how a material behaves in space.',
        investigations: ['BASS', 'BASS-II', 'FLARE', 'SoFIE'],
      },
      {
        name: 'Cabin atmosphere design (O₂ and pressure)',
        informs: 'How flame spread and flammability limits change with oxygen and pressure, at the scale of a real spacecraft.',
        investigations: ['Saffire-IV', 'Saffire-V', 'ACME-CFI-G', 'FLEX'],
      },
      {
        name: 'Ventilation and airflow limits',
        informs: 'The minimum airflow at which a material keeps burning, and how flames grow at different flow speeds.',
        investigations: ['BASS-II', 'Saffire-III', 'ACME-BRE'],
      },
    ],
    earth: [
      {
        setting: 'Mines, airplanes and submarines',
        text: 'Saffire’s fires in a small sealed vehicle inform fire prevention in other closed spaces on Earth, such as mines, airplanes and submarines.',
        investigations: ['Saffire-I', 'Saffire-II', 'Saffire-III'],
        source: SOURCES.saffireImpact,
      },
      {
        setting: 'Wildfires and building fires',
        text: 'Flames without buoyancy are simpler, so BASS and BASS-II test fire models that are then used for flames on Earth, such as wildfires, building fires and energy recovery from waste.',
        investigations: ['BASS', 'BASS-II'],
        source: SOURCES.bass2Psi,
      },
    ],
    gaps: [
      { text: 'PSI has no partial-gravity (Moon or Mars) combustion data yet. LUCI (lunar-g combustion) and FM2, the first flame-spread measurements on the Moon, are expected to add some.', source: SOURCES.fm2 },
      { text: 'FLARE aims to propose a new screening test because the existing standard has shortcomings in low gravity.', source: SOURCES.flare },
    ],
    ask: 'What do the microgravity tests show about the oxygen and airflow limits for flames, and what does that mean for materials in a Moon base atmosphere of 30–34% O₂?',
  },
  {
    id: 'detection',
    tiers: {
      direct: ['SAME', 'SAME-R', 'DAFT', 'DAFT-2'],
      supporting: ['SPICE'],
      unavailable: ['Saffire-VI'],
    },
    name: 'Detection',
    question: 'Will we notice the fire early?',
    summary: 'Detect the earliest signs of fire — pre-fire heating products — while ignoring normal cabin dust.',
    findings: [
      {
        text: 'Smoke particles that form in microgravity can be larger than those formed on Earth, and smoke detectors are tuned to certain particle sizes.',
        implication: 'Detector size ranges tuned on Earth smoke may need retuning; SAME-R later found the difference is mainly in still or enclosed air, while at cabin ventilation (≥ 8 cm/s) sizes matched 1 g.',
        source: SOURCES.daft,
      },
      {
        text: 'Spacecraft must detect fires quickly with few false alarms, and smoke properties change without buoyancy. If Earth fire detectors were used in space, they would be “looking” for something different than they should.',
        implication: 'Detector signatures have to be set from microgravity smoke data such as SAME and SAME-R, with ISS background dust from DAFT.',
        source: SOURCES.guide,
      },
      {
        text: 'A NASA Glenn device that monitors particles and chemical species at the same time outperformed current aircraft smoke detectors in false-alarm rejection and real-fire detection in joint tests with the FAA.',
        implication: 'Combining particle and gas sensing is a proven route to reliable detection with fewer nuisance alarms.',
        source: SOURCES.guide,
      },
      {
        text: 'SPICE measured 52 smoke points (where a flame starts to release soot) in gas jet flames on the ISS. Faster surrounding airflow (5–65 cm/s tested) let flames burn more fuel before they began to smoke.',
        implication: 'In still or slow air a fire starts to release soot at a smaller size, so smoke can be an early signal; ventilation changes when that signal appears.',
        source: SOURCES.spiceReport,
      },
      {
        text: 'In SAME, most smoke mass was in particles larger than 1 micron, except for Teflon smoke, which was mostly smaller.',
        implication: 'Detectors should cover both sub-micron particle counts and larger-particle mass, not a single size band.',
        source: SOURCES.same,
      },
      {
        text: 'All SAME samples produced many sub-micron particles that an ionization detector sees better, but a light-scattering detector would work well in most cases.',
        implication: 'Detector choice is a trade-off between sensing methods; covering more smoke types may need more than one.',
        source: SOURCES.same,
      },
      {
        text: 'SAME’s particle-collection grids came back contaminated, so SAME-R added Pyrell foam, hotter and no-flow heating and a new instrument (M-pass), completing 66 test points in 2010.',
        source: SOURCES.samerPsi,
        implication: 'Smoke data in space is hard to collect; detector qualification needs redundant instruments and ground validation.',
      },
      {
        text: 'DAFT showed the P-Trak particle counter, which relies on gravity to recycle its alcohol, had to be redesigned with capillary forces to work in microgravity.',
        source: SOURCES.daftPsi,
        implication: 'Detectors and air-quality sensors designed for Earth cannot be assumed to work in microgravity without redesign and testing.',
      },
      {
        text: 'Spacecraft detectors should target early pre-fire heating products rather than soot from established flames.',
        implication: 'Detection should aim at early overheating, before a flame is established.',
        source: SOURCES.same,
      },
    ],
    equipment: [
      {
        name: 'Wide-range smoke detector',
        informs: 'Particle size distributions from burning spacecraft materials, to set detector size ranges and sensitivity.',
        investigations: ['SAME', 'SAME-R'],
      },
      {
        name: 'False-alarm resistance (dust vs smoke)',
        informs: 'Background dust levels and particle sizes in ISS air, so a detector can tell normal dust from smoke.',
        investigations: ['DAFT', 'DAFT-2'],
      },
      {
        name: 'Fire detection and combustion-product monitoring',
        informs: 'A spacecraft-scale demonstration of fire detection, combustion-product monitoring and post-fire cleanup.',
        investigations: ['Saffire-VI'],
      },
    ],
    earth: [
      {
        setting: 'Submarines and underwater labs',
        text: 'Smoke detectors developed from SAME, and the P-Trak counter redesigned in DAFT, can serve other extreme environments such as submarines and underwater laboratories, where accurate smoke detection saves lives.',
        investigations: ['SAME', 'SAME-R', 'DAFT'],
        source: SOURCES.samePsi,
      },
      {
        setting: 'Mines and industry',
        text: 'A 1970s NASA smoke detector for the Space Shuttle could tell smoke from dust, giving fewer nuisance alarms; it found uses in industry such as mining.',
        investigations: [],
        source: SOURCES.detector,
      },
      {
        setting: 'Aircraft cabins',
        text: 'A NASA Glenn detector that senses particles and gases together beat current aircraft smoke detectors in false-alarm rejection and real-fire detection in tests with the FAA.',
        investigations: [],
        source: SOURCES.guide,
      },
    ],
    gaps: [
      { text: 'Missions beyond low Earth orbit need more reliable detection with strong false-alarm resistance.', source: SOURCES.same },
    ],
    ask: 'What did SAME and SAME-R measure about smoke particle sizes from burning cabin materials, and what does that mean for spacecraft smoke detectors?',
  },
  {
    id: 'suppression',
    tiers: {
      direct: ['FLEX', 'FLEX-2', 'BASS', 'BASS-II'],
      supporting: ['CFI', 'ACME-CFI-G'],
      unavailable: ['SoFIE', 'Saffire-VI'],
    },
    name: 'Suppression',
    question: 'Can we put it out?',
    summary: 'Choose the suppressant and how to apply it, for flames that behave differently without buoyancy.',
    findings: [
      {
        text: 'FLEX quantified how well inert-gas suppressants work in microgravity (carbon dioxide and helium in the test table; the PSI page also lists SF₆) and the limiting oxygen index for steady burning.',
        implication: 'Gives measured oxygen and diluent levels at which flames stop, for sizing inert-gas suppression.',
        source: SOURCES.flex,
      },
      {
        text: 'FLEX found the flammability limit is lower in reduced gravity, so terrestrial standards for inert-gas suppressants do not offer the same margin of safety in low gravity.',
        implication: 'Inert-gas suppressant concentrations sized on Earth may be too low for a spacecraft or habitat; they need low-gravity limits.',
        source: SOURCES.guide,
      },
      {
        text: 'In ACME Flame Design, every ethylene spherical flame, from 40% to 85% O₂ and with adiabatic flame temperatures of 2080–2590 K, went out when its peak temperature fell to about 1130 K, as the growing flame lost heat by radiation.',
        implication: 'Cooling a flame to about 1130 K is what puts it out in microgravity, which gives suppression models a measured extinction target.',
        source: SOURCES.flameDesign,
      },
      {
        text: 'The Water Mist experiment (STS-107, 2003) studied how droplet size and water concentration affect flames; non-toxic water-mist portable extinguishers were then certified, and the first were sent to the ISS in December 2015 to replace CO₂ units.',
        implication: 'Water mist is now the station’s portable extinguisher, and the same technology is used on Earth as a Halon replacement.',
        source: SOURCES.guide,
      },
      {
        text: 'In microgravity the best point to aim a suppressant is not obvious; a badly aimed stream can make the flame worse by pulling in oxygen.',
        implication: 'Extinguisher nozzles and procedures need microgravity-specific aiming guidance.',
        source: SOURCES.bass,
      },
      {
        text: 'Shutting off ventilation is an established step in fighting spacecraft fires, but in ACME BRE, flames emulating PMMA and nylon kept burning without any airflow in oxygen-enriched atmospheres, while at 21% O₂ they self-extinguished quickly.',
        source: SOURCES.brePsi,
        implication: 'In a 30–34% O₂ Moon-base atmosphere, stopping the airflow alone may not put a fire out; active suppressants and procedures must be planned for.',
      },
      {
        text: 'One way to fight a fire is to isolate and vent the cabin, so FLEX tested suppressants at pressures from 0.5 to 1.0 atm.',
        implication: 'Suppressant data at reduced pressure support isolate-and-vent procedures.',
        source: SOURCES.flex,
      },
    ],
    equipment: [
      {
        name: 'Suppressant agent selection',
        informs: 'How much CO₂, helium or nitrogen is needed to put out a flame at a given oxygen level and pressure.',
        investigations: ['FLEX', 'FLEX-2', 'BASS'],
      },
      {
        name: 'Extinguisher nozzle and aiming',
        informs: 'Time to extinction versus nitrogen flow rate and the distance between the nozzle and the flame.',
        investigations: ['BASS', 'BASS-II'],
      },
      {
        name: 'Cabin venting procedures',
        informs: 'Suppressant data at reduced pressure, for strategies that isolate and depressurize the affected module.',
        investigations: ['FLEX'],
      },
    ],
    earth: [
      {
        setting: 'Halon replacement on Earth',
        text: 'Fine-water-mist extinguishers developed for the ISS replace banned Halon systems and have practical uses on Earth.',
        investigations: [],
        source: SOURCES.guide,
      },
      {
        setting: 'Submarines and high-altitude aircraft',
        text: 'FLEX results on CO₂, helium and SF₆ can improve fire safety in confined or low-pressure spaces such as submarines and high-altitude aircraft, and lead to suppressants with fewer toxic by-products.',
        investigations: ['FLEX'],
        source: SOURCES.flexImpact,
      },
      {
        setting: 'Fire-suppression modeling',
        text: 'Knowing what makes diffusion flames go out, measured in ACME CLD without buoyancy, is critical to suppressing fires on Earth.',
        investigations: ['ACME-CLD', 'ACME-Flame-Design'],
        source: SOURCES.cldPsi,
      },
    ],
    gaps: [
      { text: 'There is no partial-gravity suppression data in PSI; microgravity and 1 g results can only bound Moon and Mars conditions.', source: SOURCES.challenge },
      { text: 'Water-mist extinguishers now fly on the ISS, but none of the PSI investigations loaded here has water-mist suppression data to compare with FLEX’s inert gases.', source: SOURCES.guide },
      { text: 'Near Moon-base conditions, the only suppression-relevant tests are FLEX droplets (about 25–34% O₂ at 10.4 psi); none used a cabin material or a full-scale extinguisher.', source: SOURCES.flexPsi },
    ],
    ask: 'How well did carbon dioxide and helium put out burning droplets in FLEX, and what does that mean for spacecraft fire suppression?',
  },
]

/** Atmospheres from the challenge statement, for the Moon-base oxygen callout. */
export const ATMOSPHERES = [
  { name: 'Earth sea level', o2: '21%', pressure: '14.7 psi' },
  { name: 'Moon base / rover (expected)', o2: '30–34%', pressure: '8.2–10.2 psi' },
  { name: 'Spacesuit', o2: '100%', pressure: '4.3 psi' },
]

export interface Spinoff {
  name: string
  pillar: SafetyFunction | 'protection' | 'energy'
  text: string
  sources: Source[]
}

export const SPINOFFS: Spinoff[] = [
  {
    name: 'Fine-water-mist extinguishers',
    pillar: 'suppression',
    text: 'Fine-water-mist extinguishers developed for the ISS have practical applications on Earth.',
    sources: [SOURCES.challenge],
  },
  {
    name: 'Smoke detection',
    pillar: 'detection',
    text: 'Detectors developed from SAME results could help in extreme environments such as submarines and underwater laboratories. An earlier NASA-derived incipient fire detector could tell combustion particles from other airborne particles.',
    sources: [SOURCES.same, SOURCES.detector],
  },
  {
    name: 'Firefighter gear',
    pillar: 'protection',
    text: 'Fire-resistant materials first developed for spacesuits and spacecraft were used in lighter protective clothing, and lighter composite air tanks came from astronaut breathing systems.',
    sources: [SOURCES.challenge, SOURCES.fireAttire, SOURCES.airTanks],
  },
  {
    name: 'Cleaner engines and power plants',
    pillar: 'energy',
    text: 'The same flames teach cleaner combustion: Flame Design is informing future coal power plants, E-FIELD shows electric fields can cut pollutants, and cool-flame studies (CFI) guide efficient low-emission engines.',
    sources: [SOURCES.flameDesign, SOURCES.efieldPsi, SOURCES.cfiPsi],
  },
]

/** Findings computed from the measured PSI data (/api/safety-evidence); every number comes from that response. */
export function measuredFindings(pillar: SafetyFunction, evidence: SafetyEvidence | null): Finding[] {
  if (!evidence || evidence.status !== 'ok') return []
  const material = (name: string) => name.replace(/\b(sibal|pmma)\b/g, (m) => m.toUpperCase())
    .replace(/\b(nomex|silicone|kapton|teflon)\b/g, (m) => m[0].toUpperCase() + m.slice(1))
  const psi = (id: string, psiId: string, doiUrl?: string | null): Source => ({ label: `${id} · ${psiId} data`, url: doiUrl ?? undefined })
  const out: Finding[] = []
  if (pillar === 'suppression' && evidence.suppression) {
    const s = evidence.suppression
    const flex = psi('FLEX', 'PSI-69', s.sources.find((x) => x.investigation_id === 'FLEX')?.doi_url)
    const pts = s.flex_extinction_by_oxygen
    const reliable = pts.filter((p) => !p.few_tests)
    const co2 = reliable.filter((p) => p.agent === 'CO₂').sort((a, b) => a.o2_pct - b.o2_pct)[0]
    if (co2) out.push({ source: flex,
      text: `With CO₂ added, ${co2.n_extinguished} of ${co2.n_known} FLEX flames at ~${co2.o2_pct}% O₂ went out before the droplet burned away.`,
      implication: 'Diluting the atmosphere with CO₂ stopped most droplet flames at reduced oxygen in these tests.' })
    const none = pts.filter((p) => p.agent === 'No suppressant').sort((a, b) => a.o2_pct - b.o2_pct)
    if (none.length > 1) {
      const lo = none[0], hi = none[none.length - 1]
      out.push({ source: flex,
        text: `With no suppressant, the share that went out fell from ${Math.round(lo.share * 100)}% at ~${lo.o2_pct}% O₂ (${lo.n_known} tests) to ${Math.round(hi.share * 100)}% at ~${hi.o2_pct}% O₂ (${hi.n_known} tests${hi.few_tests ? ', too few for a firm trend' : ''}).`,
        implication: 'Flames were harder to put out at higher oxygen, which matters for 30–34% O₂ Moon-base and rover atmospheres.' })
    }
    const kAt = (agent: string) => s.flex_trends?.find((t) => t.agent === agent && t.o2_pct === 16 && t.n_k >= 5)?.k_median
    const heK = kAt('Helium'), noneK = kAt('No suppressant')
    if (heK != null && noneK != null && heK > noneK) out.push({ source: flex,
      text: `At ~16% O₂, helium-diluted droplets burned faster than undiluted ones (median K ${heK} vs ${noneK} mm²/s), even though helium helps put flames out.`,
      implication: 'A suppressant can make a flame burn harder before it goes out, so agents should be judged on burning rate as well as extinction.' })
    const shared = reliable.filter((p) => p.agent === 'CO₂').map((p) => [p, reliable.find((q) => q.agent === 'Helium' && q.o2_pct === p.o2_pct)] as const).find(([, he]) => he)
    if (shared) {
      const [c, h] = shared
      out.push({ source: flex,
        text: `At ~${c.o2_pct}% O₂, CO₂ and helium gave similar results: ${c.n_extinguished} of ${c.n_known} and ${h!.n_extinguished} of ${h!.n_known} flames went out.`,
        implication: 'Both inert gases worked in these droplet tests, so the choice between them can weigh other engineering factors.' })
    }
  }
  if (pillar === 'prevention' && evidence.prevention) {
    const p = evidence.prevention
    if (p.max_solid_o2_pct != null) out.push({ source: psi('BASS-II + Saffire', 'PSI-25/98/99'),
      text: `None of the ${p.solid_tests_by_oxygen.filter((t) => t.investigation_id !== 'ACME-BRE').length} loaded solid-material tests ran above ${p.max_solid_o2_pct}% O₂.`,
      implication: 'Cabin-material flammability in the 30–34% O₂ Moon band has to be tested before Moon-base materials are chosen.' })
    const tested = p.saffire_tests.filter((t) => t.burned != null)
    const byMaterial = new Map<string, { yes: number; n: number }>()
    tested.forEach((t) => { const m = byMaterial.get(t.material) ?? { yes: 0, n: 0 }; m.n += 1; if (t.burned) m.yes += 1; byMaterial.set(t.material, m) })
    if (byMaterial.size > 1) out.push({ source: psi('Saffire-I/II', 'PSI-98/99'),
      text: `At ~22% O₂ and 20 cm/s airflow in Saffire, ${[...byMaterial].map(([m, c]) => `${material(m)} burned in ${c.yes} of ${c.n}`).join('; ')}.`,
      implication: 'At spacecraft scale, the material decided whether a fire took hold.' })
    const b2 = psi('BASS-II', 'PSI-25', 'https://doi.org/10.60555/4qc4-de67')
    const bySheet = (mm: number) => p.bass2_spread_vs_flow.filter((x) => x.thickness_mm === mm).map((x) => x.spread_rate_mm_s)
    const thin = bySheet(1), thick = bySheet(5)
    if (thin.length && thick.length) out.push({ source: b2,
      text: `In BASS-II opposed airflow, 1 mm PMMA sheets spread at ${Math.min(...thin)}–${Math.max(...thin)} mm/s, while 5 mm sheets spread at ${Math.min(...thick)}–${Math.max(...thick)} mm/s.`,
      implication: 'Thin sheets and films are the fast-spreading case, so screening should cover the thinnest forms a material takes in the cabin.' })
    const quenched = p.bass2_fabric_outcomes.filter((f) => f.outcome === 'Quenched' && f.flow_end_cm_s != null && f.o2_pct != null)
    if (quenched.length) {
      const flows = quenched.map((f) => f.flow_end_cm_s as number), o2s = quenched.map((f) => f.o2_pct as number)
      out.push({ source: b2,
        text: `${quenched.length} BASS-II SIBAL fabric flames went out when the airflow was slowed to ${Math.min(...flows)}–${Math.max(...flows)} cm/s, at ${Math.min(...o2s).toFixed(1)}–${Math.max(...o2s).toFixed(1)}% O₂.`,
        implication: 'At these sub-21% O₂ levels the fabric fire needed airflow to keep burning; ACME BRE found that in oxygen-enriched air flames can survive with no airflow, so this limit does not carry over to a Moon base.' })
    }
    const spread = p.saffire_tests.map((t) => t.spread_rate_mm_s).filter((v): v is number => v != null)
    if (spread.length) out.push({ source: psi('Saffire-II', 'PSI-99'),
      text: `Saffire-II SIBAL flames spread at ${Math.min(...spread)}–${Math.max(...spread)} mm/s with the 20 cm/s airflow.`,
      implication: 'A measured spacecraft-scale growth rate that can inform how quickly detection and suppression must act.' })
  }
  if (pillar === 'detection' && evidence.detection) {
    const d = evidence.detection
    const col = (name: string) => d.samer_test_matrix.conditions.indexOf(name)
    const total = (name: string) => (col(name) < 0 ? 0 : d.samer_test_matrix.counts.reduce((sum, row) => sum + row[col(name)], 0))
    const src = psi('SAME-R', 'PSI-101')
    out.push({ source: src,
      text: `SAME-R ran ${total('no airflow')} smoke tests with no airflow and ${total('low airflow')} with low airflow, across all ${d.samer_test_matrix.materials.length} materials.`,
      implication: 'Covers smoke in still or slow air, which is relevant to placing detectors in poorly ventilated areas.' })
    out.push({ source: src,
      text: `${d.samer_counts.aging_measurements} of ${d.samer_counts.tests} SAME-R measurements re-sampled smoke after it had aged.`,
      implication: 'Smoke changes on its way to a detector (in SAME, particle numbers fell while mass stayed steady), so transport time and placement matter.' })
    const sp = d.smoke_points
    if (sp && sp.rows.length) {
      const sorted = [...sp.rows].sort((a, b) => a.smoke_point_mm[0] - b.smoke_point_mm[0])
      const first = sorted[0], eth = sp.rows.find((r) => r.fuel === 'Ethylene')
      out.push({ source: { label: sp.source.label, url: sp.source.url },
        text: `Of ${sp.total} smoke points SPICE measured on the ISS, ${first.fuel.toLowerCase()} flames began releasing soot at flame lengths as short as ${first.smoke_point_mm[0]} mm${eth ? `, while ethylene needed at least ${eth.smoke_point_mm[0]} mm` : ''}; faster co-flow lengthened smoke points.`,
        implication: 'Sootier fuels and still air make a fire release smoke sooner, which affects how early a smoke detector can respond.' })
    }
    const factors = d.size_factors?.factors ?? []
    const mat = factors.find((f) => f.factor === 'Material')
    if (mat) out.push({ source: { label: 'SAME-R report, Table 1 (NTRS 20140006579)', url: d.size_factors?.source.url },
      text: `Smoke particle size differed by up to ×${mat.high} between materials (${mat.note}), more than airflow (up to ×2.5) or aging (×1.55–2), while 0 g and 1 g sizes matched at ≥ 8 cm/s airflow.`,
      implication: 'Detector thresholds should be set per material class, and ground smoke tests can stand in for microgravity at ventilated airflow.' })
  }
  return out
}

/** Publication titles that fit each safety step, matched against PSI publication lists. */
const PUBLICATION_TOPICS: Record<SafetyFunction, RegExp> = {
  prevention: /flame spread|flammab|flame growth|quench|blow-?off|fire safety in space|scale/i,
  detection: /sensor|detect|smoke|particle|aerosol|emission/i,
  suppression: /extinction|extinguish|suppress|carbon.dioxide|inert|helium/i,
}

export interface KeyPublication {
  title: string
  authors: string
  url: string
  investigation: string
}

/** Up to `limit` linked publications from the PSI pages of investigations, matched to the step's topic. */
export function keyPublications(pillar: SafetyFunction, entries: InvestigationSummary[], limit = 6): KeyPublication[] {
  const seen = new Set<string>()
  const out: KeyPublication[] = []
  // Direct-evidence investigations first, then supporting ones, then any other PSI page.
  const tiers = PILLARS.find((p) => p.id === pillar)?.tiers
  const rank = (id: string) => (tiers?.direct.includes(id) ? 0 : tiers?.supporting.includes(id) ? 1 : 2)
  const ordered = [...entries].sort((a, b) => rank(a.investigation_id) - rank(b.investigation_id))
  for (const entry of ordered) {
    for (const pub of entry.psi_page?.publications ?? []) {
      // The same paper is listed on several PSI pages with small title differences (e.g. a conference suffix).
      const key = pub.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60)
      if (!pub.url || seen.has(key) || !PUBLICATION_TOPICS[pillar].test(pub.title)) continue
      seen.add(key)
      out.push({ title: pub.title, authors: pub.authors, url: pub.url, investigation: entry.investigation_id })
    }
  }
  // Prefer a spread across investigations: round-robin by investigation.
  const groups = new Map<string, KeyPublication[]>()
  out.forEach((p) => groups.set(p.investigation, [...(groups.get(p.investigation) ?? []), p]))
  const picked: KeyPublication[] = []
  while (picked.length < limit && [...groups.values()].some((g) => g.length)) {
    for (const group of groups.values()) { const next = group.shift(); if (next && picked.length < limit) picked.push(next) }
  }
  return picked
}
