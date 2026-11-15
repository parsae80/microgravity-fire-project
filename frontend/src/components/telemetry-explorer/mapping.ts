import { INVESTIGATIONS } from './catalog'
import type { ChartChannelGroup, DataRow, FieldMapping, InvestigationId } from './types'

const FIELD_ALIASES: Partial<Record<keyof FieldMapping, string[]>> = {
  testId: ['test_id', 'experiment_id', 'test_number', 'experiment_number', 'run_id', 'testid', 'run', 'sample_id'],
  regime: ['regime', 'combustion_regime', 'flame_regime', 'flame_type', 'observed_regime', 'reported_regime'],
  time: ['time_s', 'time_ms', 'timestamp', 'elapsed_time_s', 'elapsed_time', 'time', 't_s', 'datetime', 'date_time'],
  fuel: ['fuel_name', 'fuel_type', 'fuel', 'material', 'sample_material'],
  source: ['source_ref', 'source_reference', 'source_url', 'source', 'citation'],
  doi: ['doi', 'psi_id', 'nasa_psi_id'],
  outcome: ['outcome', 'outcome_burned', 'outcome_extinguished', 'extinguished', 'burned'],
  oxygenLocation: ['oxygen_location', 'o2_location', 'oxygen_source'],
}

export function normalizeColumn(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
}

export function findColumn(columns: string[], aliases: string[]): string {
  for (const alias of aliases) {
    const match = columns.find(col => normalizeColumn(col) === normalizeColumn(alias))
    if (match) return match
  }
  return ''
}

export function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const str = String(value).trim()
  // Scientific notation is supported; avoid coercing percent signs and non-numeric strings.
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(str)) return null
  const n = Number(str)
  return Number.isFinite(n) ? n : null
}

export function numericColumns(columns: string[], rows: DataRow[]): string[] {
  const slice = rows.slice(0, 1500)
  return columns.filter(col => slice.some(row => asNumber(row[col]) !== null))
}

export function suggestMapping(columns: string[], rows: DataRow[], investigation: InvestigationId): FieldMapping {
  const preset = INVESTIGATIONS.find(item => item.id === investigation) || INVESTIGATIONS[0]
  const numerical = numericColumns(columns, rows)
  const idCol = findColumn(columns, FIELD_ALIASES.testId || [])
  const timeCol = findColumn(columns, FIELD_ALIASES.time || [])
  const candidates = numerical.filter(c => c !== idCol && c !== timeCol)
  const x = findColumn(candidates, preset.suggestedX) || candidates[0] || ''
  const y = findColumn(candidates.filter(c => c !== x), preset.suggestedY) || candidates.find(c => c !== x) || ''
  const z = findColumn(candidates.filter(c => c !== x && c !== y), preset.suggestedZ)
  const mapping: FieldMapping = {
    testId: findColumn(columns, FIELD_ALIASES.testId || []),
    time: findColumn(columns, FIELD_ALIASES.time || []),
    x, y, z,
    regime: findColumn(columns, FIELD_ALIASES.regime || []),
    fuel: findColumn(columns, FIELD_ALIASES.fuel || []),
    source: findColumn(columns, FIELD_ALIASES.source || []),
    doi: findColumn(columns, FIELD_ALIASES.doi || []),
    outcome: findColumn(columns, FIELD_ALIASES.outcome || []),
    oxygenLocation: findColumn(columns, FIELD_ALIASES.oxygenLocation || []),
  }
  return mapping
}

export function inferUnit(column: string): string {
  const n = normalizeColumn(column)
  if (/(_kpa|^kpa$)/.test(n)) return 'kPa'
  if (/(_psi|^psi$)/.test(n)) return 'psi'
  if (/(_atm|^atm$)/.test(n)) return 'atm'
  if (/(_mm2_s|_mm_2_s)/.test(n)) return 'mm²/s'
  if (/(_mm_s)/.test(n)) return 'mm/s'
  if (/(_cm_s)/.test(n)) return 'cm/s'
  if (/(_mm)/.test(n)) return 'mm'
  if (/(_degc|_celsius|_temp_c|_temperature_c|^tc\d*)/.test(n)) return '°C'
  if (/(_kelvin|_temp_k|_temperature_k)/.test(n)) return 'K'
  if (/(_percent|_pct|_percentage)/.test(n)) return '%'
  if (/^(x_o2|x_he|x_co2|x_n2|x_ar|x_xe)$/.test(n) || /_mole_fraction/.test(n)) return 'mole fraction'
  if (/(_ms|^time_ms)$/.test(n)) return 'ms'
  if (/(_s|^time_s|^t_s)$/.test(n)) return 's'
  return '' // Unknown; do not infer units from ambiguous column names.
}

export function classifyChannel(name: string): ChartChannelGroup {
  const n = normalizeColumn(name)
  if (/thermocouple|temperature|^tc\d|temp_|_temp|thermal|pyrometer/.test(n)) return 'thermal'
  if (/pressure|^p_kpa|^p_psi|transducer|^dp_|_pressure/.test(n)) return 'pressure'
  if (/oxygen|^o2|^x_o2|_o2|_oxygen/.test(n)) return 'oxygen'
  return 'other'
}

export function regimeColor(regime: string): string {
  const label = regime.toLowerCase().trim()
  if (label.includes('stable') && label.includes('cool')) return '#63b3ed'
  if (label.includes('oscillat') && label.includes('cool')) return '#a78bfa'
  if (label.includes('extinct')) return '#fb7185'
  if (label.includes('inverse')) return '#22d3ee'
  if (label.includes('normal') && label.includes('convect')) return '#f59e0b'
  return '#94a3b8'
}
