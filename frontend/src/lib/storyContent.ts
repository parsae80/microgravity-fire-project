import type { Family, Habitat } from './types'
import { psiToKpa } from './units'

export const INCIDENTS = [
  {
    year: '1967',
    title: 'Apollo 1',
    text: 'Fire erupted in the oxygen-filled spacecraft during a pre-launch test. The crew of three died.',
  },
  {
    year: '1970',
    title: 'Apollo 13',
    text: 'An oxygen tank exploded on the way to the Moon, putting the crew in life-threatening danger.',
  },
  {
    year: '1997',
    title: 'Mir',
    text: 'An oxygen generator failure started a fire aboard the space station. The multinational crew survived.',
  },
  {
    year: 'Recent',
    title: 'Artemis II',
    text: 'A smoke alarm went off while the crew was still far from home: a reminder that fire risk never leaves the cabin.',
  },
]

export const GRAVITY_STEPS = [
  {
    title: 'On Earth, hot gas rises.',
    body: 'Buoyancy pulls fresh air in at the base of a flame and stretches it into a flickering teardrop.',
  },
  {
    title: 'Switch gravity off…',
    body: 'Hot combustion products stop rising. Nothing pulls fresh oxygen toward the flame any more.',
  },
  {
    title: '…and the flame turns round.',
    body: 'Oxygen arrives only by slow diffusion. The flame becomes a ghostly blue sphere, and airflow, not buoyancy, decides whether it survives.',
  },
  {
    title: 'In between: no data.',
    body: 'The intermediate shapes shown here are illustrative. NASA’s PSI database holds no Moon or Mars combustion data, so the dashboard shows those habitats only as bounds.',
  },
]

export const FAMILIES: { key: Family; title: string; investigations: string[]; hardware: string; role: string }[] = [
  {
    key: 'droplet',
    title: 'Burning droplets',
    investigations: ['FLEX', 'FLEX-2', 'CFI'],
    hardware: 'Droplet apparatus · Combustion Integrated Rack',
    role: 'Suppression: how carbon dioxide and helium put flames out.',
  },
  {
    key: 'flow_duct',
    title: 'Solids in airflow',
    investigations: ['BASS', 'BASS-II', 'SPICE', 'SLICE'],
    hardware: 'Fan-driven flow duct · Microgravity Science Glovebox',
    role: 'Prevention: how fabrics and plastics burn as air moves past them.',
  },
  {
    key: 'gaseous',
    title: 'Gas flames',
    investigations: ['ACME BRE', 'CFI-G', 'E-FIELD Flames'],
    hardware: 'ACME modules · Combustion Integrated Rack',
    role: 'Flammability emulation, high-oxygen cool flames, emulated buoyancy.',
  },
  {
    key: 'spacecraft_scale',
    title: 'Fire in a real spacecraft',
    investigations: ['Saffire-I', 'Saffire-II', 'Saffire-III'],
    hardware: 'Uncrewed Cygnus cargo vehicle',
    role: 'The closest thing to a real cabin fire ever studied in orbit.',
  },
  {
    key: 'detection',
    title: 'Smoke detection',
    investigations: ['SAME', 'SAME-R'],
    hardware: 'Smoke and aerosol instruments',
    role: 'Detection: how smoke behaves when it does not rise.',
  },
]

/** Fallback when the API is offline; mirrors the backend config (challenge-statement values). */
export const HABITATS_STATIC: Habitat[] = [
  { key: 'iss', label: 'ISS / spacecraft', x_o2: 0.21, pressure_kpa: psiToKpa(14.7), gravity_g: 0, assumption: false, note: 'Sea-level air.' },
  { key: 'moon_base', label: 'Moon base', x_o2: 0.3, pressure_kpa: psiToKpa(10.2), gravity_g: 0.17, assumption: false, note: 'O₂ likely 30% or more at 10.2 psi or less.' },
  { key: 'rover', label: 'Pressurized rover', x_o2: 0.3, pressure_kpa: psiToKpa(10.2), gravity_g: 0.17, assumption: false, note: 'Same expected atmosphere as the Moon base.' },
  { key: 'mars_base', label: 'Mars base', x_o2: 0.3, pressure_kpa: psiToKpa(10.2), gravity_g: 0.38, assumption: true, note: 'Assumption: Moon-base values used; no Mars atmosphere specified.' },
  { key: 'spacesuit', label: 'Spacesuit', x_o2: 1, pressure_kpa: psiToKpa(4.3), gravity_g: null, assumption: false, note: '100% oxygen at 4.3 psi.' },
]
