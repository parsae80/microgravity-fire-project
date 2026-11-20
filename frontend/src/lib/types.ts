export type Family = 'droplet' | 'flow_duct' | 'gaseous' | 'spacecraft_scale' | 'detection'
/** Model hardware families; 'oxygen_fed' = CFI-G inverse flames (O2 from the burner into fuel gas), a model-only family. */
export type ModelFamily = Exclude<Family, 'detection'> | 'oxygen_fed'
export type SafetyFunction = 'prevention' | 'detection' | 'suppression'
export type CoverageFlag = 'inside' | 'inside_box' | 'extrapolation' | 'no_data'
export type Range = [number, number] | null

export interface Habitat {
  key: string
  label: string
  x_o2: number | null
  pressure_kpa: number | null
  gravity_g: number | null
  /** Operating band when the habitat atmosphere is a range (exploration habitats: 30–34% O₂ at 8.2–10.2 psia). */
  x_o2_range?: [number, number] | null
  pressure_range_kpa?: [number, number] | null
  assumption: boolean
  note: string
}

export interface DocumentedAtmosphere {
  x_o2: [number, number | null]
  pressure_kpa: number | null
  pressure_kpa_range?: [number, number] | null
  pressure: string
  note: string
  sources: string[]
}

export interface InvestigationSummary {
  investigation_id: string
  /** Test atmosphere stated in mission documents when the PSI table does not record it per test. */
  documented_atmosphere?: DocumentedAtmosphere | null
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
  ranges: { x_o2: Range; pressure_kpa: Range; flow_cm_s: Range; burner_x_o2?: Range }
  fuels: string[]
  varied_vars: string[]
  fixed_vars: string[]
  // Optional sourced fields. The UI displays "not provided" when absent.
  title?: string
  psi_id?: string | null
  doi?: string | null
  /** Summary rows (test days, sessions, condition ranges) loaded for this investigation; not tests. */
  n_summary_records?: number
  /** From the loaded tests: conditions that changed between tests, and those that stayed constant (with value). */
  measured_variation?: { varied: string[]; fixed: string[] } | null
  /** Official PSI page text and publication list (from the downloaded i_Investigation.txt). */
  /** Use on Earth, condensed from the PSI page's research-impact text. */
  earth_use?: string | null
  psi_page?: {
    objective: string | null
    approach: string | null
    hypothesis: string | null
    research_impacts: string | null
    keywords: string[]
    publications: { title: string; authors: string; doi: string | null; url: string | null }[]
    start_date: string | null
    end_date: string | null
  } | null
  summary_record_types?: string[]
  /** archived = flown (data may be in PSI); current/future = no PSI data yet. */
  status?: 'archived' | 'current' | 'future'
  gravity?: string
  /** Planned/documented test ranges from NASA fact sheets, not measured values. */
  design_conditions?: string | null
  sample_shape?: string | null
  sample_size_mm?: number | null
  sensors?: string[]
  measurement_types?: string[]
}

export type RelevanceFactor = 'applicability' | 'credibility' | 'decision'
export type RelevancePart = 'atmosphere' | 'airflow' | 'material' | 'conditions' | 'record_quality' | 'model_coverage' | 'flammability_boundary' | 'objective_match'

export interface RankedInvestigation extends InvestigationSummary {
  score: number
  grade: 'strong' | 'partial' | 'indirect'
  grade_label: string
  breakdown: Record<RelevanceFactor, number>
  parts: Record<RelevancePart, number>
  reasons: Record<RelevanceFactor, string>
  gaps: string[]
  model_id?: string | null
  n_conditions?: number
  habitat_flow?: { buoyant_cm_s: number; ventilation_cm_s: number }
  flags: string[]
  record_level?: 'test' | 'test_day' | 'condition_summary' | null
  n_tests_near_habitat?: number
  atmosphere_basis?: 'measured' | 'documented' | null
  evidence_level?: 'measured_tests' | 'day_level_records' | 'summary_records' | 'metadata_only'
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
  /** 'microgravity_bound': a Moon/Mars/rover habitat predicted at 0 g with the same atmosphere. */
  basis?: 'microgravity_bound'
  /** True when the inputs are outside the model's training data: shown, but with a caution and no interval. */
  extrapolated?: boolean
  /** Served although validation was weak (few tests); data_note explains. */
  low_data?: boolean
  data_note?: string
  /** Training range of each model input, [min, max] in backend units. */
  ranges?: Record<string, [number, number]>
  bound_note?: string
  requested_gravity_g?: number | null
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
  regime?: string
  partial_gravity?: boolean
  one_g_evidence?: string | null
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
  outcome: 'burned' | 'extinguished' | 'no sustained flame' | 'no outcome data'
}

export interface GapCell {
  x0: number
  x1: number
  p0: number
  p1: number
  x_center: number
  p_center: number
  relevance: number
  nearest_habitat: string
}

export interface EnvelopeResponse {
  points: EnvelopePoint[]
  burner_points: EnvelopePoint[]
  habitats: Habitat[]
  isolines: { p_o2_kpa: number; x: number[]; pressure_kpa: number[] }[]
  gaps: GapCell[]
  recommendations: GapCell[]
  n_microgravity_ambient_tests: number
}

export interface CompareResponse {
  status: 'controlled' | 'confounded' | 'replicates' | 'invalid'
  message: string
  differing: string[]
  rows: Record<string, string | number | null>[]
}

/** /api/model-card: one entry per model spec (backend/models/store.py). */
export interface ModelCardEntry {
  spec: { id: string; label: string; family: ModelFamily; kind: 'classification' | 'regression'; target: string; units: string | null }
  /** trained = served; insufficient_skill = trained but failed grouped cross-validation, not served. */
  status: 'trained' | 'insufficient_skill' | 'not_trained' | string
  n_rows: number | null
  cross_validation: {
    scheme: string; n_sessions: number; passed: boolean; rule: string
    roc_auc?: number | null; mae?: number; baseline_mae?: number
  } | null
  metrics: { grouped_holdout?: Record<string, number | null> } | null
  chosen_variant: string | null
  limitations: string[]
}

/** /api/provenance: audit log of CSV ingestion (backend/data/loader.py). */
export interface ProvenanceEntry {
  source_file: string
  action: string
  detail: string
  affected_rows: number
}
export interface ProvenanceResponse {
  status: 'loaded' | 'no_data'
  loaded_rows: number
  source_files: string[]
  actions: ProvenanceEntry[]
  note: string
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

// Mirrors ai_engine/schemas/agent.py and ai_engine/schemas/evidence.py (POST /api/agent).
export interface AgentRequest {
  question: string
  conversation_id?: string | null
  history?: ChatTurn[]
  metadata_filters?: Record<string, unknown> | null
}

export interface EvidenceRecord {
  text: string
  source_id: string
  source_title: string
  section: string | null
  score: number | null
  provenance: Record<string, string>
  is_mock: boolean
}

export interface VerificationResult {
  passed: boolean
  status: string
  checked_claims: number
  unsupported_claims: string[]
  notes: string[]
}

export interface ToolEvent {
  tool: string
  status: string
  input: Record<string, unknown>
  output: Record<string, unknown>
  error: string | null
}

export interface AgentResponse {
  conversation_id: string
  answer: string
  intent: string
  evidence: EvidenceRecord[]
  verification: VerificationResult
  tool_events: ToolEvent[]
  errors: string[]
  metadata: Record<string, unknown>
}

/** Events sent by POST /api/agent/stream (server-sent events, one JSON object per `data:` line). */
export type AgentStreamEvent =
  | { event: 'usage'; used: number; limit: number; remaining: number }
  | { event: 'route'; conversation_id: string; intent: string; selected_tools: string[] }
  | { event: 'tool_start'; id?: string; tool: string; input: Record<string, unknown> }
  | { event: 'tool_end'; id?: string; tool: string; summary?: string; output: unknown }
  | { event: 'token'; text: string }
  | { event: 'final'; response: AgentResponse }
  | { event: 'error'; conversation_id?: string; error: string }

export interface TelemetryResponse {
  investigation_id: string
  test_id: string
  source_ref: string
  material_name: string
  events: Record<string, number | null>
  summary: string
  relative_severity: { label: string; score: number | null; note: string }
  figure: { data: unknown[]; layout: Record<string, unknown> } | null
}

/** /api/safety-evidence: measured PSI evidence for the Fire-safety insights page. */
export interface CoverageEvidence {
  points: { group: string; investigation_id: string; o2_pct: number; psi: number; n_tests: number }[]
  n_tests: number
  by_group: Record<string, number>
  markers: { label: string; o2_pct: number; psi: number; source: string }[]
  near_moon: { investigation_id: string; group: string; n_tests: number; o2_pct_range: [number, number]; psi_range: [number, number] }[]
  near_moon_definition: string
  reading: string
  sources: EvidenceSource[]
}
export interface EvidenceSource {
  investigation_id: string
  psi_id: string | null
  doi_url: string | null
}
export interface SafetyEvidence {
  status: 'ok' | 'no_data'
  coverage?: CoverageEvidence
  suppression?: {
    flex_trends?: { agent: string; o2_pct: number; k_median: number | null; n_k: number; fuel_left_median: number | null; n_left: number }[]
    flex_map?: { test_id: string; agent: string; fuel: string; o2_pct: number; diluent_pct: number; end: string; pressure_kpa: number | null }[]
    flex_extinction_by_oxygen: { agent: string; o2_pct: number; n_known: number; n_extinguished: number; share: number; few_tests: boolean }[]
    flex_counts: { tests: number; known_outcome: number; by_agent: Record<string, number> }
    cfig_self_extinguished: { tests: number; n_yes: number; o2_pct_range: [number, number] }
    reading: string
    limits: string[]
    sources: EvidenceSource[]
  }
  prevention?: {
    solid_tests_by_oxygen: { investigation_id: string; test_id: string; material: string; o2_pct: number; outcome: string }[]
    max_solid_o2_pct: number | null
    bre_days: number
    bre_flames_ignited: number
    bre_o2_pct_range: [number, number] | null
    bass2_spread_vs_flow: { test_id: string; thickness_mm: number | null; width_mm: number | null; flow_cm_s: number; spread_rate_mm_s: number; o2_pct: number | null }[]
    bass2_fabric_outcomes: { test_id: string; o2_pct: number | null; flow_start_cm_s: number | null; flow_end_cm_s: number | null; outcome: string; result_as_reported: string | null }[]
    bass2_report: string
    gas_flame_o2_pct_range: [number, number] | null
    saffire_tests: { test_id: string; material: string; thickness_mm: number | null; flow_cm_s: number | null; flow_direction: string | null; o2_pct: number | null; burned: boolean | null; spread_rate_mm_s: number | null }[]
    flammability_limits?: {
      rows: { experiment: string; subject: string; condition: string; observed: string; kind: string; n_tests: number; investigation_id: string; source: string | null }[]
      headline?: { gas_kept_o2_pct: [number, number] | null; quench_flow_cm_s: [number, number] | null }
      reading: string; limits: string[]; sources: EvidenceSource[]
    }
    efield?: {
      test_days: number; flames_ignited: number; fuels: string[]
      buoyant_velocity: { label: string; gravity_g: number; velocity_m_s: number }[]
      ion_wind_m_s: number; effects: string[]; reading: string; limits: string[]
      documents: { label: string; url: string }[]; sources: EvidenceSource[]
    }
    bre?: {
      test_days: number; flames_ignited: number; fuels: string[]; burner_diameters_mm: number[]; fuel_percent_in_bottle: number[]
      o2_levels: { o2_pct: number; test_days: number }[]
      days_only_21: number; flames_only_21: number; days_elevated: number; flames_elevated: number
      properties: { property: string; role: string }[]
      reading: string; implication: string; limits: string[]
      documents: { label: string; url: string }[]; sources: EvidenceSource[]
    }
    gravity_bounds?: {
      pairs: { test_id: string; material: string; thickness_mm: number | null; flow_cm_s: number | null; flow_direction: string | null; o2_pct: number | null
        sample_length_cm: number | null; ug_burn_as_reported: string | null; one_g_burn_as_reported: string | null; one_g_spread_as_reported: string | null
        ug_burned_pct: number | null; one_g_burned_pct: number | null }[]
      n_paired: number; n_one_g_at_least_ug: number; n_ug_longer: number
      reading: string; limits: string[]; sources: EvidenceSource[]
    }
    reading: string
    limits: string[]
    sources: EvidenceSource[]
  }
  detection?: {
    samer_test_matrix: { materials: string[]; conditions: string[]; counts: number[][] }
    samer_counts: { tests: number; aging_measurements: number; flow_cm_s_range: [number, number] }
    size_factors?: {
      factors: { factor: string; low: number; high: number; basis: string; note: string }[]
      reading: string; implication: string; source: { label: string; url: string }
    }
    smoke_points?: {
      rows: { fuel: string; burner_mm: number[]; coflow_cm_s: number[]; smoke_point_mm: number[]; fuel_flow_mg_s: number[]; n: number }[]
      total: number; source: { label: string; url: string }; reading: string; implication: string; limits: string[]
    }
    spice_points?: { test_id: string; fuel: string; coflow_cm_s: number; fuel_flow_mg_s: number; nozzle_mm: number | null }[]
    samer_points?: { test_id: string; material: string; flow_cm_s: number; aging_s: number; aged: boolean; heating: string | null }[]
    particle_sizes?: {
      rows: { material: string; state: string; geometric_mean_um: number | null; count_mean_um: number | null
        avg_mass_diameter_um: number | null; sigma_g: number | null; study: string }[]
      sources: { label: string; url: string }[]
      reading: string
    }
    reading: string
    limits: string[]
    sources: EvidenceSource[]
  }
}

/** /api/datasets: a cleaned NASA PSI test table the Data Lab can load. */
export interface DatasetInfo {
  file: string
  investigation_id: string | null
  investigation_ids: string[]
  title: string | null
  psi_id: string | null
  doi: string | null
  n_rows: number
  n_columns: number
  record_types: Record<string, number>
}

/** /api/model-data: the exact training set of one model target, downloadable as CSV. */
export interface ModelDataInfo {
  id: string
  label: string
  family: string
  kind: 'classification' | 'regression'
  target: string
  features: string[]
  n_rows: number
  n_sessions: number
  investigations: string[]
  units: Record<string, string>
  status: 'trained' | 'low_confidence' | 'insufficient_skill' | 'not_trained'
  /** passed: served and validated; borderline: served but the final holdout is below the rule; withheld: not served. */
  reliability: 'passed' | 'borderline' | 'withheld'
  cross_validation: { scheme?: string; n_sessions?: number; roc_auc?: number | null; mae?: number; baseline_mae?: number; passed?: boolean; rule?: string }
  holdout: { test_n?: number; test_accuracy?: number; test_roc_auc?: number | null; test_mae?: number; baseline_mae?: number }
  limitations: string[]
}
