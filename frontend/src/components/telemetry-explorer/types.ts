export type DataRow = Record<string, string>

export interface UploadedTable {
  id: string
  filename: string
  columns: string[]
  rows: DataRow[]
  warnings: string[]
}

export type InvestigationId =
  | 'unspecified' | 'acme_cfi_g' | 'acme_bre' | 'acme_e_field' | 'acme_s_flames'
  | 'flex' | 'flex_2' | 'cfi' | 'bass' | 'bass_2' | 'spice' | 'slice'
  | 'saffire_1' | 'saffire_2' | 'saffire_3' | 'same' | 'same_r' | 'daft' | 'daft_2'

export type SemanticField =
  | 'testId' | 'x' | 'y' | 'z' | 'regime' | 'time' | 'fuel' | 'source'
  | 'doi' | 'outcome' | 'oxygenLocation'

export type FieldMapping = Record<SemanticField, string>

export interface VariableSelection {
  column: string
  unit: string
}

export interface ExperimentPoint {
  id: string
  displayId: string
  row: DataRow
  rowCount: number
  x: number
  y: number
  z: number | null
  regime: string
  warning?: string
}

export interface TimeSample {
  t: number
  values: Record<string, number>
  row: DataRow
}

export interface TelemetrySeries {
  samples: TimeSample[]
  isDateTime: boolean
  timeUnit: string
  channels: string[]
}

export interface AnomalyMarker {
  channel: string
  time: number
  value: number
  delta: number
  rate: number
  method: 'absolute_first_difference_per_time'
}

export type ChartChannelGroup = 'thermal' | 'pressure' | 'oxygen' | 'other'
