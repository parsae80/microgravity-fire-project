import type { InvestigationId } from './types'

export interface InvestigationPreset {
  id: InvestigationId
  label: string
  description: string
  suggestedX: string[]
  suggestedY: string[]
  suggestedZ: string[]
  cautions?: string
}

/** NASA PSI catalog is a descriptive reference only, NEVER a data source here.
 * Reference: https://www.nasa.gov/physical-sciences-informatics-psi/psi-investigations-by-research-area/
 * Field suggestions are heuristic parsing aids, not assertions about any particular file.
 */
export const INVESTIGATIONS: InvestigationPreset[] = [
  { id: 'unspecified', label: 'Other / not specified', description: 'Use only columns in the uploaded file.', suggestedX: [], suggestedY: [], suggestedZ: [] },
  { id: 'acme_cfi_g', label: 'ACME / CFI-G (gas / inverse flame)', description: 'Gas-flame conditions and combustion observations.', suggestedX: ['x_o2', 'oxygen_mole_fraction', 'oxygen_pct'], suggestedY: ['pressure_kpa', 'chamber_pressure_kpa', 'pressure_psi'], suggestedZ: ['x_he', 'flow_rate', 'flow_cm_s'], cautions: 'CFI-G can supply oxygen through the burner. Burner-supplied oxygen must not be interpreted as ambient oxygen.' },
  { id: 'acme_bre', label: 'ACME / BRE', description: 'Gas-flame investigation.', suggestedX: ['x_o2', 'oxygen_mole_fraction'], suggestedY: ['pressure_kpa', 'pressure_psi'], suggestedZ: ['flow_cm_s'] },
  { id: 'acme_e_field', label: 'ACME / E-FIELD', description: 'Gas flames under applied electric fields.', suggestedX: ['electric_field', 'field_strength'], suggestedY: ['flame_height_mm', 'pressure_kpa'], suggestedZ: ['x_o2'] },
  { id: 'acme_s_flames', label: 'ACME / S-Flames', description: 'Spherical diffusion-flame experiments.', suggestedX: ['x_o2', 'oxygen_mole_fraction'], suggestedY: ['pressure_kpa'], suggestedZ: ['flow_cm_s'] },
  { id: 'flex', label: 'FLEX — droplet combustion', description: 'Droplet ignition, burning and extinction.', suggestedX: ['d0_mm', 'initial_diameter_mm'], suggestedY: ['k_mm2_s', 'burning_rate_mm2_s'], suggestedZ: ['x_o2'] },
  { id: 'flex_2', label: 'FLEX-2 — droplet combustion', description: 'Extended droplet combustion investigations.', suggestedX: ['d0_mm'], suggestedY: ['k_mm2_s'], suggestedZ: ['x_o2'] },
  { id: 'cfi', label: 'CFI — Cool Flames Investigation', description: 'Droplet cool-flame investigations.', suggestedX: ['x_o2', 'd0_mm'], suggestedY: ['pressure_kpa', 'k_mm2_s'], suggestedZ: ['x_he'] },
  { id: 'bass', label: 'BASS — solid-fuel flames', description: 'Solid-fuel burning and suppression in duct flows.', suggestedX: ['flow_cm_s', 'airflow_speed'], suggestedY: ['spread_rate_mm_s', 'flame_spread'], suggestedZ: ['x_o2'] },
  { id: 'bass_2', label: 'BASS-II — solid-fuel flames', description: 'Follow-up solid-fuel burning/suppression.', suggestedX: ['flow_cm_s'], suggestedY: ['spread_rate_mm_s'], suggestedZ: ['x_o2'] },
  { id: 'spice', label: 'SPICE — coflow flame', description: 'Smoke-point/coflow combustion.', suggestedX: ['flow_cm_s', 'fuel_flow'], suggestedY: ['flame_height_mm', 'smoke_point'], suggestedZ: ['x_o2'] },
  { id: 'slice', label: 'SLICE — gas flame', description: 'Structure and liftoff in combustion.', suggestedX: ['flow_cm_s', 'fuel_flow'], suggestedY: ['flame_height_mm', 'liftoff_height_mm'], suggestedZ: ['x_o2'] },
  { id: 'saffire_1', label: 'SAFFIRE-I — spacecraft-scale', description: 'Spacecraft-scale fire experiment.', suggestedX: ['flow_cm_s', 'airflow_speed'], suggestedY: ['spread_rate_mm_s', 'flame_spread'], suggestedZ: ['x_o2'] },
  { id: 'saffire_2', label: 'SAFFIRE-II — spacecraft-scale', description: 'Spacecraft-scale fire experiment.', suggestedX: ['flow_cm_s'], suggestedY: ['spread_rate_mm_s'], suggestedZ: ['x_o2'] },
  { id: 'saffire_3', label: 'SAFFIRE-III — spacecraft-scale', description: 'Spacecraft-scale fire experiment.', suggestedX: ['flow_cm_s'], suggestedY: ['spread_rate_mm_s'], suggestedZ: ['x_o2'] },
  { id: 'same', label: 'SAME — smoke detection', description: 'Smoke-aerosol measurement.', suggestedX: ['particle_size', 'time_s'], suggestedY: ['particle_concentration', 'smoke_density'], suggestedZ: [] },
  { id: 'same_r', label: 'SAME-R — smoke detection', description: 'Smoke-aerosol reflight.', suggestedX: ['particle_size', 'time_s'], suggestedY: ['particle_concentration'], suggestedZ: [] },
  { id: 'daft', label: 'DAFT — dust/aerosols', description: 'Dust and aerosol measurement feasibility.', suggestedX: ['time_s', 'particle_size'], suggestedY: ['particle_concentration'], suggestedZ: [] },
  { id: 'daft_2', label: 'DAFT-2 — dust/aerosols', description: 'Follow-up dust and aerosol tests.', suggestedX: ['time_s'], suggestedY: ['particle_concentration'], suggestedZ: [] },
]
