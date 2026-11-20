import type { Habitat, Inputs, ModelFamily } from '@/lib/types'
import type { GravityView, Tab } from '@/store/useAppStore'

/** What the user is looking at, sent with each question so the agent can answer about this page. */
export type PageSection = 'story' | Tab

export const SECTION_LABELS: Record<PageSection, string> = {
  story: 'Story',
  evidence: 'Investigations',
  ranking: 'Mission relevance',
  scenario: 'Fire scenarios',
  data: 'Data for modeling',
  systems: 'Fire-safety insights',
  methods: 'Methods & sources',
}

export const FAMILY_LABELS: Record<ModelFamily, string> = {
  droplet: 'droplet',
  flow_duct: 'flow duct',
  gaseous: 'gas flame',
  oxygen_fed: 'oxygen-fed flame',
  spacecraft_scale: 'spacecraft-scale',
}

/** Starter questions for each page. */
export const SUGGESTIONS: Record<PageSection, string[]> = {
  story: [
    'Why do flames turn round in microgravity?',
    'Which experiments are about fire on the Moon?',
    'What did the FLEX experiment study?',
  ],
  evidence: [
    'What did the BASS investigation find about suppression?',
    'What did the SAME investigation study?',
    'Which experiments are about fire on the Moon?',
  ],
  ranking: [
    'Which investigations matter most for this habitat?',
    'How could FLARE help estimate flammability limits in microgravity?',
    'Where are the biggest gaps in the evidence?',
  ],
  scenario: [
    'Assess fire behaviour for my current scenario conditions',
    'Why do flames flicker on Earth but not in microgravity?',
    'How does lunar gravity change a flame?',
  ],
  data: [
    'What can telemetry tell us about ignition and extinction?',
    'What did SoFIE measure?',
    'Which sensors does FM2 use?',
  ],
  systems: [
    'How should spacecraft smoke detectors change based on SAME?',
    'How effective were CO₂ and helium at putting out flames in FLEX?',
    'Which research informs material screening for a Moon base?',
  ],
  methods: [
    'What experiments are behind these models?',
    'What are the limits of these predictions?',
    'What did the SLICE experiment study?',
  ],
}

export interface PageContextInput {
  pathname: string
  tab: Tab
  habitat?: Habitat
  habitatKey: string
  gravityView: GravityView
  family: ModelFamily
  inputs: Inputs
  includeInputs: boolean
}

export interface PageContext {
  section: PageSection
  /** Short "Viewing: …" line shown in the panel. */
  label: string
  /** Text appended to the question (the agent endpoint takes only a question). */
  text: string
}

const fmt = (value: unknown) => (typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : String(value))

export function buildPageContext(input: PageContextInput): PageContext {
  const section: PageSection = input.pathname.startsWith('/dashboard') ? input.tab : 'story'
  const habitatLabel = input.habitat?.label ?? input.habitatKey
  const label = `${SECTION_LABELS[section]} · ${habitatLabel}`

  const lines = [`Page: ${section === 'story' ? 'Story' : `Dashboard › ${SECTION_LABELS[section]}`}`, `Habitat: ${habitatLabel}`]
  if (input.habitat?.gravity_g != null) lines.push(`Habitat gravity: ${fmt(input.habitat.gravity_g)} g`)
  if (section === 'scenario') lines.push(`Gravity view: ${input.gravityView}`)
  if (input.includeInputs) {
    const values = Object.entries(input.inputs)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${fmt(v)}`)
      .join(', ')
    lines.push(`Scenario conditions (${FAMILY_LABELS[input.family]}): ${values || 'defaults'}`)
  }
  return { section, label, text: lines.join('\n') }
}
