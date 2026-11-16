import { asNumber } from './mapping'
import type { AnomalyMarker, DataRow, ExperimentPoint, FieldMapping, TelemetrySeries, UploadedTable } from './types'

/** One marker per uploaded test ID. If ID is missing, a row is treated as one record. */
export function buildExperimentPoints(table: UploadedTable, mapping: FieldMapping): ExperimentPoint[] {
  if (!mapping.x || !mapping.y) return []
  const byId = new Map<string, { row: DataRow; n: number; pairs: Set<string>; regimes: Set<string>; i: number }>()
  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i]
    const testId = mapping.testId ? row[mapping.testId]?.trim() : ''
    // For records with blank IDs do not accidentally combine distinct experiments.
    const id = testId ? `test:${testId}` : `row:${i + 1}`
    const x = asNumber(row[mapping.x]); const y = asNumber(row[mapping.y])
    if (x === null || y === null) continue
    const pair = `${x}|${y}`
    const regime = mapping.regime ? row[mapping.regime]?.trim() : ''
    const group = byId.get(id)
    if (group) { group.n++; group.pairs.add(pair); if (regime) group.regimes.add(regime) }
    else byId.set(id, { row, n: 1, pairs: new Set([pair]), regimes: new Set(regime ? [regime] : []), i })
  }
  const points: ExperimentPoint[] = []
  for (const [id, item] of byId) {
    const row = item.row
    points.push({
      id,
      displayId: id.startsWith('test:') ? id.slice(5) : `Record ${item.i + 1} (no ID)`,
      row,
      rowCount: item.n,
      x: asNumber(row[mapping.x])!,
      y: asNumber(row[mapping.y])!,
      z: mapping.z ? asNumber(row[mapping.z]) : null,
      regime: item.regimes.size > 1 ? 'Unknown / Unclassified' : (item.regimes.values().next().value || 'Unknown / Unclassified'),
      warning: [
        item.pairs.size > 1 ? 'Multiple X/Y conditions occur under this ID; the first valid record is plotted. Split this ID into individual tests if needed.' : '',
        item.regimes.size > 1 ? 'Conflicting reported regimes occur under this ID; it is shown as unclassified.' : '',
      ].filter(Boolean).join(' ') || undefined,
    })
  }
  return points
}

/** Numeric time (as uploaded) or an unambiguous ISO date/time string. */
export function parseTime(value: string): { time: number; kind: 'number' | 'date' } | null {
  const n = asNumber(value)
  if (n !== null) return { time: n, kind: 'number' }
  const raw = value?.trim() || ''
  // Require an explicit timezone to avoid silently interpreting ambiguous local timestamps.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) return null
  const date = Date.parse(raw)
  return Number.isFinite(date) ? { time: date, kind: 'date' } : null
}

export function getTelemetrySeries(
  table: UploadedTable,
  selected: ExperimentPoint,
  conditionIdMapping: string,
  telemetryIdColumn: string,
  timeColumn: string,
  channels: string[],
  timeUnit = '',
): TelemetrySeries | null {
  if (!timeColumn || !channels.length) return null
  // To join across files, both sides must identify tests. Never match unnamed telemetry to an arbitrary test.
  const selectedTestId = selected.id.startsWith('test:') ? selected.id.slice(5) : null
  if (!selectedTestId || !conditionIdMapping || !telemetryIdColumn) return null
  const samples: TelemetrySeries['samples'] = []
  let dateRows = 0
  let numericRows = 0
  for (const row of table.rows) {
    if ((row[telemetryIdColumn] || '').trim() !== selectedTestId) continue
    const t = parseTime(row[timeColumn])
    if (!t) continue
    const values: Record<string, number> = {}
    for (const channel of channels) {
      const num = asNumber(row[channel])
      if (num !== null) values[channel] = num
    }
    if (Object.keys(values).length) {
      samples.push({ t: t.time, values, row })
      if (t.kind === 'date') dateRows++; else numericRows++
    }
  }
  // Mixed time formats cannot be plotted on one meaningful axis.
  if (!samples.length || (dateRows > 0 && numericRows > 0)) return null
  samples.sort((a, b) => a.t - b.t)
  return { samples, channels, isDateTime: dateRows > 0, timeUnit }
}

/** Consecutive finite points exceeding |dy/dt| > threshold.
 * Reports a detector event only, not a scientifically proven combustion instability.
 */
export function detectRateAnomalies(series: TelemetrySeries, channel: string, threshold: number): AnomalyMarker[] {
  if (!channel || !Number.isFinite(threshold) || threshold <= 0) return []
  const result: AnomalyMarker[] = []
  let prior: { t: number; value: number } | null = null
  for (const sample of series.samples) {
    const value = sample.values[channel]
    if (value === undefined) continue
    if (prior) {
      // For ISO timestamps the time delta is converted from ms to seconds.
      const dt = (sample.t - prior.t) / (series.isDateTime ? 1000 : 1)
      if (dt > 0) {
        const delta = value - prior.value
        const rate = Math.abs(delta / dt)
        if (rate > threshold) result.push({ channel, time: sample.t, value, delta, rate, method: 'absolute_first_difference_per_time' })
      }
    }
    prior = { t: sample.t, value }
  }
  return result
}

/** Plot-only min/max envelope downsampling, preserving actual recorded points.
 * Full-resolution data remains available to detection and evidence inspection.
 */
export function sampleChannelForPlot(series: TelemetrySeries, channel: string, maxPoints = 3500): { x: number[]; y: number[] } {
  const valid = series.samples.filter(s => s.values[channel] !== undefined)
  if (valid.length <= maxPoints) return { x: valid.map(s => s.t), y: valid.map(s => s.values[channel]) }
  const indices = new Set<number>([0, valid.length - 1])
  const bucketWidth = Math.ceil(valid.length / Math.max(1, Math.floor((maxPoints - 2) / 2)))
  for (let start = 1; start < valid.length - 1; start += bucketWidth) {
    const end = Math.min(start + bucketWidth, valid.length - 1)
    let minimum = start; let maximum = start
    for (let i = start + 1; i < end; i++) {
      if (valid[i].values[channel] < valid[minimum].values[channel]) minimum = i
      if (valid[i].values[channel] > valid[maximum].values[channel]) maximum = i
    }
    indices.add(minimum); indices.add(maximum)
  }
  const picked = Array.from(indices).sort((a, b) => a - b)
  return { x: picked.map(i => valid[i].t), y: picked.map(i => valid[i].values[channel]) }
}
