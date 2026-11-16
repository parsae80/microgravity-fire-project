import type { SafetyFunction } from '@/lib/types'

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
  challenge: { label: 'Space Apps challenge' },
  bass: { label: 'BASS fact sheet', url: `${PDF}burning-and-suppression-of-solids-bass.pdf` },
  flex: { label: 'FLEX fact sheet', url: `${PDF}flame-extinguishment-experiment-flex.pdf` },
  same: { label: 'SAME fact sheet', url: `${PDF}smoke-aerosol-measurement-experiment-same.pdf` },
  daft: { label: 'DAFT fact sheet', url: `${PDF}dust-and-aerosol-measurement-feasibility-test-daft.pdf` },
  saffire: { label: 'Saffire fact sheet', url: `${PDF}spacecraft-fire-safety-demonstration-saffire.pdf` },
  spice: { label: 'SPICE fact sheet', url: `${PDF}smoke-point-in-co-flow-experiment-spice.pdf` },
  flare: {
    label: 'FLARE page',
    url: 'https://www.nasa.gov/glenn/glenn-expertise-space-exploration/physical-sciences-program/combustion-science/flammability-limits-at-reduced-g-experiment-flare/',
  },
  fm2: {
    label: 'FM2 page',
    url: 'https://www.nasa.gov/glenn/glenn-expertise-space-exploration/physical-sciences-program/combustion-science/flammability-of-materials-on-the-moon-fm2/',
  },
  detector: { label: 'NASA technical report', url: 'http://hdl.handle.net/hdl:2060/20070018916' },
  fireAttire: { label: 'NASA spinoff: New Technology for Fire Attire' },
  airTanks: { label: 'NASA spinoff: Fireman’s air tanks' },
} satisfies Record<string, Source>

export interface Finding {
  text: string
  source: Source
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

export interface Pillar {
  id: SafetyFunction
  tiers: EvidenceTiers
  name: string
  question: string
  summary: string
  findings: Finding[]
  equipment: Equipment[]
  gaps: Finding[]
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
        source: SOURCES.bass,
      },
      {
        text: 'NASA screens materials with a 1 g upward-burning test (NASA-STD-6001 Test 1) that does not consider low-gravity effects.',
        source: SOURCES.bass,
      },
      {
        text: 'BASS-II measured thin and thick fuel spread rates; models predicted higher spread rates than observed, so they need improvement.',
        source: SOURCES.bass,
      },
      {
        text: 'Before Saffire-I, the largest fire experiment in space was about the size of an index card. Saffire-I burned a 0.4 m × 1 m fabric sample.',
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
    gaps: [
      { text: 'PSI has no partial-gravity (Moon or Mars) combustion data yet. FM2 will make the first flame-spread measurements on the Moon.', source: SOURCES.fm2 },
      { text: 'FLARE aims to propose a new screening test because the existing standard has shortcomings in low gravity.', source: SOURCES.flare },
    ],
    ask: 'Which materials and conditions burn most easily in microgravity, and what does that mean for a Moon base atmosphere?',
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
        source: SOURCES.daft,
      },
      {
        text: 'In SAME, most smoke mass was in particles larger than 1 micron, except for Teflon smoke, which was mostly smaller.',
        source: SOURCES.same,
      },
      {
        text: 'All SAME samples produced many sub-micron particles that an ionization detector sees better, but a light-scattering detector would work well in most cases.',
        source: SOURCES.same,
      },
      {
        text: 'Spacecraft detectors should target early pre-fire heating products rather than soot from established flames.',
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
    gaps: [
      { text: 'Missions beyond low Earth orbit need more reliable detection with strong false-alarm resistance.', source: SOURCES.same },
    ],
    ask: 'What did SAME and DAFT show about smoke particle sizes, and how should spacecraft smoke detectors change?',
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
        text: 'FLEX quantified how well inert-gas suppressants (carbon dioxide and helium) work in microgravity, and the limiting oxygen index for steady burning.',
        source: SOURCES.flex,
      },
      {
        text: 'In microgravity the best point to aim a suppressant is not obvious; a badly aimed stream can make the flame worse by pulling in oxygen.',
        source: SOURCES.bass,
      },
      {
        text: 'One way to fight a fire is to isolate and vent the cabin, so FLEX tested suppressants at pressures from 0.5 to 1.0 atm.',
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
    gaps: [
      { text: 'There is no partial-gravity suppression data in PSI; microgravity and 1 g results can only bound Moon and Mars conditions.', source: SOURCES.challenge },
    ],
    ask: 'How effective were CO₂, helium and nitrogen at putting out flames in microgravity, and how should an extinguisher be aimed?',
  },
]

/** Atmospheres from the challenge statement, for the Moon-base oxygen callout. */
export const ATMOSPHERES = [
  { name: 'Earth sea level', o2: '21%', pressure: '14.7 psi' },
  { name: 'Moon base / rover (expected)', o2: '≥30%', pressure: '≤10.2 psi' },
  { name: 'Spacesuit', o2: '100%', pressure: '4.3 psi' },
]

export interface Spinoff {
  name: string
  pillar: SafetyFunction | 'protection'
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
]
