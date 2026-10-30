export type Family = 'droplet' | 'flow_duct' | 'gaseous' | 'spacecraft_scale' | 'detection'
export type ModelFamily = Exclude<Family, 'detection'>
export type SafetyFunction = 'prevention' | 'detection' | 'suppression'
export type CoverageFlag = 'inside' | 'extrapolation' | 'no_data'
export type Range = [number, number] | null

export interface Habitat {
  key: string
  label: string
  x_o2: number | null
  pressure_kpa: number | null
  gravity_g: number | null
  assumption: boolean
  note: string
}

export interface InvestigationSummary {
  investigation_id: string
  family: Family
  hardware: string
  platform: string | null
  fuel_phase: string | null
  safety_functions: SafetyFunction[]
  material_class: string
  oxygen_location: string | null
  objective: string | null
  notes: string
  source_refs: string[]
  n_tests: number
  usable_fraction: number | null
  ranges: { x_o2: Range; pressure_kpa: Range; flow_cm_s: Range }
  fuels: string[]
  varied_vars: string[]
  fixed_vars: string[]
}

export type ScoreKey = 'S_atm' | 'S_mat' | 'S_scale' | 'S_data' | 'S_func'
export type Weights = Record<ScoreKey, number>

export interface RankedInvestigation extends InvestigationSummary {
  score: number
  breakdown: Weights
  weights: Weights
  flags: string[]
}

export interface NearestTest {
  test_id: string
  investigation_id: string
  source_ref: string
  value?: number | null
  distance: number
}

export interface Coverage {
  flag: CoverageFlag
  distance: number | null
  out_of_range: string[]
  nearest: NearestTest[]
}

export interface TargetPrediction {
  target: string
  label: string
  kind: 'classification' | 'regression'
  units: string | null
  status: string
  message?: string
  alpha?: number
  n_rows?: number
  probability?: number
  prediction_set?: string[]
  value?: number
  interval?: [number, number]
  physics_baseline?: number | null
  coverage?: Coverage
  missing_inputs?: string[]
}

export interface GravityReference extends NearestTest {
  outcome_burned: number | null
  outcome_extinguished: number | null
  k_mm2_s: number | null
  spread_rate_mm_s: number | null
}

export interface GravityBounds {
  gravity_g: number
  habitat_label: string
  note: string
  emulation_reference: string
  normal_gravity_reference: GravityReference[]
}

export type InputValue = number | string | null
export type Inputs = Record<string, InputValue>

export interface PredictRequest {
  family: ModelFamily
  inputs: Inputs
  habitat: string | null
}

export interface PredictResponse {
  family: ModelFamily
  habitat: Habitat | null
  physics: Record<string, number | null>
  predictions: TargetPrediction[]
  gravity_bounds: GravityBounds | null
}

export interface EnvelopePoint {
  test_id: string
  investigation_id: string
  family: ModelFamily
  fuel_name: string | null
  x_o2: number
  pressure_kpa: number
  flow_cm_s: number | null
  gravity_g: number | null
  source_ref: string
  outcome: 'burned' | 'extinguished' | 'no sustained flame' |
}
