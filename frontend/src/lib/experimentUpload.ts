/** All parsing is local to the browser; no uploaded measurements are sent to NASA or our API. */
export type Cell = string | number | boolean | null
export type DataRow = Record<string, Cell>
export type InvestigationType = 'ACME-CFI-G' | 'ACME-BRE' | 'ACME-E-FIELD' | 'FLEX' | 'FLEX-2' | 'CFI' | 'BASS' | 'BASS-II' | 'SPICE' | 'SLICE' | 'Saffire-I' | 'Saffire-II' | 'Saffire-III' | 'SAME' | 'SAME-R' | 'DAFT' | 'DAFT-2' | 'SoFIE' | 'SoFIE-GEL' | 'Saffire-IV' | 'Saffire-V' | 'Saffire-VI' | 'BASS-M' | 'ACME-CLD' | 'ACME-s-Flame' | 'ACME-Flame-Design' | 'Other / unknown'
export const INVESTIGATIONS: InvestigationType[] = ['ACME-CFI-G','ACME-BRE','ACME-E-FIELD','FLEX','FLEX-2','CFI','BASS','BASS-II','SPICE','SLICE','Saffire-I','Saffire-II','Saffire-III','SAME','SAME-R','DAFT','DAFT-2','SoFIE','SoFIE-GEL','Saffire-IV','Saffire-V','Saffire-VI','BASS-M','ACME-CLD','ACME-s-Flame','ACME-Flame-Design','Other / unknown']
/** A scientific curve extracted from one actual time/value column pair.
 * Paired channels are never resampled, merged, or assumed to share timestamps.
 */
export interface RecordedSeries {
  id: string
  label: string
  metric: string
  unit: string
  origin: 'simulation' | 'recorded_unlabelled'
  /** Only the simulation label is explicitly provided in a source heading. */
  originEvidence: 'heading' | 'absence_of_simulation_heading'
  condition: string | null
  sourceColumns: [number, number]
  points: { time: number; value: number }[]
}
export interface ParsedData {
  columns: string[]
  rows: DataRow[]
  filename: string
  /** Present only for side-by-side time/value series such as the PSI-117 CSV. */
  series?: RecordedSeries[]
  layout?: 'test_table' | 'paired_series'
}
export interface Mapping { experiment: string; time: string; x: string; y: string; z: string; regime: string; source: string; fuel: string }
export const EMPTY_MAPPING: Mapping = { experiment:'',time:'',x:'',y:'',z:'',regime:'',source:'',fuel:'' }
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_ROWS = 40000

/** Detect side-by-side paired columns with repeated `time` headers. This is structural
 * detection, not a NASA experiment registry or a guess about the measured physics.
 */
function isTimeHeader(value: string): boolean {
  return /^(time(?:\s*\(\s*(?:s|sec|seconds)\s*\))?|elapsed[ _-]*time|timestamp|t[ _-]*s)$/i.test(value.trim())
}
function metricForHeader(value: string, context: string): { metric: string; unit: string } {
  const h = value.toLowerCase()
  const nearby = context.toLowerCase()
  // Trust the immediate value column before nearby (possibly different) series headers.
  if (/flame.*diameter|dflame|\bdf\s*\(/i.test(h)) return { metric: 'Flame diameter', unit: 'mm' }
  if (/t[_ ]?max|maximum.*temp/i.test(h)) return { metric: 'Maximum temperature', unit: 'K' }
  if (/radiance|\bq\s*\(\s*w\s*\)/i.test(h) || /radiance/i.test(nearby)) return { metric: 'Radiance', unit: 'W' }
  const unit = value.match(/\(([^)]+)\)/)?.[1]?.trim() ?? ''
  return { metric: value.trim(), unit }
}
function parsePairedSeries(table: string[][], filename: string): ParsedData | null {
  if (table.length < 3) return null
  const headers = table[0].map((h) => h.trim())
  const pairs: [number, number][] = []
  for (let i = 0; i < headers.length - 1; i++) {
    if (isTimeHeader(headers[i]) && headers[i + 1] && !isTimeHeader(headers[i + 1])) {
      const timeCol = i, valueCol = i + 1
      const samples = table.slice(1).filter((r) => num(asCell(r[timeCol])) !== null && num(asCell(r[valueCol])) !== null)
      if (samples.length >= 2) pairs.push([timeCol, valueCol])
    }
  }
  // Do not silently reinterpret ordinary malformed files as time series.
  if (pairs.length < 2) return null
  const series: RecordedSeries[] = pairs.map(([timeCol, valueCol], index) => {
    const contextColumns = Array.from({length: Math.min(4, timeCol + 1)}, (_, j) => timeCol - j)
    const context = contextColumns.flatMap((col) => [headers[col], table[1]?.[col] ?? '', table[2]?.[col] ?? '']).join(' ')
    const explicitSimulation = headers.slice(Math.max(0, timeCol - 2), timeCol + 1).some((h) => /simulation/i.test(h))
    const {metric,unit} = metricForHeader(headers[valueCol], context)
    // Condition is read from the nearby original table cells, not inferred from axis values.
    const pressureMatch = context.match(/\b(?:\d+(?:\.\d+)?)\s*atm\b/i)
    const condition = pressureMatch ? pressureMatch[0].replace(/\s+/g, ' ') : null
    const origin = explicitSimulation ? 'simulation' : 'recorded_unlabelled'
    const points = table.slice(1).map((row) => ({time:num(asCell(row[timeCol])),value:num(asCell(row[valueCol]))}))
      .filter((point): point is {time:number;value:number} => point.time !== null && point.value !== null)
      .sort((a,b) => a.time - b.time)
    return {
      id: `series-${index+1}`, label: `${metric}${condition ? ` · ${condition}` : ''} · ${origin === 'simulation' ? 'Simulation' : 'Recorded (unlabelled)'}`,
      metric,unit,origin, originEvidence: explicitSimulation ? 'heading' : 'absence_of_simulation_heading',
      condition,sourceColumns:[timeCol,valueCol],points,
    }
  })
  const rows: DataRow[] = series.flatMap((item) => item.points.map(({time,value}) => ({
    series_id:item.id, time_s:time, value, metric:item.metric, origin:item.origin,
    pressure_label:item.condition,
  })))
  if (rows.length > MAX_ROWS) throw new Error(`Detected ${rows.length.toLocaleString()} paired samples (limit ${MAX_ROWS.toLocaleString()}). Split the file rather than discarding measurements.`)
  return {
    filename, layout:'paired_series',series,
    columns:['series_id','time_s','value','metric','origin','pressure_label'],rows,
  }
}

function readDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') inQuotes = false
      else cell += c
    } else {
      if (c === '"' && cell.length === 0) inQuotes = true
      else if (c === delimiter) { row.push(cell); cell = '' }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i+1] === '\n') i++
        row.push(cell); cell = ''
        if (row.some((v) => v.trim() !== '')) rows.push(row)
        if (rows.length > MAX_ROWS + 1) throw new Error(`File exceeds ${MAX_ROWS.toLocaleString()} data rows. Split the file before analysis; no rows were silently dropped.`)
        row = []
      } else cell += c
    }
  }
  if (inQuotes) throw new Error('Malformed file: unterminated quoted field.')
  if (cell.length || row.length) { row.push(cell); if (row.some((v) => v.trim() !== '')) rows.push(row) }
  return rows
}

function asCell(raw: unknown): Cell {
  if (raw == null) return null
  if (typeof raw === 'boolean' || typeof raw === 'number') return raw
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw.toISOString()
  if (typeof raw === 'string') return raw.trim() === '' ? null : raw.trim()
  // Nested objects are not telemetry fields; preserve as explicit JSON text instead.
  return JSON.stringify(raw)
}

export function parseUserData(text: string, filename: string): ParsedData {
  const cleaned = text.replace(/^\uFEFF/, '')
  const extension = filename.split('.').pop()?.toLowerCase()
  let columns: string[] = [], rows: DataRow[] = []
  if (extension === 'json') {
    const parsed: unknown = JSON.parse(cleaned)
    const values = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' && 'rows' in parsed ? (parsed as {rows: unknown}).rows : null)
    if (!Array.isArray(values) || !values.every((v) => v && typeof v === 'object' && !Array.isArray(v))) throw new Error('JSON must contain an array of row objects or {"rows": [...]}')
    if (values.length > MAX_ROWS) throw new Error(`File exceeds ${MAX_ROWS} rows; split it before analysis.`)
    columns = Array.from(new Set(values.flatMap((v) => Object.keys(v))))
    rows = values.map((v: Record<string, unknown>) => Object.fromEntries(columns.map((k) => [k, asCell(v[k])])) as DataRow)
  } else if (extension === 'csv' || extension === 'tsv') {
    const table = readDelimited(cleaned, extension === 'tsv' ? '\t' : ',')
    if (!table.length) throw new Error('File is empty.')
    columns = table[0].map((v) => v.trim())
    if (columns.some((v) => !v) || new Set(columns).size !== columns.length) {
      const paired = parsePairedSeries(table, filename)
      if (paired) return paired
      throw new Error('Column headers must be unique and non-empty, unless the file contains recognizable side-by-side time/value series.')
    }
    rows = table.slice(1).map((line) => Object.fromEntries(columns.map((name,i) => [name,asCell(line[i] ?? null)])) as DataRow)
  } else throw new Error('Upload a .csv, .tsv, or .json file.')
  if (!rows.length) throw new Error('No experimental rows found in the uploaded file.')
  if (!columns.length) throw new Error('No columns were found in the uploaded file.')
  return { columns, rows, filename, layout:'test_table' }
}

export function num(value: Cell | undefined): number | null {
  if (value == null || typeof value === 'boolean' || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

export function numericColumns(data: ParsedData): string[] {
  return data.columns.filter((column) => {
    let count = 0
    for (const row of data.rows.slice(0, 500)) if (num(row[column]) !== null) count++
    return count >= 1
  })
}

function match(columns: string[], patterns: RegExp[]): string {
  return columns.find((column) => patterns.some((re) => re.test(column.trim().toLowerCase()))) ?? ''
}

export function inferMapping(data: ParsedData, kind: InvestigationType): Mapping {
  const all = data.columns, numeric = numericColumns(data)
  const experiment = match(all, [/^test[_ -]?id$/, /^experiment[_ -]?id$/, /^run[_ -]?id$/, /^test_number$/, /^test$/])
  const time = match(numeric, [/^time[_ -]?(s|sec|seconds)?$/, /^time\s*\(\s*(s|sec|seconds)\s*\)$/, /^elapsed[_ -]?time/, /^timestamp$/, /^t_s$/])
  const regime = match(all, [/^regime/, /^flame[_ -]?type$/, /^combustion[_ -]?regime$/])
  const source = match(all, [/^source[_ -]?ref$/, /^doi$/, /^psi[_ -]?id$/, /^source_url$/])
  const fuel = match(all, [/^fuel/, /^material[_ -]?name$/, /^sample[_ -]?material$/])
  const o2 = match(numeric, [/^x[_ -]?o2$/, /^x\s*o2\s*(before|after)/, /^oxygen[_ -]?(fraction|percent|pct|mole)/, /^o2[_ -]?(percent|fraction|pct)/])
  const pressure = match(numeric, [/^pressure/, /^chamber[_ -]?pressure/, /^approx\s*p\s*\(/, /^p[_ -]?kpa$/, /^p[_ -]?psi$/])
  const flow = match(numeric, [/^flow[_ -]?(cm|speed|rate|velocity)/, /^air[_ -]?(flow|velocity)/])
  const spread = match(numeric, [/^spread[_ -]?rate/, /^flame[_ -]?spread/])
  const diameter = match(numeric, [/^d0[_ -]?mm$/, /^diameter/, /^droplet[_ -]?diameter/])
  const temperature = match(numeric, [/^temperature/, /^temp[_ -]?/, /^thermocouple/, /^tc[_ -]?/])
  const inert = match(numeric, [/^x[_ -]?he$/, /^helium/, /^x[_ -]?co2$/])
  const gas = kind.startsWith('ACME')
  const duct = ['BASS','BASS-II','SPICE','SLICE'].includes(kind)
  const drop = ['FLEX','FLEX-2','CFI'].includes(kind)
  const suggestedX = duct ? flow : drop ? diameter : gas ? o2 : o2 || flow || diameter
  const suggestedY = duct ? spread : gas ? pressure : drop ? temperature : pressure || temperature || spread
  const x = suggestedX || numeric.find((c) => c !== time) || ''
  const y = suggestedY && suggestedY !== x ? suggestedY : numeric.find((c) => c !== time && c !== x) || ''
  const z = inert && inert !== x && inert !== y ? inert : ''
  return { experiment, time, x, y, z, regime, source, fuel }
}

export interface PlotRecord { id: string; label: string; x: number; y: number; z: number | null; regime: string; rows: DataRow[]; primary: DataRow; source: string | null }
export function plotRecords(data: ParsedData, mapping: Mapping): { records: PlotRecord[]; omitted: number; grouped: boolean } {
  if (!mapping.x || !mapping.y) return { records: [], omitted: data.rows.length, grouped: false }
  // Time samples are grouped by an explicitly mapped test ID. Otherwise each row is an independent point.
  const grouped = !!mapping.time
  const bins = new Map<string, DataRow[]>()
  data.rows.forEach((row, i) => {
    const claimed = mapping.experiment ? row[mapping.experiment] : null
    const id = grouped ? (claimed != null ? String(claimed) : 'uploaded-session (test ID not supplied)') : `row-${i+1}`
    if (!bins.has(id)) bins.set(id, [])
    bins.get(id)!.push(row)
  })
  const records: PlotRecord[] = []
  let omitted = 0
  bins.forEach((values, id) => {
    // Use one recorded row; do not average unverified changing conditions.
    const primary = values.find((r) => num(r[mapping.x]) != null && num(r[mapping.y]) != null)
    if (!primary) { omitted += values.length; return }
    const x = num(primary[mapping.x])!, y = num(primary[mapping.y])!
    const regimeValue = mapping.regime ? primary[mapping.regime] : null
    const sourceValue = mapping.source ? primary[mapping.source] : null
    const testId = mapping.experiment ? primary[mapping.experiment] : null
    records.push({ id, label: testId == null ? `${id} (local record)` : String(testId), x, y,
      z: mapping.z ? num(primary[mapping.z]) : null,
      regime: regimeValue == null ? 'Unknown / Unclassified' : String(regimeValue),
      rows: values, primary, source: sourceValue == null ? null : String(sourceValue) })
  })
  return {records,omitted,grouped}
}

export function telemetryGroups(columns: string[], mapping: Mapping): { title: string; columns: string[] }[] {
  const excluded = new Set([mapping.experiment, mapping.time, mapping.regime, mapping.source, mapping.fuel, ''])
  const groups = [
    { title:'Thermal sensors', re:/temp|thermo|\btc[_-]|thermal|heat[_-]?flux/i },
    { title:'Pressure channels', re:/pressure|transduc|\bp[_-]?(kpa|psi)/i },
    { title:'Oxygen / gas channels', re:/oxygen|\bo2\b|x[_-]?o2|x[_-]?co2|co2|helium|x[_-]?he/i },
    { title:'Other recorded channels', re:/.*/ },
  ]
  const seen = new Set<string>()
  return groups.map((group) => {
    const matching = columns.filter((c) => !excluded.has(c) && !seen.has(c) && group.re.test(c))
    matching.forEach((c)=>seen.add(c))
    return {title:group.title,columns:matching}
  }).filter((g)=>g.columns.length>0)
}

export interface DetectedEvent { index: number; before: number; after: number; delta: number; time: number }
/** Absolute step-change only. This is a *candidate anomaly*, not a combustion regime classification. */
export function detectStepChanges(rows: DataRow[], timeColumn: string, channel: string, threshold: number): DetectedEvent[] {
  if (!Number.isFinite(threshold) || threshold <= 0 || !timeColumn || !channel) return []
  const sorted = rows.map((r,i)=>({r,i,t:num(r[timeColumn])})).filter((v): v is {r:DataRow;i:number;t:number}=>v.t!==null).sort((a,b)=>a.t-b.t)
  const events: DetectedEvent[] = []
  for(let i=1;i<sorted.length;i++) {
    const before=num(sorted[i-1].r[channel]),after=num(sorted[i].r[channel])
    if (before === null || after === null) continue
    const delta=after-before
    if (Math.abs(delta)>=threshold) events.push({index:sorted[i].i,before,after,delta,time:sorted[i].t})
  }
  return events
}

/** A worksheet is user-uploaded. It is never a NASA-hosted or verified experiment table. */
export function suggestHeaderRow(grid: unknown[][]): number {
  let best = 1, bestScore = -Infinity
  for (let i = 0; i < Math.min(grid.length - 1, 30); i++) {
    const cells = (grid[i] ?? []).map((value) => value == null ? '' : String(value).trim())
    const populated = cells.filter(Boolean)
    if (populated.length < 2) continue
    const hasSeriesHeaders = cells.filter(isTimeHeader).length >= 2
    if (new Set(populated).size !== populated.length && !hasSeriesHeaders) continue
    const textCount = populated.filter((cell) => Number.isNaN(Number(cell))).length
    if (textCount < 2) continue
    const subsequent = grid.slice(i + 1, i + 4)
    const numericEvidence = subsequent.reduce((score, row) => score + (row ?? []).filter((cell) => typeof cell === 'number' && Number.isFinite(cell) || typeof cell === 'string' && cell.trim() !== '' && Number.isFinite(Number(cell))).length, 0)
    const score = populated.length * 2 + textCount + numericEvidence - (i * 0.12)
    if (score > bestScore) { bestScore = score; best = i + 1 }
  }
  return best
}

/** Convert a selected spreadsheet sheet to the same local tabular contract as CSV.
 * Header row is 1-based; users can correct it when a NASA workbook contains introductory rows.
 */
export function parseSpreadsheetGrid(grid: unknown[][], filename: string, headerRow = 1): ParsedData {
  if (!Number.isInteger(headerRow) || headerRow < 1 || headerRow > grid.length) throw new Error('Choose a valid header row number.')
  const rawHeaders = grid[headerRow - 1] ?? []
  const headerCells = rawHeaders.map((value) => value == null ? '' : String(value).trim())
  // XLSX readers may pad each row to the workbook's widest row. Ignore trailing empty headers.
  const lastNamedColumn = headerCells.findLastIndex((name) => name.length > 0)
  const columns = headerCells.slice(0, lastNamedColumn + 1)
  if (columns.length < 2 || columns.some((value) => value === '') || new Set(columns).size !== columns.length) {
    const paired = parsePairedSeries(grid.slice(headerRow - 1).map((row) => row.map((value) => value == null ? '' : String(value))), filename)
    if (paired) return paired
    throw new Error('The selected header row needs unique, non-empty column names or recognizable paired time/value series. Choose another header row.')
  }
  const rawRows = grid.slice(headerRow).filter((row) => Array.isArray(row) && row.some((value) => value != null && String(value).trim() !== ''))
  if (rawRows.length > MAX_ROWS) throw new Error(`Worksheet exceeds ${MAX_ROWS.toLocaleString()} rows. Split it first.`)
  if (!rawRows.length) throw new Error('No data rows were found below the selected header.')
  const rows = rawRows.map((row) => Object.fromEntries(columns.map((column, index) => [column, asCell(row[index] ?? null)])) as DataRow)
  return { columns, rows, filename, layout:'test_table' }
}

/** Readable selected-point values. No NASA classifications are inferred here.
 * Conversions (O2 mole fraction -> percent) are explicitly marked as derived.
 */
export interface MeasurementCard {
  field: string; label: string; value: string; unit: string; note: string
}
export function selectedMeasurements(row: DataRow, mapping: Mapping, limit = 4): MeasurementCard[] {
  const keys = Object.keys(row).filter((key) => num(row[key]) !== null)
  const preferred = [
    keys.find((key) => /^x\s*o2\s*before/i.test(key)),
    keys.find((key) => /^(approx\s*p|pressure|chamber\s*pressure)/i.test(key)),
    keys.find((key) => /burn\s*time/i.test(key)),
    keys.find((key) => /peak\s*burner/i.test(key)),
    mapping.x, mapping.y,
    keys.find((key) => /(?:radiance|flame\s*diameter|temperature)/i.test(key)),
    ...keys,
  ]
  const unique = [...new Set(preferred.filter((key): key is string => typeof key === 'string' && key.length > 0 && keys.includes(key)))].slice(0, limit)
  return unique.map((field) => {
    const n = num(row[field])!
    const fractionOxygen = /^(?:x\s*o2|x[_ -]?o2|oxygen.*fraction)/i.test(field) && n >= 0 && n <= 1
    const matchUnit = field.match(/\(([^)]+)\)/)
    const unit = fractionOxygen ? '%' : matchUnit?.[1]?.trim() || (/(?:burn\s*time).*sec/i.test(field) ? 's' : '')
    const value = (fractionOxygen ? n * 100 : n).toLocaleString('en-US', { maximumFractionDigits: 4 })
    const label = field.replace(/\s*\([^)]+\)\s*$/, '').replace(/\s+/g, ' ').trim()
    return { field, label, value, unit, note: fractionOxygen ? `Calculated from the uploaded fraction (${n}); not a measured percentage column.` : 'From uploaded record' }
  })
}

// ---------------- Scientific measurement insights ----------------
// The reference profiles below describe WHICH measurements are useful, not data
// that NASA has supplied. No scientific value enters a chart without an upload.
export type ScientificFamily = 'solid' | 'droplet' | 'spacecraft' | 'detection' | 'fundamental' | 'general'
export interface MeasurementDefinition {
  key: string
  label: string
  purpose: string
  potentialFeature: string
  patterns: readonly RegExp[]
}
export interface ScientificProfile {
  family: ScientificFamily
  title: string
  description: string
  priorities: readonly string[]
  cautions: string
  /** Recommended summary statistics from the PSI key-measurement guide; each one maps to a chart when columns allow. */
  summaryStatistics: readonly string[]
}

const MEASUREMENT_DEFINITIONS: readonly MeasurementDefinition[] = [
  {key:'time',label:'Elapsed time',purpose:'Independent time coordinate for recorded sensor curves',potentialFeature:'Time to peak / time to threshold only when source values are time aligned',patterns:[/^time\b/i,/^time[_ -]?s$/i,/^elapsed.*time/i,/^timestamp$/i]},
  {key:'oxygen',label:'Oxygen concentration',purpose:'Combustion atmosphere / oxidizer supply',potentialFeature:'Recorded O₂ versus outcome or spread (not LOI)',patterns:[/^\s*x[ _-]?o2\b/i,/^\s*xo2\b/i,/oxygen.*(?:mole|fraction|%|percent|concentration)/i,/^\s*o2\s*\(/i]},
  {key:'oxygenAfter',label:'Oxygen after test',purpose:'Recorded post-test oxygen condition',potentialFeature:'Before–after difference if both are explicitly supplied',patterns:[/x[ _-]?o2\s*after/i,/oxygen.*after/i,/o2.*post.?test/i]},
  {key:'pressure',label:'Chamber / ambient pressure',purpose:'Environment and flame-regime context',potentialFeature:'Condition-specific comparisons',patterns:[/\bpressure\b/i,/^approx\s*p\s*\(/i,/^p[_ -]?(kpa|psi|bar|atm)$/i]},
  {key:'flow',label:'Airflow velocity',purpose:'Opposed / concurrent flow and transport',potentialFeature:'Measured spread rate versus flow speed',patterns:[/\b(?:airflow|air flow|flow velocity|forced flow|flow speed)\b/i,/^flow[_ -]?(?:cm|speed|velocity)/i,/^u[_ -]?(cm|m)[_ -]?s/i]},
  {key:'flowDirection',label:'Flow orientation',purpose:'Separate opposed and concurrent flow',potentialFeature:'Stratified comparison (if reported)',patterns:[/flow.*direction/i,/opposed.*concurrent/i]},
  {key:'thickness',label:'Sample thickness / geometry',purpose:'Thickness controls solid-fuel heating',potentialFeature:'Spread rate versus thickness',patterns:[/\bthickness\b/i,/sample.*geometry/i]},
  {key:'material',label:'Material / fuel identity',purpose:'Different fuels and solids cannot be silently pooled',potentialFeature:'Group-level comparisons by uploaded identity',patterns:[/^fuel\b/i,/sample.*material/i,/^material\b/i]},
  {key:'spread',label:'Flame spread rate',purpose:'Observed solid-fuel flammability response',potentialFeature:'Median / mean spread rate by measured condition',patterns:[/flame.*spread.*rate/i,/^spread[_ -]?rate/i]},
  {key:'extinction',label:'Reported extinction outcome',purpose:'Measured self-extinction, not calculated from airflow',potentialFeature:'Observed extinction fraction with explicit labels',patterns:[/^outcome[_ -]?extinguished$/i,/^extinguished$/i,/^self[_ -]?extinguished$/i]},
  {key:'burned',label:'Reported sustained burning',purpose:'Measured burn/no-burn endpoint',potentialFeature:'Minimum sampled oxygen with sustained burning (not LOI)',patterns:[/^outcome[_ -]?burned$/i,/^sustained[_ -]?burn/i,/^burned$/i]},
  {key:'burnTime',label:'Burn / flame lifetime',purpose:'Measured burning duration',potentialFeature:'Burn-time versus initial conditions',patterns:[/burn.*time/i,/flame.*lifetime/i,/extinction.*time/i,/burn.*duration/i]},
  {key:'ignitionTime',label:'Time to ignition',purpose:'Measured ignition delay under given heating',potentialFeature:'Reported ignition delay versus oxygen, temperature or fuel',patterns:[/time.*ignit/i,/ignition.*delay/i]},
  {key:'hrr',label:'Heat release rate',purpose:'Combustion energy output',potentialFeature:'Reported peak HRR; integrate only with calibrated time-series units',patterns:[/heat[_ ]?release.*rate/i,/^hrr\b/i]},
  {key:'preheat',label:'Pre-heat / surface temperature',purpose:'Thermal conditions near ignition',potentialFeature:'Measured time to ignition if available',patterns:[/pre.?heat.*temp/i,/surface.*temp/i]},
  {key:'initialDiameter',label:'Initial droplet diameter',purpose:'Initial droplet size controls burning time',potentialFeature:'Initial diameter versus burn duration / K',patterns:[/^d0[_ -]?mm$/i,/initial.*(?:droplet.*)?diameter/i,/^droplet.*initial.*diameter/i]},
  {key:'dropletDiameter',label:'Time-varying droplet diameter',purpose:'Supports a d²-law fit if time points are present',potentialFeature:'Slope K from droplet d² versus time; NOT flame diameter',patterns:[/^(?!.*flame).*droplet.*diameter/i,/^d[_ -]?drop\s*\(/i]},
  {key:'burnRate',label:'Droplet burning-rate constant K',purpose:'Quantifies droplet d² regression',potentialFeature:'Compare verified K by fuel / oxygen',patterns:[/^k\s*\(\s*mm[²2]\s*\/\s*s\s*\)$/i,/^k[_ -]?mm2[_ -]?s$/i,/burning.*rate.*constant/i]},
  {key:'coolFlame',label:'Reported cool-flame outcome',purpose:'Cool-flame persistence after visible extinction',potentialFeature:'Reported cool-flame frequency among non-missing labels',patterns:[/cool\s*flame\s*\?/i,/^cool[_ -]?flame$/i,/cool.*flame.*observed/i]},
  {key:'suppressant',label:'Suppressant / dilution concentration',purpose:'Inert dilution and suppression experiments',potentialFeature:'Outcome versus explicitly measured suppressant fraction',patterns:[/suppressant.*(?:concentration|fraction|%)/i,/co2.*(?:fraction|concentration)/i,/x[_ -]?co2/i,/x[_ -]?he/i,/helium.*fraction/i]},
  {key:'radiativeLoss',label:'Radiative heat loss',purpose:'Energy lost through radiation',potentialFeature:'Reported radiative fraction only when loss and energy inputs are available',patterns:[/radiat.*heat.*loss/i,/radiative.*fraction/i]},
  {key:'radiance',label:'Radiance / luminosity',purpose:'Radiative flame response',potentialFeature:'Peak and time-to-peak of provided time series',patterns:[/\bradiance\b/i,/\bluminosity\b/i,/^q\s*\(\s*w\s*\)$/i]},
  {key:'soot',label:'Soot volume fraction',purpose:'Soot production / radiative modeling',potentialFeature:'Peak soot fraction versus fuel or flow',patterns:[/soot.*(?:volume|fraction)/i,/\bfv\b/i]},
  {key:'flameLength',label:'Luminous flame length / height',purpose:'Visible flame geometry',potentialFeature:'Fuel-flow relation and dimensionless length / nozzle diameter',patterns:[/luminous.*(?:length|height)/i,/^flame.*(?:length|height)/i,/^l_f\b/i]},
  {key:'flameDiameter',label:'Flame diameter',purpose:'Measured visible flame geometry (not droplet diameter)',potentialFeature:'Peak diameter and time to peak',patterns:[/flame.*diameter/i,/^dflame\b/i,/^df\s*\(/i]},
  {key:'smokePoint',label:'Smoke point',purpose:'Measured sooting-propensity threshold',potentialFeature:'Reported smoke-point fuel rate / velocity',patterns:[/smoke.*point/i]},
  {key:'fuelFlow',label:'Fuel / burner flow rate',purpose:'Controls gaseous flame size',potentialFeature:'Fuel-flow versus luminous length / soot',patterns:[/fuel.*(?:flow|velocity)/i,/burner.*(?:flow|velocity)/i,/^mHC\s*\(/i,/^m[_ -]?fuel/i]},
  {key:'burnerDiameter',label:'Burner / nozzle diameter',purpose:'Geometry normalization',potentialFeature:'Luminous length / burner diameter only with compatible units',patterns:[/burner.*diameter/i,/nozzle.*diameter/i]},
  {key:'temperature',label:'Flame / gas temperature',purpose:'Heat transfer and reaction environment',potentialFeature:'Reported peak temperature, rise over time',patterns:[/temp(?:erature)?/i,/thermocouple/i,/^t[_ -]?max/i,/^tad\b/i,/^tc\d+/i,/peak.*(?:burner|flame).*\bt\b/i]},
  {key:'co',label:'CO concentration',purpose:'Toxic combustion-product exposure',potentialFeature:'Peak measured CO (no toxicity rating)',patterns:[/^co\s*(?:\(|\[|$)/i,/carbon monoxide/i,/^co[_ -]?(?:ppm|pct|percent)/i]},
  {key:'hcl',label:'Hydrogen chloride (HCl)',purpose:'Potential combustion-product gas diagnostic',potentialFeature:'Reported peak HCl, if measured',patterns:[/^hcl\s*(?:\(|\[|$)/i,/hydrogen chloride/i]},
  {key:'hf',label:'Hydrogen fluoride (HF)',purpose:'Potential combustion-product gas diagnostic',potentialFeature:'Reported peak HF, if measured',patterns:[/^hf\s*(?:\(|\[|$)/i,/hydrogen fluoride/i]},
  {key:'co2',label:'CO₂ concentration',purpose:'Combustion product and cabin atmosphere',potentialFeature:'Reported peak CO₂',patterns:[/^co2\s*(?:\(|\[|$)/i,/carbon dioxide/i,/^co2[_ -]?(?:ppm|pct|percent)/i]},
  {key:'particleSize',label:'Particle size',purpose:'Aerosol and detector response',potentialFeature:'Particle-size distribution / median if supplied',patterns:[/particle.*(?:size|diameter)/i,/aerosol.*diameter/i]},
  {key:'smokeConcentration',label:'Smoke / aerosol concentration',purpose:'Detector thresholds and transport',potentialFeature:'Peak observed number density',patterns:[/(?:smoke|aerosol|particle).*(?:concentration|count|density)/i]},
  {key:'opticalDensity',label:'Optical density / obscuration',purpose:'Smoke optical detection',potentialFeature:'Time to an explicitly supplied detection threshold',patterns:[/optical.*density/i,/\bobscuration\b/i]},
  {key:'sampleSize',label:'Sample size / geometry',purpose:'Large-scale geometry and exposed fuel area',potentialFeature:'Burned area fraction only with measured reference area',patterns:[/sample.*(?:size|area|width|length)/i,/initial.*area/i,/fuel.*area/i]},
  {key:'massLoss',label:'Sample mass loss',purpose:'Fuel consumption at larger scales',potentialFeature:'Recorded lost mass / initial mass',patterns:[/mass.*loss/i,/burned.*mass/i]},
  {key:'flameArea',label:'Burned area / flame size',purpose:'Large-scale fire growth',potentialFeature:'Growth over recorded time, time to peak size',patterns:[/burned.*area/i,/flame.*area/i,/flame.*size/i]},
  {key:'initialMass',label:'Initial sample mass',purpose:'Reference mass for consumption fraction',potentialFeature:'Mass-loss fraction (same mass unit as mass loss)',patterns:[/^initial[_ -]?(?:sample[_ -]?|fuel[_ -]?)?mass/i,/^(?:sample|fuel)[_ -]?mass(?!.*(?:loss|lost|burn))/i]},
  {key:'suppressantType',label:'Suppressant / diluent type',purpose:'Identity of the inert or suppressant agent',potentialFeature:'Effectiveness ranking of N₂, CO₂, He, etc. by recorded outcome',patterns:[/suppressant[_ -]?(?:type|agent|gas|name)/i,/^diluent(?:[_ -]?(?:type|gas|agent))?$/i,/^inert[_ -]?(?:type|gas|agent)$/i]},
]

const MEASUREMENTS_BY_KEY = new Map(MEASUREMENT_DEFINITIONS.map((definition) => [definition.key,definition]))
const PROFILE_DEFS: Record<ScientificFamily, ScientificProfile> = {
  solid:{ family:'solid',title:'Solid material flammability & flame spread',description:'BASS / BASS-II / SoFIE / Saffire: material, oxygen, forced-flow and spread measurements.',priorities:['material','oxygen','flow','flowDirection','thickness','sampleSize','spread','extinction','burned','burnTime','hrr','preheat','ignitionTime'],cautions:'A minimum tested oxygen concentration with burning is not a limiting oxygen index (LOI); an extinction fraction requires an explicitly reported outcome.',
    summaryStatistics:['Mean / median flame spread rate by oxygen level and flow speed','Minimum oxygen concentration that still allowed sustained burning (by material)','Fraction of tests that extinguished versus continued burning']},
  droplet:{ family:'droplet',title:'Droplet combustion & suppressants',description:'FLEX / FLEX-2 / CFI: droplet size, burning-rate constants, oxygen, pressure and suppression.',priorities:['material','initialDiameter','dropletDiameter','flameDiameter','oxygen','pressure','burnRate','burnTime','coolFlame','suppressant','suppressantType','radiance','soot','radiativeLoss'],cautions:'Flame diameter is not liquid-droplet diameter. A d²-law K must not be fitted from visible flame-size traces. A cool flame must be source-reported.',
    summaryStatistics:['Average K value by fuel and oxygen level','Fraction of tests that produced a cool flame after visible extinction','Minimum oxygen for sustained droplet burning']},
  spacecraft:{ family:'spacecraft',title:'Large-scale spacecraft fire behavior',description:'Saffire: large-fuel geometry, growth, temperature, toxic gases and aerosols.',priorities:['material','sampleSize','thickness','flow','time','flameArea','flameLength','temperature','co','co2','hcl','hf','oxygen','smokeConcentration','opticalDensity','massLoss','initialMass','burnTime'],cautions:'Heat release and total oxygen consumption require calibrated flows or directly reported values; do not derive either from a single oxygen concentration.',
    summaryStatistics:['Peak CO / CO₂ concentrations reached','Time to maximum flame size','Total oxygen consumed or estimated heat released']},
  detection:{ family:'detection',title:'Smoke detection & aerosol characterization',description:'SAME / SAME-R / DAFT: particle size, number density, optical obscuration and transport.',priorities:['material','time','particleSize','smokeConcentration','opticalDensity','flow','temperature'],cautions:'A detector response threshold must be explicitly supplied; an observed value is not automatically a qualified detector alarm.',
    summaryStatistics:['Characteristic particle size by fuel type','Time to reach a given optical-density threshold']},
  fundamental:{ family:'fundamental',title:'Fundamental flames / soot / flow',description:'ACME / SPICE / SLICE: soot, temperature, luminous geometry, flow and oxidizer.',priorities:['soot','smokePoint','flameLength','temperature','fuelFlow','burnerDiameter','oxygen','pressure','radiance','radiativeLoss','hrr','coolFlame','suppressant'],cautions:'Ambient O₂ and burner-supplied oxidizer are different conditions. Do not infer smoke point from soot concentration or infer regime from numerical inputs.',
    summaryStatistics:['Average / peak soot volume fraction by fuel type','Smoke point (fuel flow rate or velocity) for each fuel','Mean luminous flame length versus fuel flow rate','Peak flame temperature (when measured)','Non-dimensional quantity: flame length / burner diameter']},
  general:{family:'general',title:'Unclassified uploaded research dataset',description:'Choose a NASA investigation type to see relevant scientific measurement priorities.',priorities:['oxygen','pressure','flow','temperature','flameLength','flameDiameter','radiance','burnTime','soot','spread','smokeConcentration'],cautions:'Suggested measurements are reference guidance only. Data and outcomes must come from the uploaded file.',
    summaryStatistics:[]},
}

export function scientificProfile(kind: InvestigationType): ScientificProfile {
  if (['BASS','BASS-II','BASS-M','SoFIE','SoFIE-GEL'].includes(kind)) return PROFILE_DEFS.solid
  if (['FLEX','FLEX-2','CFI'].includes(kind)) return PROFILE_DEFS.droplet
  if (kind.startsWith('Saffire')) return PROFILE_DEFS.spacecraft
  if (['SAME','SAME-R','DAFT','DAFT-2'].includes(kind)) return PROFILE_DEFS.detection
  if (kind.startsWith('ACME') || ['SPICE','SLICE'].includes(kind)) return PROFILE_DEFS.fundamental
  return PROFILE_DEFS.general
}

export interface ScientificCoverageItem {
  key: string
  label: string
  purpose: string
  potentialFeature: string
  columns: string[]
}
/** No values are inferred from investigation type. Columns are identified only by their provided names. */
export function scientificCoverage(data: ParsedData, kind: InvestigationType): ScientificCoverageItem[] {
  return scientificProfile(kind).priorities.map((key) => {
    const def = MEASUREMENTS_BY_KEY.get(key)!
    const columns = data.layout === 'paired_series'
      ? key === 'radiance' ? data.series?.filter(s => s.metric === 'Radiance').map(s => s.label) ?? []
        : key === 'flameDiameter' ? data.series?.filter(s => s.metric === 'Flame diameter').map(s => s.label) ?? []
        : key === 'temperature' ? data.series?.filter(s => /temperature/i.test(s.metric)).map(s => s.label) ?? [] : []
      : data.columns.filter((column) => def.patterns.some((re) => re.test(column)) && data.rows.some(row=>row[column]!==null && String(row[column]).trim()!==''))
    return {key,label:def.label,purpose:def.purpose,potentialFeature:def.potentialFeature,columns}
  })
}

const scientificColumnCache = new WeakMap<ParsedData, Map<string,string>>()
function scientificColumn(data: ParsedData, key: string): string {
  let cache = scientificColumnCache.get(data)
  if (!cache) {cache=new Map();scientificColumnCache.set(data,cache)}
  if (cache.has(key)) return cache.get(key)! 
  const definition = MEASUREMENTS_BY_KEY.get(key)
  if (!definition) return ''
  const matches = data.columns.filter((column) => definition.patterns.some((re)=>re.test(column) || re.test(column.replace(/[_-]+/g, ' '))))
  // Avoid mapping oxygen-after values as the primary oxygen input, when possible.
  const preferable = key === 'oxygen' ? matches.find(column => /\bbefore\b|pre.?test/i.test(column)) ?? matches.find(column => !/\bafter\b|post.?test/i.test(column)) : key === 'temperature' ? matches.find(column => /peak.*burner|thermocouple|t[_ -]?max|measured.*temp/i.test(column)) : undefined
  const result = key === 'oxygen' && !preferable ? '' : preferable ?? matches[0] ?? ''
  cache.set(key,result)
  return result
}

export function scientificColumnUnit(column: string): string {
  const inParens = column.match(/\(([^)]+)\)/)?.[1]?.trim()
  if (inParens) return inParens
  if (/[_ -]mm2[_ -]s\b/i.test(column)) return 'mm²/s'
  const suffix = column.match(/(?:^|[_ -])(kpa|psi|bar|atm|mm|cm|ppm|mg_s|cm_s|mm_s|m_s|min|s)$/i)?.[1]
  if (suffix) return suffix.replace('_','/')
  if (/^x[ _-]?o2\b|^xo2\b|^x[ _-]?(?:co2|he)\b/i.test(column)) return 'mole fraction (as supplied)'
  if (/(?:^|\s)%\s*$|percent|\bpct\b/i.test(column)) return '%'
  return 'unit not specified'
}

export interface ScientificChartPoint {
  x: number
  y: number
  rowIndex: number
  recordId: string
  label: string
  grouping: string
}
export interface ScientificChart {
  key: string
  title: string
  xColumn: string
  yColumn: string
  xUnit: string
  yUnit: string
  method: string
  points: ScientificChartPoint[]
  omitted: number
}
interface ChartRecipe { id: string; x: string; y: string; title: string; method: string }
const CHART_RECIPES: Record<ScientificFamily, readonly ChartRecipe[]> = {
  solid:[
    {id:'flow-spread',x:'flow',y:'spread',title:'Flame spread versus forced flow',method:'Measured test-level pairs; use flow direction as a separate condition when reported.'},
    {id:'oxygen-spread',x:'oxygen',y:'spread',title:'Spread rate versus reported oxygen',method:'Measured pairs only; no limiting oxygen index inferred.'},
    {id:'thickness-spread',x:'thickness',y:'spread',title:'Spread versus material thickness',method:'Sample thickness and spread rate are both source-provided.'},
    {id:'oxygen-duration',x:'oxygen',y:'burnTime',title:'Burn duration versus oxygen',method:'Correlation is descriptive, not an extinction-probability model.'},
    {id:'flow-duration',x:'flow',y:'burnTime',title:'Burn duration versus airflow',method:'Do not interpret without material and flow-orientation control.'},
    {id:'oxygen-hrr',x:'oxygen',y:'hrr',title:'Heat release rate versus oxygen',method:'Source-reported HRR only; HRR is never derived from a single O₂ reading.'},
    {id:'flow-hrr',x:'flow',y:'hrr',title:'Heat release rate versus forced flow',method:'Source-reported HRR only.'},
    {id:'preheat-ignition',x:'preheat',y:'ignitionTime',title:'Time to ignition versus pre-heat / surface temperature',method:'Both values must be source-recorded; no ignition model is fitted.'},
    {id:'oxygen-ignition',x:'oxygen',y:'ignitionTime',title:'Time to ignition versus oxygen',method:'Descriptive pairs; heating conditions must be checked in the source record.'},
  ],
  droplet:[
    {id:'size-duration',x:'initialDiameter',y:'burnTime',title:'Droplet size versus burning duration',method:'This plot does not itself estimate d²-law K.'},
    {id:'oxygen-k',x:'oxygen',y:'burnRate',title:'Reported K versus oxygen',method:'K is plotted only if explicitly present in a source column.'},
    {id:'pressure-k',x:'pressure',y:'burnRate',title:'Reported K versus pressure',method:'No pressure normalization or model fit is inferred.'},
    {id:'oxygen-duration',x:'oxygen',y:'burnTime',title:'Burn duration versus oxygen',method:'Measured burn times only; visible extinction and cool flame may differ.'},
    {id:'pressure-duration',x:'pressure',y:'burnTime',title:'Burn duration versus pressure',method:'Ambient pressure and test duration are source-provided.'},
    {id:'suppressant-duration',x:'suppressant',y:'burnTime',title:'Burn duration versus dilution condition',method:'Dilution substance/location must be checked in the original record.'},
    {id:'diameter-k',x:'initialDiameter',y:'burnRate',title:'Reported K versus initial droplet diameter',method:'K is plotted only if explicitly present; no d²-law fit is made here.'},
    {id:'suppressant-k',x:'suppressant',y:'burnRate',title:'Reported K versus suppressant concentration',method:'Suppressant identity must be checked in the original record.'},
    {id:'oxygen-soot',x:'oxygen',y:'soot',title:'Soot volume fraction versus oxygen',method:'Source-reported soot values only.'},
    {id:'oxygen-radiance',x:'oxygen',y:'radiance',title:'Radiance / luminosity versus oxygen',method:'Luminosity is a radiative proxy, not soot volume fraction.'},
  ],
  spacecraft:[
    {id:'time-flame',x:'time',y:'flameArea',title:'Recorded flame area / size versus time',method:'Time-series rows only; time to maximum is descriptive, not a fire-development prediction.'},
    {id:'time-temperature',x:'time',y:'temperature',title:'Temperature versus elapsed time',method:'Source-recorded samples; sensor locations and calibration must be checked.'},
    {id:'flow-flame',x:'flow',y:'flameLength',title:'Flame length versus airflow',method:'Test-level observations, not a validated spacecraft-fire growth model.'},
    {id:'oxygen-temperature',x:'oxygen',y:'temperature',title:'Temperature versus oxygen',method:'Source-reported temperature quantity; check sensor position and definition.'},
    {id:'oxygen-co',x:'oxygen',y:'co',title:'CO versus oxygen',method:'Measured gas concentrations only; no toxicity threshold inferred.'},
    {id:'oxygen-co2',x:'oxygen',y:'co2',title:'CO₂ versus oxygen',method:'Measured gas concentrations only; no heat release inferred.'},
    {id:'flow-smoke',x:'flow',y:'smokeConcentration',title:'Smoke concentration versus forced flow',method:'Use test-level pairs only.'},
    {id:'sample-area',x:'sampleSize',y:'flameArea',title:'Burned area / flame size versus sample size',method:'Large samples differ from lab scale; both values must be source-reported.'},
    {id:'sample-mass',x:'sampleSize',y:'massLoss',title:'Mass loss versus sample size',method:'Source-reported mass loss only.'},
  ],
  detection:[
    {id:'time-density',x:'time',y:'opticalDensity',title:'Optical density versus time',method:'No detector threshold is assumed; a threshold must be user- or source-supplied.'},
    {id:'time-count',x:'time',y:'smokeConcentration',title:'Aerosol concentration versus time',method:'Recorded samples only; no alarm inference.'},
    {id:'size-conc',x:'particleSize',y:'smokeConcentration',title:'Particle size versus aerosol concentration',method:'No detector sensitivity or response threshold inferred.'},
    {id:'flow-density',x:'flow',y:'opticalDensity',title:'Optical density versus airflow',method:'Observed optical density only; no alarm threshold inferred.'},
    {id:'flow-count',x:'flow',y:'smokeConcentration',title:'Aerosol concentration versus flow',method:'Measured channels only.'},
    {id:'temp-density',x:'temperature',y:'opticalDensity',title:'Optical density versus temperature',method:'Both values are source measurements; no alarm inference.'},
    {id:'size-density',x:'particleSize',y:'opticalDensity',title:'Optical density versus particle size',method:'Detector optics depend on size distribution; no sensitivity is inferred.'},
  ],
  fundamental:[
    {id:'time-soot',x:'time',y:'soot',title:'Soot measurement over time',method:'Recorded soot channel only; not measured soot mass yield.'},
    {id:'fuel-length',x:'fuelFlow',y:'flameLength',title:'Luminous flame length versus fuel flow',method:'Verify whether values refer to normal or inverse diffusion flames.'},
    {id:'fuel-soot',x:'fuelFlow',y:'soot',title:'Soot volume fraction versus fuel flow',method:'Source-reported soot values; luminosity alone is not soot fraction.'},
    {id:'oxygen-soot',x:'oxygen',y:'soot',title:'Soot fraction versus oxygen',method:'Burner-supplied O₂ must not be interpreted as ambient O₂.'},
    {id:'pressure-temp',x:'pressure',y:'temperature',title:'Temperature versus pressure',method:'Source temperature variable may be measured or calculated; inspect its heading.'},
    {id:'fuel-temp',x:'fuelFlow',y:'temperature',title:'Temperature versus fuel flow',method:'Only source-provided values; sensor temperature and adiabatic temperature are not equivalent.'},
    {id:'oxygen-temp',x:'oxygen',y:'temperature',title:'Temperature versus oxygen',method:'Test-level descriptive relationships; not a causal model.'},
    {id:'pressure-oxygen',x:'oxygen',y:'pressure',title:'Experimental oxygen–pressure conditions',method:'Condition map, not a time-dependent phase-space trajectory.'},
    {id:'burner-length',x:'burnerDiameter',y:'flameLength',title:'Luminous flame length versus burner diameter',method:'Check that length and diameter units are compatible before comparing.'},
    {id:'fuel-radiation',x:'fuelFlow',y:'radiativeLoss',title:'Radiative heat loss versus fuel flow',method:'Source-reported radiative loss only.'},
  ],
  general:[
    {id:'pressure-oxygen',x:'oxygen',y:'pressure',title:'Experimental oxygen–pressure conditions',method:'Uploaded conditions only.'},
    {id:'flow-spread',x:'flow',y:'spread',title:'Flame spread versus airflow',method:'Uploaded pairs only.'},
    {id:'fuel-length',x:'fuelFlow',y:'flameLength',title:'Flame length versus fuel flow',method:'Uploaded pairs only.'},
  ],
}

/** Each point corresponds to a row with BOTH recorded numeric variables.
 * Missing, nonnumeric rows are excluded and counted; there are no fake records.
 */
export function buildScientificCharts(data: ParsedData, kind: InvestigationType, mapping: Mapping): ScientificChart[] {
  if (data.layout === 'paired_series') return []
  const recipes = CHART_RECIPES[scientificProfile(kind).family]
  const seen = new Set<string>()
  return recipes.flatMap((recipe) => {
    const xColumn = scientificColumn(data,recipe.x), yColumn = scientificColumn(data,recipe.y)
    if (!xColumn || !yColumn || xColumn === yColumn || seen.has(`${xColumn}|${yColumn}`)) return []
    const points: ScientificChartPoint[] = []
    let omitted = 0
    data.rows.forEach((row,rowIndex) => {
      const x = num(row[xColumn]), y = num(row[yColumn])
      if (x === null || y === null) {omitted++;return}
      const rawId = mapping.experiment ? row[mapping.experiment] : null
      const label = rawId == null || rawId === '' ? `Uploaded row ${rowIndex+1}` : String(rawId)
      const id = mapping.time ? (rawId == null ? 'uploaded-session (test ID not supplied)' : String(rawId)) : `row-${rowIndex+1}`
      const groupingRaw = mapping.fuel ? row[mapping.fuel] : null
      points.push({x,y,rowIndex,recordId:id,label,grouping:groupingRaw == null ? 'Uploaded records' : String(groupingRaw)})
    })
    if (points.length < 2) return []
    seen.add(`${xColumn}|${yColumn}`)
    return [{key:recipe.id,title:recipe.title,xColumn,yColumn,
      xUnit:scientificColumnUnit(xColumn),yUnit:scientificColumnUnit(yColumn),
      method:recipe.method,points,omitted}]
  })
}

export interface ScientificStatistic {
  key: string
  label: string
  value: string
  note: string
  provenance: 'computed_from_uploaded_rows' | 'reported_in_uploaded_rows'
}
const finiteValues = (rows: DataRow[], column: string): number[] => rows.map((row)=>num(row[column])).filter((n):n is number=>n!==null)
const summaryMedian = (values: number[]) => {
  const sorted = [...values].sort((a,b)=>a-b), index = Math.floor(sorted.length/2)
  return sorted.length % 2 ? sorted[index] : (sorted[index-1]+sorted[index])/2
}
const formatInsightNumber = (n: number) => n.toLocaleString('en-US',{maximumSignificantDigits:5})

/** Per-family descriptive statistics ONLY. Missing sensor/outcome columns do not turn into zeros. */
export function scientificStatistics(data: ParsedData,kind: InvestigationType): ScientificStatistic[] {
  if (data.layout === 'paired_series') return []
  const profile = scientificProfile(kind)
  const keys = profile.family === 'solid' ? ['spread','burnTime','oxygen','flow','hrr']
    : profile.family === 'droplet' ? ['burnRate','burnTime','initialDiameter','oxygen','radiance']
    : profile.family === 'spacecraft' ? ['temperature','co','co2','smokeConcentration','flameArea']
    : profile.family === 'detection' ? ['particleSize','smokeConcentration','opticalDensity','flow']
    : profile.family === 'fundamental' ? ['soot','smokePoint','flameLength','temperature','fuelFlow','oxygen']
    : ['oxygen','pressure','temperature','spread','radiance']
  const result: ScientificStatistic[] = []
  for (const key of keys) {
    const column=scientificColumn(data,key)
    if (!column) continue
    const values=finiteValues(data.rows,column)
    if (!values.length)continue
    const unit=scientificColumnUnit(column)
    result.push({key,label:`${MEASUREMENTS_BY_KEY.get(key)?.label ?? column}: median`,
      value:`${formatInsightNumber(summaryMedian(values))}${unit==='unit not specified'?'':` ${unit}`}`,
      note:`Median / mean / maximum of ${values.length} uploaded numeric rows (${column}). Mean ${formatInsightNumber(values.reduce((a,b)=>a+b,0)/values.length)}, maximum ${formatInsightNumber(Math.max(...values))}. These are not thresholds.`,provenance:'computed_from_uploaded_rows'})
  }
  const cool=scientificColumn(data,'coolFlame')
  if (cool) {
    const labels = data.rows.map((row)=>row[cool]).filter((v)=>v!=null&&String(v).trim()!=='')
    const eligible = labels.filter((v)=>['yes','no','y','n','true','false','1','0'].includes(String(v).toLowerCase()))
    const positive = eligible.filter((v)=>['yes','y','true','1'].includes(String(v).toLowerCase())).length
    if (eligible.length) result.push({key:'reported-cool-flame',label:'Reported cool-flame share',
      value:`${formatInsightNumber(100*positive/eligible.length)}%`,note:`${positive}/${eligible.length} rows with explicit Yes/No labels; blanks excluded. Not an inferred regime.`,provenance:'computed_from_uploaded_rows'})
  }
  const extinguished=scientificColumn(data,'extinction')
  if(extinguished) {
    const values=data.rows.map(r=>r[extinguished]).filter(v=>v!==null&&v!=='')
    const eligible=values.filter(v=>['yes','no','y','n','true','false','1','0'].includes(String(v).toLowerCase()))
    const positives=eligible.filter(v=>['yes','y','true','1'].includes(String(v).toLowerCase())).length
    if(eligible.length)result.push({key:'observed-extinction',label:'Reported extinction fraction',
      value:`${formatInsightNumber(100*positives/eligible.length)}%`,note:`${positives}/${eligible.length} explicit extinguished labels; not a fitted extinction probability.`,provenance:'computed_from_uploaded_rows'})
  }
  const outcome=outcomeReader(data), oxygen=scientificColumn(data,'oxygen'), flow=scientificColumn(data,'flow')
  if(outcome&&oxygen) {
    const recorded=data.rows.filter(r=>outcome(r)==='Sustained burning' && num(r[oxygen])!==null)
    if(recorded.length)result.push({key:'minimum-tested-burning-oxygen',label:'Lowest observed O₂ with reported burning',
      value:`${formatInsightNumber(Math.min(...recorded.map(r=>num(r[oxygen])!)))} ${scientificColumnUnit(oxygen)}`,
      note:`Minimum of ${recorded.length} uploaded positive-outcome rows. NOT a limiting oxygen index or validated flammability limit.`,provenance:'computed_from_uploaded_rows'})
  }
  if(outcome&&flow&&profile.family==='solid') {
    const recorded=data.rows.filter(r=>outcome(r)==='Sustained burning' && num(r[flow])!==null)
    if(recorded.length)result.push({key:'maximum-tested-burning-flow',label:'Highest tested flow with reported burning',
      value:`${formatInsightNumber(Math.max(...recorded.map(r=>num(r[flow])!)))} ${scientificColumnUnit(flow)}`,
      note:`Maximum of ${recorded.length} uploaded positive-outcome rows. A bound on the tested grid, NOT a critical blow-off velocity.`,provenance:'computed_from_uploaded_rows'})
  }
  const peakKeys = profile.family==='spacecraft' ? ['co','co2','hcl','hf','temperature'] : profile.family==='fundamental' ? ['soot','temperature'] : profile.family==='detection' ? ['opticalDensity'] : []
  for (const key of peakKeys) {
    const column=scientificColumn(data,key)
    if(!column)continue
    const values=finiteValues(data.rows,column)
    if(!values.length)continue
    const unit=scientificColumnUnit(column)
    result.push({key:`peak-${key}`,label:`Peak ${(MEASUREMENTS_BY_KEY.get(key)?.label ?? column).replace(/ concentration$/,'')}`,
      value:`${formatInsightNumber(Math.max(...values))}${unit==='unit not specified'?'':` ${unit}`}`,
      note:`Highest of ${values.length} uploaded rows (${column}). No toxicity, alarm or safety threshold implied.`,provenance:'computed_from_uploaded_rows'})
  }
  return result.slice(0,12)
}

/** Purely algebraic selected-record features, with inputs/units explicitly checked. */
export function scientificDerivedFeatures(row: DataRow, data: ParsedData): ScientificStatistic[] {
  const result: ScientificStatistic[]=[]
  const before=scientificColumn(data,'oxygen'), after=scientificColumn(data,'oxygenAfter')
  if(before&&after&&before!==after) {
    const first=num(row[before]),last=num(row[after])
    const fractional = /^(?:\s*x[ _-]?o2|\s*xo2|oxygen.*fraction)/i.test(before)
    const percentage = /%|percent|pct/i.test(before) && /%|percent|pct/i.test(after)
    if(first!==null&&last!==null&&first>=0&&last>=0&& ((fractional&&first<=1&&last<=1) || (percentage&&first<=100&&last<=100))) {
      const delta = (first-last)*(fractional?100:1)
      result.push({key:'oxygen-before-after',label:'O₂ before–after difference',value:`${formatInsightNumber(delta)} percentage points`,
        note:`Calculated from uploaded “${before}” minus “${after}”. Descriptive fraction change; does not determine oxygen mass consumed.`,provenance:'computed_from_uploaded_rows'})
    }
  }
  const flame=scientificColumn(data,'flameLength'), burner=scientificColumn(data,'burnerDiameter')
  function mmFactor(column:string):number|null {
    if(/(?:^|[^a-z])mm(?:$|[^a-z])/i.test(column))return 1
    if(/(?:^|[^a-z])cm(?:$|[^a-z])/i.test(column))return 10
    if(/\bmet(?:er|re)s?\b|\(m\)|_m$/i.test(column))return 1000
    return null
  }
  if(flame&&burner) {
    const a=num(row[flame]),b=num(row[burner]),fa=mmFactor(flame),fb=mmFactor(burner)
    if(a!==null&&b!==null&&a>=0&&b>0&&fa!==null&&fb!==null) {
      result.push({key:'length-diameter',label:'Luminous length / nozzle diameter',value:formatInsightNumber((a*fa)/(b*fb)),
        note:`Dimensionless ratio from uploaded columns “${flame}” and “${burner}”. Uses explicit length units; not a model prediction.`,provenance:'computed_from_uploaded_rows'})
    }
  }
  return result
}

export interface SeriesInsight {
  seriesId: string
  timeAtPeak: number
  peak: number
  min: number
  median: number
  n: number
  unit: string
  label: string
  origin: RecordedSeries['origin']
  condition: string|null
}
/** Per-source-curve descriptive results; do not merge experimental and simulated pairs. */
export function scientificSeriesInsights(data: ParsedData): SeriesInsight[] {
  return (data.series ?? []).filter(s=>s.points.length>0).map(s=>{
    const values=s.points.map(p=>p.value)
    const peak=s.points.reduce((a,b)=>b.value>a.value?b:a)
    return {seriesId:s.id,timeAtPeak:peak.time,peak:peak.value,min:Math.min(...values),median:summaryMedian(values),n:values.length,
      unit:s.unit,label:s.label,origin:s.origin,condition:s.condition}
  })
}


export interface ScientificGroupPoint {
  category: string
  median: number
  n: number
}
export interface ScientificGroupSummary {
  field: string
  categoryField: string
  unit: string
  points: ScientificGroupPoint[]
}
/** Median comparisons across supplied fuel/material groups; no statistical control
 * over other experimental variables is claimed. Returns null without categorization.
 */
export function scientificGroupSummary(data: ParsedData,kind: InvestigationType,mapping: Mapping): ScientificGroupSummary | null {
  if (data.layout === 'paired_series') return null
  const categoryField = mapping.fuel || scientificColumn(data,'material')
  if (!categoryField) return null
  const family=scientificProfile(kind).family
  const candidates=family==='solid'?['spread','burnTime','temperature']:
    family==='droplet'?['burnRate','burnTime','radiance']:
    family==='spacecraft'?['temperature','co','co2','smokeConcentration']:
    family==='detection'?['particleSize','smokeConcentration','opticalDensity']:
    family==='fundamental'?['soot','smokePoint','flameLength','temperature','fuelFlow']:
    ['spread','temperature','burnTime','pressure']
  const field=candidates.map(key=>scientificColumn(data,key)).find(column=>column&&finiteValues(data.rows,column).length>0)
  if (!field) return null
  const groups=new Map<string,number[]>()
  for(const row of data.rows) {
    const raw=row[categoryField], value=num(row[field])
    if(raw===null||String(raw).trim()===''||value===null)continue
    const category=String(raw)
    if(!groups.has(category))groups.set(category,[])
    groups.get(category)!.push(value)
  }
  if(!groups.size)return null
  const points=Array.from(groups.entries()).map(([category,values])=>({category,median:summaryMedian(values),n:values.length})).sort((a,b)=>a.category.localeCompare(b.category)).slice(0,30)
  return {field,categoryField,unit:scientificColumnUnit(field),points}
}


// ---------- Validated feature engineering for user-uploaded records ----------
// Feature keys are descriptive calculations. None are NASA measurements,
// fire-safety limits, model predictions, or causal estimates.
export interface EngineeredFeature {
  key: string
  label: string
  value: number
  unit: string
  method: string
  sourceColumns: string[]
}

/** Convert only explicitly supported units; never guess a missing unit. */
function lengthToMm(column: string): number | null {
  if (/\bmm\b|_mm\b/i.test(column)) return 1
  if (/\bcm\b|_cm\b/i.test(column)) return 10
  if (/\bmet(?:er|re)s?\b|\(m\)|_m\b/i.test(column)) return 1000
  return null
}
function spreadToMmPerSecond(column: string): number | null {
  if (/mm\s*\/\s*s\b|mm[_ -]?s\b/i.test(column)) return 1
  if (/cm\s*\/\s*s\b|cm[_ -]?s\b/i.test(column)) return 10
  if (/\bm\s*\/\s*s\b|\bm[_ -]s\b/i.test(column)) return 1000
  return null
}
function oxygenPercentage(value: number, column: string): number | null {
  if (!Number.isFinite(value)) return null
  if (/%|percent|pct/i.test(column)) return value >= 0 && value <= 100 ? value : null
  if (/\bx\s*[_ -]?o2\b|\bxo2\b|mole.?fraction|oxygen.*fraction/i.test(column)) return value >= 0 && value <= 1 ? value * 100 : null
  return null
}
function feature(
  key: string, label: string, value: number, unit: string,
  method: string, sourceColumns: string[],
): EngineeredFeature | null {
  return Number.isFinite(value) ? {key,label,value,unit,method,sourceColumns} : null
}

/** The chosen investigation selects formulas, NEVER supplies missing measurements. */
export function engineerRecordFeatures(row: DataRow, data: ParsedData, kind: InvestigationType): EngineeredFeature[] {
  if (data.series) return []
  const family = scientificProfile(kind).family
  const result: EngineeredFeature[] = []
  const add = (item: EngineeredFeature | null) => { if (item) result.push(item) }
  const get = (key: string) => { const column = scientificColumn(data,key); return {column, value: column ? num(row[column]) : null} }
  const before = get('oxygen'), after = get('oxygenAfter')
  if (before.column && after.column && before.column !== after.column && before.value !== null && after.value !== null) {
    const a = oxygenPercentage(before.value,before.column)
    const b = oxygenPercentage(after.value,after.column)
    if (a !== null && b !== null) {
      add(feature('oxygen-drop','O₂ change (before − after)',a-b,'percentage points',
        `(${before.column}) − (${after.column}); change in concentration, NOT total oxygen mass consumed`,[before.column,after.column]))
      if (a > 0) add(feature('oxygen-relative-drop','Relative O₂ decrease',100*(a-b)/a,'%',
        '100 × (before − after) / before; descriptive change only',[before.column,after.column]))
    }
  }
  if (family==='droplet') {
    const d = get('initialDiameter'), k = get('burnRate'), p = get('pressure')
    const kValid = k.value !== null && k.value > 0 && scientificColumnUnit(k.column).toLowerCase().replace(/\s/g,'').replace('mm2','mm²')==='mm²/s'
    if (d.value !== null && d.value > 0 && lengthToMm(d.column) !== null) {
      const dmm = d.value*lengthToMm(d.column)!
      add(feature('initial-d2','Initial droplet d₀²',dmm*dmm,'mm²',
        'Square of explicitly measured initial liquid droplet diameter',[d.column]))
      if (kValid) {
        add(feature('d2-ideal-time','Idealized d²-law time',dmm*dmm/k.value!,'s',
          'd₀²/K; idealized complete droplet disappearance only, not observed extinction',[d.column,k.column]))
      }
    }
    if (kValid && p.value !== null && p.value > 0) {
      const pu = shortUnit(scientificColumnUnit(p.column)) || 'pressure unit'
      add(feature('k-per-pressure','Pressure-normalized K (K / P)',k.value!/p.value,`mm²/(s·${pu})`,
        'K divided by recorded ambient pressure; simple normalization, no pressure-scaling law assumed',[k.column,p.column]))
    }
  }
  if (family==='solid') {
    const spread=get('spread'),thickness=get('thickness')
    const a=spreadToMmPerSecond(spread.column), b=lengthToMm(thickness.column)
    if (a !== null && b !== null && spread.value !== null && thickness.value !== null && thickness.value > 0) {
      add(feature('spread-per-thickness','Thickness-normalized spread',
        (spread.value*a)/(thickness.value*b),'s⁻¹',
        '(flame spread in mm/s)/(sample thickness in mm); descriptive ratio',[spread.column,thickness.column]))
    }
  }
  if (family==='fundamental') {
    const flame=get('flameLength'),nozzle=get('burnerDiameter')
    const f=lengthToMm(flame.column),n=lengthToMm(nozzle.column)
    if (flame.value !== null && nozzle.value !== null && nozzle.value > 0 && f !== null && n !== null) {
      add(feature('length-over-diameter','Flame length / burner diameter',
        flame.value*f/(nozzle.value*n),'dimensionless',
        'L_flame / D_burner; verified compatible length units',[flame.column,nozzle.column]))
    }
    const radiative=get('radiativeLoss'),hrr=get('hrr')
    const ru=radiative.column.match(/\(([^)]+)\)/)?.[1]?.trim().toLowerCase(), hu=hrr.column.match(/\(([^)]+)\)/)?.[1]?.trim().toLowerCase()
    if (radiative.value !== null && hrr.value !== null && hrr.value > 0 && ru && ru===hu) {
      add(feature('radiative-fraction','Radiative fraction',radiative.value/hrr.value,'dimensionless',
        'Radiative heat loss / heat release rate; identical power units required',[radiative.column,hrr.column]))
    }
    const fuel=get('fuelFlow'), velocityFactor=spreadToMmPerSecond(fuel.column)
    if (fuel.value !== null && fuel.value > 0 && velocityFactor !== null && nozzle.value !== null && nozzle.value > 0 && n !== null) {
      const strain=(fuel.value*velocityFactor)/(nozzle.value*n)
      add(feature('strain-estimate','Strain-rate estimate (U / D)',strain,'s⁻¹',
        'Fuel exit velocity / burner diameter; order-of-magnitude estimate, not a measured strain rate',[fuel.column,nozzle.column]))
      add(feature('residence-estimate','Residence-time estimate (D / U)',1/strain,'s',
        'Burner diameter / fuel exit velocity; order-of-magnitude estimate only',[fuel.column,nozzle.column]))
    }
  }
  if (family==='spacecraft') {
    const sampleArea = data.columns.find(c=>/^(?:initial\s+)?(?:sample|fuel)\s+area\b/i.test(c)) ?? ''
    const burnedArea = data.columns.find(c=>/^burned\s+area\b/i.test(c)) ?? ''
    const sa=sampleArea?num(row[sampleArea]):null,ba=burnedArea?num(row[burnedArea]):null
    const su=sampleArea.match(/\((mm2|cm2|m2|mm²|cm²|m²)\)/i)?.[1]?.toLowerCase()
    const bu=burnedArea.match(/\((mm2|cm2|m2|mm²|cm²|m²)\)/i)?.[1]?.toLowerCase()
    if (su && su===bu && sa!==null && sa>0 && ba!==null && ba>=0) {
      add(feature('burned-area-fraction','Burned / sample area',100*ba/sa,'%',
        '100 × reported burned area / reported starting area; assumes compatible areas',[burnedArea,sampleArea]))
    }
    const loss=get('massLoss'), initial=get('initialMass')
    const lu=loss.column.match(/\(([^)]+)\)/)?.[1]?.trim().toLowerCase(), iu=initial.column.match(/\(([^)]+)\)/)?.[1]?.trim().toLowerCase()
    if (loss.column !== initial.column && loss.value !== null && loss.value >= 0 && initial.value !== null && initial.value > 0 && lu && lu===iu) {
      add(feature('mass-loss-fraction','Mass-loss fraction',100*loss.value/initial.value,'%',
        '100 × reported mass lost / reported initial mass; identical mass units required',[loss.column,initial.column]))
    }
  }
  return result
}

/** Dataset-level statistics for genuine engineered features, computed on valid rows only. */
export function engineeredDatasetStatistics(data: ParsedData, kind: InvestigationType): (EngineeredFeature & {n: number})[] {
  if (data.series) return []
  const grouped = new Map<string,{prototype:EngineeredFeature; values:number[]}>()
  for (const row of data.rows) for (const f of engineerRecordFeatures(row,data,kind)) {
    if (!grouped.has(f.key)) grouped.set(f.key,{prototype:f,values:[]})
    grouped.get(f.key)!.values.push(f.value)
  }
  return [...grouped.values()].map(({prototype,values})=>({...prototype,value:summaryMedian(values),n:values.length}))
}

/** Selected experiment time-series features. Only compute from paired, valid samples.
 * Time-specific rates depend on the source time units; an explicit seconds unit is required.
 */
export function engineerSelectedTimeSeries(
  rows: DataRow[], data: ParsedData, kind: InvestigationType, mapping: Mapping,
): EngineeredFeature[] {
  if (data.series || !mapping.time || rows.length < 2 || !/(?:\(s\)|_s$|seconds?|sec|^time$|^time\s*$)/i.test(mapping.time)) return []
  const samples=rows.map(row=>({row,t:num(row[mapping.time])})).filter((v):v is {row:DataRow;t:number}=>v.t!==null).sort((a,b)=>a.t-b.t)
  if (samples.length < 3 || samples[0].t===samples[samples.length-1].t) return []
  const family=scientificProfile(kind).family
  const choices=family==='spacecraft'?['temperature','flameArea','co','co2','smokeConcentration']:
    family==='detection'?['opticalDensity','smokeConcentration','particleSize']:
    family==='droplet'?['dropletDiameter','radiance','temperature']:
    family==='solid'?['spread','temperature','smokeConcentration']:
    ['soot','temperature','radiance','flameLength']
  const result:EngineeredFeature[]=[]
  for (const key of choices) {
    const column=scientificColumn(data,key)
    if (!column) continue
    const valid=samples.map(s=>({t:s.t,v:num(s.row[column])})).filter((s):s is {t:number;v:number}=>s.v!==null)
    if (valid.length<3) continue
    const unit=scientificColumnUnit(column)
    const max=valid.reduce((a,b)=>b.v>a.v?b:a)
    const start=valid[0],end=valid[valid.length-1]
    if (family==='droplet' && key==='dropletDiameter') {
      const factor=lengthToMm(column)
      if (factor === null || valid.length < 3) continue
      const x=valid.map(p=>p.t),y=valid.map(p=>(p.v*factor)**2)
      const xm=x.reduce((a,b)=>a+b,0)/x.length, ym=y.reduce((a,b)=>a+b,0)/y.length
      const denom=x.reduce((sum,t)=>sum+(t-xm)**2,0)
      if (denom>0) {
        const slope=x.reduce((sum,t,i)=>sum+(t-xm)*(y[i]-ym),0)/denom
        if (slope<0) result.push({key:'k-from-measured-d2',label:'Fitted droplet K',value:-slope,unit:'mm²/s',
          method:'OLS negative slope of time vs liquid-droplet diameter²; model-fit diagnostic, not measured extinction',sourceColumns:[mapping.time,column]})
      }
    } else {
      const description=MEASUREMENTS_BY_KEY.get(key)?.label ?? column
      result.push({key:`peak-${key}`,label:`Peak ${description.toLowerCase()}`,value:max.v,unit,
        method:`Maximum of ${valid.length} uploaded time-aligned readings`,sourceColumns:[mapping.time,column]})
      result.push({key:`peak-time-${key}`,label:`Time to peak ${description.toLowerCase()}`,value:max.t-start.t,unit:'s',
        method:'Peak timestamp minus first recorded timestamp',sourceColumns:[mapping.time,column]})
      if (end.t>start.t)result.push({key:`net-rate-${key}`,label:`Mean net ${description.toLowerCase()} rate`,value:(end.v-start.v)/(end.t-start.t),
        unit:unit==='unit not specified'?'unit/s':`${unit}/s`,method:'(last sample − first sample)/(elapsed seconds); not a combustion rate law',sourceColumns:[mapping.time,column]})
    }
  }
  return result.slice(0,12)
}

/** A chart with one genuinely derived axis. Only upload-derived values appear here. */
export function buildEngineeredCharts(data:ParsedData,kind:InvestigationType,mapping:Mapping):ScientificChart[] {
  if(data.series)return []
  const family=scientificProfile(kind).family
  /** featureAxis 'x' puts the engineered value on the horizontal axis (e.g. soot versus strain estimate). */
  const specs: {featureKey:string;xKey:string;title:string;featureAxis?:'x'|'y'}[] = family==='solid' ? [
      {featureKey:'spread-per-thickness',xKey:'flow',title:'Engineered: thickness-normalized spread versus forced flow'},
      {featureKey:'spread-per-thickness',xKey:'oxygen',title:'Engineered: thickness-normalized spread versus oxygen'},
    ] : family==='droplet' ? [
      {featureKey:'initial-d2',xKey:'burnTime',title:'Engineered: initial droplet d₀² versus recorded burn time'},
      {featureKey:'d2-ideal-time',xKey:'burnTime',title:'Engineered: idealized d²-law time versus recorded burn time'},
      {featureKey:'k-per-pressure',xKey:'oxygen',title:'Engineered: pressure-normalized K versus oxygen'},
    ] : family==='fundamental' ? [
      {featureKey:'oxygen-drop',xKey:'burnTime',title:'Engineered: O₂ before–after change versus burn duration'},
      {featureKey:'length-over-diameter',xKey:'fuelFlow',title:'Engineered: flame L/D versus fuel flow'},
      {featureKey:'oxygen-relative-drop',xKey:'fuelFlow',title:'Engineered: relative O₂ decrease versus fuel flow'},
      {featureKey:'radiative-fraction',xKey:'fuelFlow',title:'Engineered: radiative fraction versus fuel flow'},
      {featureKey:'strain-estimate',xKey:'soot',title:'Engineered: soot versus strain-rate estimate',featureAxis:'x'},
      {featureKey:'residence-estimate',xKey:'flameLength',title:'Engineered: flame length versus residence-time estimate',featureAxis:'x'},
    ] : family==='spacecraft' ? [
      {featureKey:'burned-area-fraction',xKey:'flow',title:'Engineered: burned area fraction versus airflow'},
      {featureKey:'mass-loss-fraction',xKey:'flow',title:'Engineered: mass-loss fraction versus airflow'},
      {featureKey:'mass-loss-fraction',xKey:'sampleSize',title:'Engineered: mass-loss fraction versus sample size'},
      {featureKey:'oxygen-drop',xKey:'burnTime',title:'Engineered: O₂ before–after change versus burn duration'},
    ] : []
  const charts:ScientificChart[]=[]
  for(const spec of specs){
    const otherColumn=scientificColumn(data,spec.xKey)
    if(!otherColumn)continue
    const featureOnX=spec.featureAxis==='x'
    let omitted=0,featureSample:EngineeredFeature|null=null
    const points:ScientificChartPoint[]=[]
    data.rows.forEach((row,rowIndex)=>{
      const other=num(row[otherColumn]),feat=engineerRecordFeatures(row,data,kind).find(item=>item.key===spec.featureKey)
      if(other===null||!feat){omitted++;return}
      featureSample=feat
      const rawId=mapping.experiment?row[mapping.experiment]:null
      const label=rawId==null||String(rawId)===''?`Uploaded row ${rowIndex+1}`:String(rawId)
      const groupingRaw=mapping.fuel?row[mapping.fuel]:null
      points.push({x:featureOnX?feat.value:other,y:featureOnX?other:feat.value,rowIndex,recordId:mapping.time?label:`row-${rowIndex+1}`,label,
        grouping:groupingRaw==null?'Uploaded records':String(groupingRaw)})
    })
    if(points.length<2||!featureSample)continue
    const feat=featureSample as EngineeredFeature
    charts.push({key:`${spec.featureKey}-vs-${spec.xKey}`,title:spec.title,
      xColumn:featureOnX?feat.label:otherColumn,yColumn:featureOnX?otherColumn:feat.label,
      xUnit:featureOnX?feat.unit:scientificColumnUnit(otherColumn),yUnit:featureOnX?scientificColumnUnit(otherColumn):feat.unit,
      method:`Derived feature: ${feat.method}. Only ${points.length} valid uploaded row pairs used. Not a predicted hazard threshold.`,points,omitted})
  }
  return charts
}

/** Descriptive per-curve statistics: never interpolate independent source series. */
export function engineerRecordedSeries(series:RecordedSeries):EngineeredFeature[] {
  if(series.points.length<2)return []
  const values=series.points.map(p=>p.value)
  const peak=series.points.reduce((a,b)=>b.value>a.value?b:a)
  const start=series.points[0],end=series.points[series.points.length-1]
  const result:EngineeredFeature[]=[
    {key:'series-peak',label:`Peak ${series.metric}`,value:peak.value,unit:series.unit,
      method:'Maximum of uploaded paired samples',sourceColumns:series.sourceColumns.map(c=>`column ${c+1}`)},
    {key:'series-peak-time',label:'Time to peak',value:peak.time-start.time,unit:'s',
      method:'Peak time minus first source timestamp',sourceColumns:series.sourceColumns.map(c=>`column ${c+1}`)},
    {key:'series-median',label:`Median ${series.metric}`,value:summaryMedian(values),unit:series.unit,
      method:'Median of uploaded paired samples',sourceColumns:series.sourceColumns.map(c=>`column ${c+1}`)},
  ]
  const duration=end.time-start.time
  if(duration>0){
    result.push({key:'series-net-rate',label:'Net mean rate',value:(end.value-start.value)/duration,unit:series.unit?`${series.unit}/s`:'unit/s',
      method:'(last − first value)/(last − first time); descriptive only',sourceColumns:series.sourceColumns.map(c=>`column ${c+1}`)})
    let integral=0
    for(let i=1;i<series.points.length;i++){
      const a=series.points[i-1],b=series.points[i]
      if(b.time>a.time)integral+=(b.value+a.value)/2*(b.time-a.time)
    }
    result.push({key:'series-integral',label:'Signal time integral',value:integral,unit:series.unit?`${series.unit}·s`:'unit·s',
      method:'Trapezoidal integral of uploaded samples; NOT a heat-release or energy claim',sourceColumns:series.sourceColumns.map(c=>`column ${c+1}`)})
  }
  return result
}

// ---------- Insight charts from the PSI key-measurement guide ----------
// Every chart below is computed from uploaded rows only. Investigation type picks
// WHICH insights to attempt; a chart silently disappears when its columns are absent.
export type InsightSection = 'Summary statistics' | 'Measured relationships' | 'Engineered features' | 'Time-resolved behaviour'
export const INSIGHT_SECTIONS: readonly InsightSection[] = ['Summary statistics','Measured relationships','Engineered features','Time-resolved behaviour']
interface InsightBase { key: string; title: string; section: InsightSection; method: string; insight: string }
export interface InsightScatterChart extends ScientificChart, InsightBase { kind: 'scatter' }
export interface InsightBarSeries { name: string; values: (number | null)[]; n: number[] }
export interface InsightBarChart extends InsightBase {
  kind: 'bar'; xLabel: string; yLabel: string; categories: string[]; series: InsightBarSeries[]; barmode: 'group' | 'stack'
}
export interface InsightLineTrace { name: string; x: number[]; y: number[]; dash?: boolean; markersOnly?: boolean; colorIndex?: number }
export interface InsightLineChart extends InsightBase { kind: 'line'; xLabel: string; yLabel: string; traces: InsightLineTrace[]; sourceColumn?: string }
export type InsightChart = InsightScatterChart | InsightBarChart | InsightLineChart
export interface InsightOptions {
  /** User-supplied optical-density threshold; time-to-threshold is never computed without it. */
  opticalDensityThreshold?: number
}

const YES_LABELS = ['yes','y','true','1'], NO_LABELS = ['no','n','false','0']
function explicitFlag(value: Cell | undefined): boolean | null {
  if (value == null) return null
  const text = String(value).trim().toLowerCase()
  if (YES_LABELS.includes(text)) return true
  if (NO_LABELS.includes(text)) return false
  // Numeric 0/1 flags as exported by spreadsheets and pandas ('1.0', '0.0').
  const n = num(value)
  return n === 1 ? true : n === 0 ? false : null
}
type BurnOutcome = 'Sustained burning' | 'Extinguished'
/** Reads only explicit outcome labels. An extinction label decides whether a flame went out; a 'burned' flag
 * only says it ignited, so burned = 1 never overrides extinguished = 1. When the file has an extinction column but
 * a row's value is missing (e.g. a FLEX 'disruption'), the outcome is unknown rather than 'sustained burning'. */
function outcomeReader(data: ParsedData): ((row: DataRow) => BurnOutcome | null) | null {
  const burned = scientificColumn(data,'burned'), extinct = scientificColumn(data,'extinction')
  if (!burned && !extinct) return null
  return (row) => {
    const e = extinct ? explicitFlag(row[extinct]) : null
    if (e !== null) return e ? 'Extinguished' : 'Sustained burning'
    // Without an extinction column, burned = 0 / 1 is the only outcome available. With one, a test that never
    // ignited is not an extinction, so it stays unknown here.
    if (extinct) return null
    const b = burned ? explicitFlag(row[burned]) : null
    return b === null ? null : b ? 'Sustained burning' : 'Extinguished'
  }
}
function shortUnit(unit: string): string {
  if (!unit || unit === 'unit not specified') return ''
  return /mole fraction/i.test(unit) ? 'mole fraction' : unit
}
const withUnit = (label: string, unit: string) => { const u = shortUnit(unit); return u ? `${label} [${u}]` : label }
const measurementLabel = (key: string, fallback = key) => MEASUREMENTS_BY_KEY.get(key)?.label ?? fallback

/** Exact levels when a condition has ≤ 6 distinct values, otherwise quartile ranges. */
function levelBins(values: number[], unit: string): { label: (v: number) => string; order: string[] } {
  const u = shortUnit(unit), suffix = u ? ` ${u}` : ''
  const distinct = [...new Set(values.map((v) => Number(v.toPrecision(4))))].sort((a,b) => a-b)
  if (distinct.length <= 6) {
    const label = (v: number) => `${formatInsightNumber(Number(v.toPrecision(4)))}${suffix}`
    return { label, order: distinct.map(label) }
  }
  const sorted = [...values].sort((a,b) => a-b)
  const q = (p: number) => sorted[Math.min(sorted.length-1, Math.floor(p*(sorted.length-1)))]
  const edges = [q(0),q(0.25),q(0.5),q(0.75),q(1)]
  const names = edges.slice(0,-1).map((lo,i) => `${formatInsightNumber(lo)}–${formatInsightNumber(edges[i+1])}${suffix}`)
  const label = (v: number) => { for (let i = 1; i < 4; i++) if (v < edges[i]) return names[i-1]; return names[3] }
  return { label, order: [...new Set(names)] }
}

type Aggregate = 'median' | 'mean' | 'min' | 'max' | 'percent' | 'count'
function aggregate(values: number[], how: Aggregate): number {
  if (how === 'count') return values.length
  if (how === 'median') return summaryMedian(values)
  if (how === 'min') return Math.min(...values)
  if (how === 'max') return Math.max(...values)
  const mean = values.reduce((a,b) => a+b, 0)/values.length
  return how === 'percent' ? 100*mean : mean
}
interface BarEntry { category: string; series: string; value: number }
const naturalSort = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })
function groupedBars(entries: BarEntry[], how: Aggregate, categoryOrder?: string[], seriesOrder?: string[]) {
  const cells = new Map<string, Map<string, number[]>>()
  for (const e of entries) {
    if (!cells.has(e.category)) cells.set(e.category, new Map())
    const row = cells.get(e.category)!
    if (!row.has(e.series)) row.set(e.series, [])
    row.get(e.series)!.push(e.value)
  }
  const categories = (categoryOrder ?? [...cells.keys()].sort(naturalSort)).filter((c) => cells.has(c)).slice(0, 30)
  const seriesNames = (seriesOrder ?? [...new Set(entries.map((e) => e.series))].sort(naturalSort))
  const series: InsightBarSeries[] = seriesNames.map((name) => ({
    name,
    values: categories.map((c) => { const v = cells.get(c)?.get(name); return v?.length ? aggregate(v, how) : null }),
    n: categories.map((c) => cells.get(c)?.get(name)?.length ?? 0),
  })).filter((s) => s.n.some((n) => n > 0))
  return { categories, series }
}
function barInsight(categories: string[], series: InsightBarSeries[], unit: string, word: string): string {
  const cells = series.flatMap((s) => s.values.map((v,i) => ({ v, c: categories[i], s: s.name, n: s.n[i] }))).filter((c): c is {v:number;c:string;s:string;n:number} => c.v !== null)
  if (!cells.length) return ''
  const u = shortUnit(unit), fmt = (v: number) => `${formatInsightNumber(v)}${u ? ` ${u}` : ''}`
  const name = (c: {c:string;s:string}) => series.length > 1 ? `${c.c} · ${c.s}` : c.c
  const hi = cells.reduce((a,b) => b.v > a.v ? b : a), lo = cells.reduce((a,b) => b.v < a.v ? b : a)
  if (cells.length === 1) return `${name(hi)}: ${fmt(hi.v)} (n=${hi.n}).`
  if (hi.v === lo.v) return `All ${cells.length} groups: ${fmt(hi.v)}.`
  return `Highest ${word}: ${name(hi)} = ${fmt(hi.v)} (n=${hi.n}). Lowest: ${name(lo)} = ${fmt(lo.v)} (n=${lo.n}).`
}
function averageRanks(values: number[]): number[] {
  const order = values.map((v,i) => ({v,i})).sort((a,b) => a.v-b.v)
  const ranks = new Array<number>(values.length)
  for (let i = 0; i < order.length;) {
    let j = i
    while (j+1 < order.length && order[j+1].v === order[i].v) j++
    for (let k = i; k <= j; k++) ranks[order[k].i] = (i+j)/2 + 1
    i = j+1
  }
  return ranks
}
function spearman(xs: number[], ys: number[]): number | null {
  if (xs.length < 3 || xs.length !== ys.length) return null
  const rx = averageRanks(xs), ry = averageRanks(ys)
  const mx = rx.reduce((a,b) => a+b, 0)/rx.length, my = ry.reduce((a,b) => a+b, 0)/ry.length
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < rx.length; i++) { sxy += (rx[i]-mx)*(ry[i]-my); sxx += (rx[i]-mx)**2; syy += (ry[i]-my)**2 }
  return sxx > 0 && syy > 0 ? sxy/Math.sqrt(sxx*syy) : null
}
function scatterInsight(chart: ScientificChart): string {
  const rho = spearman(chart.points.map((p) => p.x), chart.points.map((p) => p.y))
  if (rho === null) return `${chart.points.length} paired uploaded rows; too few or constant values for a rank correlation.`
  if (Math.abs(rho) < 0.1) return `${chart.points.length} paired rows. Spearman ρ = ${rho.toFixed(2)}: no clear monotonic association.`
  const strength = Math.abs(rho) < 0.3 ? 'weak' : Math.abs(rho) < 0.6 ? 'moderate' : 'strong'
  const direction = rho > 0 ? 'positive' : 'negative'
  return `${chart.points.length} paired rows. Spearman ρ = ${rho.toFixed(2)}: ${strength} ${direction} monotonic association (descriptive, not causal).`
}
function olsSlope(x: number[], y: number[]): { slope: number; intercept: number } | null {
  if (x.length < 3) return null
  const xm = x.reduce((a,b) => a+b, 0)/x.length, ym = y.reduce((a,b) => a+b, 0)/y.length
  const denom = x.reduce((s,t) => s+(t-xm)**2, 0)
  if (denom <= 0) return null
  const slope = x.reduce((s,t,i) => s+(t-xm)*(y[i]-ym), 0)/denom
  return { slope, intercept: ym - slope*xm }
}

/** Test identity used for per-test summaries. Never invents a test ID. */
function entityKey(row: DataRow, index: number, mapping: Mapping): string {
  const id = mapping.experiment ? row[mapping.experiment] : null
  if (id != null && String(id).trim() !== '') return String(id)
  return mapping.time ? 'Uploaded session (test ID not supplied)' : `Row ${index+1}`
}
function timeUnitOf(column: string): string {
  if (/\(s\)|_s$|\bsec(?:onds?)?\b|^time\s*$/i.test(column)) return 's'
  const unit = scientificColumnUnit(column)
  return unit === 'unit not specified' ? 'time unit as supplied' : unit
}
type Sample = { t: number; v: number }
function samplesByEntity(data: ParsedData, mapping: Mapping, column: string): Map<string, Sample[]> {
  const result = new Map<string, Sample[]>()
  if (!mapping.time || !column) return result
  data.rows.forEach((row, index) => {
    const t = num(row[mapping.time]), v = num(row[column])
    if (t === null || v === null) return
    const key = entityKey(row, index, mapping)
    if (!result.has(key)) result.set(key, [])
    result.get(key)!.push({ t, v })
  })
  for (const [key, list] of result) {
    list.sort((a,b) => a.t-b.t)
    if (list.length < 3 || list[0].t === list[list.length-1].t) result.delete(key)
  }
  return result
}
const peakOf = (list: Sample[]) => list.reduce((a,b) => b.v > a.v ? b : a)

export function buildInsightCharts(data: ParsedData, kind: InvestigationType, mapping: Mapping, options: InsightOptions = {}): InsightChart[] {
  if (data.layout === 'paired_series') return []
  const timeCharts = timeResolvedCharts(data, kind, mapping, options)
  const coveredByLines = new Set(timeCharts.flatMap((c) => c.kind === 'line' && c.sourceColumn ? [c.sourceColumn] : []))
  const timeColumn = scientificColumn(data,'time')
  const scatter: InsightChart[] = buildScientificCharts(data, kind, mapping)
    .filter((c) => !((c.xColumn === mapping.time || c.xColumn === timeColumn) && coveredByLines.has(c.yColumn)))
    .map((c) => ({ ...c, kind: 'scatter', section: 'Measured relationships', insight: scatterInsight(c) }))
  const engineered: InsightChart[] = buildEngineeredCharts(data, kind, mapping)
    .map((c) => ({ ...c, key: `eng-${c.key}`, kind: 'scatter', section: 'Engineered features', insight: scatterInsight(c) }))
  const seen = new Set<string>()
  return [...summaryCharts(data, kind, mapping), ...scatter, ...engineered, ...timeCharts]
    .filter((c) => !seen.has(c.key) && !!seen.add(c.key))
}

function summaryCharts(data: ParsedData, kind: InvestigationType, mapping: Mapping): InsightChart[] {
  const family = scientificProfile(kind).family
  const rows = data.rows
  const col = (key: string) => scientificColumn(data, key)
  const unitOf = (column: string) => scientificColumnUnit(column)
  const materialColumn = mapping.fuel || col('material')
  const materialLabel = materialColumn ? 'Material / fuel (as uploaded)' : 'Uploaded records'
  const materialOf = (row: DataRow) => {
    const raw = materialColumn ? row[materialColumn] : null
    return raw == null || String(raw).trim() === '' ? 'All uploaded records' : String(raw)
  }
  const charts: InsightChart[] = []
  const bar = (spec: {
    key: string; title: string; xLabel: string; yLabel: string; unit: string; entries: BarEntry[]; how: Aggregate
    method: string; word?: string; stack?: boolean; categoryOrder?: string[]; seriesOrder?: string[]; sort?: 'asc' | 'desc'
    section?: InsightSection
  }) => {
    if (!spec.entries.length) return
    let { categories, series } = groupedBars(spec.entries, spec.how, spec.categoryOrder, spec.seriesOrder)
    if (!categories.length || !series.length) return
    if (spec.sort && series.length === 1) {
      const order = categories.map((c,i) => ({ c, i, v: series[0].values[i] ?? Infinity })).sort((a,b) => spec.sort === 'asc' ? a.v-b.v : b.v-a.v)
      categories = order.map((o) => o.c)
      series = [{ ...series[0], values: order.map((o) => series[0].values[o.i]), n: order.map((o) => series[0].n[o.i]) }]
    }
    charts.push({ kind: 'bar', key: spec.key, title: spec.title, section: spec.section ?? 'Summary statistics',
      xLabel: spec.xLabel, yLabel: withUnit(spec.yLabel, spec.unit), categories, series, barmode: spec.stack ? 'stack' : 'group',
      method: spec.method, insight: barInsight(categories, series, spec.unit, spec.word ?? spec.how) })
  }
  /** Median/max/etc. of one numeric column per material. */
  const byMaterial = (key: string, measureKey: string, title: string, how: Aggregate, method: string, word?: string) => {
    const column = col(measureKey)
    if (!column) return
    bar({ key, title, xLabel: materialLabel, yLabel: `${how === 'max' ? 'Peak' : how === 'mean' ? 'Mean' : how === 'min' ? 'Minimum' : 'Median'} ${measurementLabel(measureKey, column).toLowerCase()}`,
      unit: unitOf(column), how, method, word,
      entries: rows.flatMap((row) => { const v = num(row[column]); return v === null ? [] : [{ category: materialOf(row), series: column, value: v }] }) })
  }
  /** One value per test (entity), e.g. peak gas concentration. */
  const byTest = (key: string, measureKey: string, title: string, how: Aggregate, method: string) => {
    const column = col(measureKey)
    if (!column) return
    bar({ key, title, xLabel: mapping.experiment ? `Test (${mapping.experiment})` : 'Uploaded test / row', yLabel: `${how === 'max' ? 'Peak' : 'Median'} ${measurementLabel(measureKey, column).toLowerCase()}`,
      unit: unitOf(column), how, method,
      entries: rows.flatMap((row, i) => { const v = num(row[column]); return v === null ? [] : [{ category: entityKey(row, i, mapping), series: column, value: v }] }) })
  }
  /** Engineered feature aggregated per category. */
  const featureBar = (key: string, featureKey: string, title: string, how: Aggregate, categoryOf: (row: DataRow, i: number) => string, xLabel: string) => {
    let sample: EngineeredFeature | null = null
    const entries = rows.flatMap((row, i) => {
      const f = engineerRecordFeatures(row, data, kind).find((item) => item.key === featureKey)
      if (!f) return []
      sample = f
      return [{ category: categoryOf(row, i), series: f.label, value: f.value }]
    })
    if (!sample) return
    const f = sample as EngineeredFeature
    bar({ key, title, xLabel, yLabel: f.label, unit: f.unit, entries, how, section: 'Engineered features',
      method: `Derived per row: ${f.method}. Aggregated with the ${how} of valid rows.` })
  }

  const outcome = outcomeReader(data)
  const oxygen = col('oxygen'), flow = col('flow')

  // ----- Solid flammability & flame spread -----
  if (family === 'solid') {
    const spread = col('spread')
    const catColumn = oxygen || flow
    if (spread && catColumn) {
      const serColumn = oxygen && flow ? flow : ''
      const catBins = levelBins(finiteValues(rows, catColumn), unitOf(catColumn))
      const serBins = serColumn ? levelBins(finiteValues(rows, serColumn), unitOf(serColumn)) : null
      const entries = rows.flatMap((row) => {
        const s = num(row[spread]), c = num(row[catColumn]), f = serColumn ? num(row[serColumn]) : null
        if (s === null || c === null || (serColumn && f === null)) return []
        return [{ category: catBins.label(c), series: serBins ? `Flow ${serBins.label(f!)}` : 'All flows', value: s }]
      })
      const common = { xLabel: withUnit(oxygen ? 'Oxygen level' : 'Flow speed', unitOf(catColumn)), unit: unitOf(spread), entries,
        categoryOrder: catBins.order, seriesOrder: serBins ? serBins.order.map((l) => `Flow ${l}`) : ['All flows'] }
      bar({ ...common, key: 'solid-median-spread', title: `Median flame spread by ${oxygen ? 'oxygen level' : 'flow speed'}${serColumn ? ' and flow speed' : ''}`,
        yLabel: 'Median flame spread rate', how: 'median',
        method: 'Medians of uploaded rows grouped by recorded condition levels (exact values when ≤ 6 distinct, otherwise quartile ranges). Material and thickness are not controlled.' })
      bar({ ...common, key: 'solid-mean-spread', title: `Mean flame spread by ${oxygen ? 'oxygen level' : 'flow speed'}${serColumn ? ' and flow speed' : ''}`,
        yLabel: 'Mean flame spread rate', how: 'mean',
        method: 'Arithmetic means of uploaded rows per condition level; sensitive to outliers, compare with the median view.' })
    }
    byMaterial('solid-peak-hrr', 'hrr', 'Peak heat release rate by material', 'max', 'Highest source-reported HRR per material; HRR is never estimated from O₂ alone.', 'peak')
    byMaterial('solid-ignition', 'ignitionTime', 'Median time to ignition by material', 'median', 'Median of source-reported ignition delays; heating conditions are not controlled.')
  }

  // ----- Outcome-based flammability limits (solid + droplet) -----
  if (outcome && (family === 'solid' || family === 'droplet')) {
    const labelled = rows.map((row, i) => ({ row, i, o: outcome(row) })).filter((r): r is { row: DataRow; i: number; o: BurnOutcome } => r.o !== null)
    if (labelled.length) {
      bar({ key: 'outcome-counts', title: 'Tests that extinguished versus continued burning', xLabel: materialLabel, yLabel: 'Number of tests', unit: '',
        entries: labelled.map((r) => ({ category: materialOf(r.row), series: r.o, value: 1 })), how: 'count', stack: true,
        seriesOrder: ['Sustained burning', 'Extinguished'], word: 'count',
        method: 'Counts of explicit Yes/No outcome labels only; blanks and other labels are excluded. Not a fitted extinction probability.' })
    }
    if (oxygen) {
      const withO2 = labelled.filter((r) => num(r.row[oxygen]) !== null)
      const burning = withO2.filter((r) => r.o === 'Sustained burning')
      bar({ key: 'min-o2-burning', title: `Lowest tested O₂ that still sustained ${family === 'droplet' ? 'droplet ' : ''}burning, by ${materialColumn ? 'material' : 'dataset'}`,
        xLabel: materialLabel, yLabel: 'Lowest O₂ with sustained burning', unit: unitOf(oxygen), how: 'min', word: 'minimum O₂',
        entries: burning.map((r) => ({ category: materialOf(r.row), series: 'Lowest tested O₂ with burning', value: num(r.row[oxygen])! })),
        method: 'Minimum oxygen among tests explicitly labelled as sustained burning. Bounded by the tested grid; NOT a limiting oxygen index.' })
      if (withO2.length) {
        const o2Bins = levelBins(withO2.map((r) => num(r.row[oxygen])!), unitOf(oxygen))
        const flowBins = flow && family === 'solid' ? levelBins(finiteValues(rows, flow), unitOf(flow)) : null
        const entries = withO2.flatMap((r) => {
          const f = flowBins ? num(r.row[flow]) : null
          if (flowBins && f === null) return []
          return [{ category: o2Bins.label(num(r.row[oxygen])!), series: flowBins ? `Flow ${flowBins.label(f!)}` : 'All tests', value: r.o === 'Extinguished' ? 1 : 0 }]
        })
        bar({ key: 'extinction-frequency', title: `Observed extinction frequency by O₂ level${flowBins ? ' and flow' : ''}`,
          xLabel: withUnit('Oxygen level', unitOf(oxygen)), yLabel: 'Tests extinguished', unit: '%', how: 'percent', word: 'extinction share',
          entries, categoryOrder: o2Bins.order, seriesOrder: flowBins ? flowBins.order.map((l) => `Flow ${l}`) : ['All tests'], section: 'Engineered features',
          method: 'Empirical share of labelled tests that extinguished in each condition bin; descriptive frequency, not a calibrated extinction probability. Check n per bar.' })
      }
      if (flow && family === 'solid') {
        const points = withO2.flatMap((r) => {
          const f = num(r.row[flow]); if (f === null) return []
          const id = mapping.experiment ? r.row[mapping.experiment] : null
          return [{ x: num(r.row[oxygen])!, y: f, rowIndex: r.i, recordId: mapping.time ? (id == null ? 'uploaded-session (test ID not supplied)' : String(id)) : `row-${r.i+1}`,
            label: id == null || id === '' ? `Uploaded row ${r.i+1}` : String(id), grouping: r.o }]
        })
        if (points.length >= 2) {
          const burnFlows = points.filter((p) => p.grouping === 'Sustained burning').map((p) => p.y)
          const extFlows = points.filter((p) => p.grouping === 'Extinguished').map((p) => p.y)
          const fu = shortUnit(unitOf(flow))
          charts.push({ kind: 'scatter', key: 'outcome-map', title: 'Burning outcome map: oxygen × forced flow', section: 'Engineered features',
            xColumn: oxygen, yColumn: flow, xUnit: unitOf(oxygen), yUnit: unitOf(flow), points, omitted: rows.length - points.length,
            method: 'Each point is a labelled test coloured by its reported outcome. Boundaries between colours suggest, but do not establish, blow-off or limiting conditions.',
            insight: `${burnFlows.length} burning, ${extFlows.length} extinguished.${burnFlows.length ? ` Highest flow with burning: ${formatInsightNumber(Math.max(...burnFlows))}${fu ? ` ${fu}` : ''}.` : ''}${extFlows.length ? ` Lowest flow with extinction: ${formatInsightNumber(Math.min(...extFlows))}${fu ? ` ${fu}` : ''}.` : ''} Bounds on the tested grid, not a critical blow-off velocity.` })
        }
      }
    }
  }

  // ----- Droplet combustion & suppressants -----
  if (family === 'droplet') {
    const k = col('burnRate')
    if (k) {
      const o2Bins = oxygen ? levelBins(finiteValues(rows, oxygen), unitOf(oxygen)) : null
      bar({ key: 'droplet-mean-k', title: `Average burning-rate constant K by fuel${oxygen ? ' and oxygen level' : ''}`,
        xLabel: materialLabel, yLabel: 'Mean K', unit: unitOf(k), how: 'mean', word: 'mean K',
        seriesOrder: o2Bins ? o2Bins.order.map((l) => `O₂ ${l}`) : ['All O₂'],
        entries: rows.flatMap((row) => {
          const v = num(row[k]), o = oxygen ? num(row[oxygen]) : null
          if (v === null || (oxygen && o === null)) return []
          return [{ category: materialOf(row), series: o2Bins ? `O₂ ${o2Bins.label(o!)}` : 'All O₂', value: v }]
        }),
        method: 'Arithmetic mean of K values present in an uploaded source column; K is not fitted here. Pressure and diameter are not controlled.' })
    }
    const cool = col('coolFlame')
    if (cool) bar({ key: 'cool-flame-share', title: 'Share of tests with a reported cool flame after visible extinction', xLabel: materialLabel,
      yLabel: 'Tests with cool flame', unit: '%', how: 'percent', word: 'cool-flame share',
      entries: rows.flatMap((row) => { const f = explicitFlag(row[cool]); return f === null ? [] : [{ category: materialOf(row), series: 'Cool flame reported', value: f ? 1 : 0 }] }),
      method: 'Share among rows with explicit Yes/No cool-flame labels; blanks excluded. Cool flames are never inferred from other channels.' })
    const agent = col('suppressantType'), metric = col('burnTime') || k
    if (agent && metric) bar({ key: 'suppressant-ranking', title: `Suppressant ranking by median ${metric === k ? 'K' : 'burn time'}`,
      xLabel: `Suppressant / diluent (${agent})`, yLabel: `Median ${metric === k ? 'K' : 'burn time'}`, unit: unitOf(metric), how: 'median', sort: 'asc',
      entries: rows.flatMap((row) => { const a = row[agent], v = num(row[metric]); return a == null || String(a).trim() === '' || v === null ? [] : [{ category: String(a), series: metric, value: v }] }),
      method: `Agents sorted from lowest to highest median ${metric === k ? 'K (slower burning)' : 'burn time (flame ended sooner)'}. Concentration, fuel and oxygen are not controlled; a descriptive ranking only.` })
    const radiant = col('soot') ? 'soot' : col('radiance') ? 'radiance' : ''
    if (radiant) byMaterial('droplet-peak-radiation', radiant, `Peak ${radiant === 'soot' ? 'soot volume fraction' : 'luminosity'} by fuel`, 'max',
      'Highest uploaded value per fuel; luminosity is a radiative proxy, not soot volume fraction.', 'peak')
    byMaterial('droplet-burn-time', 'burnTime', 'Median time to visible extinction by fuel', 'median', 'Median of recorded burn durations; cool-flame persistence may continue after visible extinction.')
    featureBar('droplet-k-per-p', 'k-per-pressure', 'Median pressure-normalized K by fuel', 'median', (row) => materialOf(row), materialLabel)
  }

  // ----- Large-scale spacecraft fires -----
  if (family === 'spacecraft') {
    for (const gas of ['co','co2','hcl','hf'] as const) byTest(`peak-${gas}`, gas, `Peak ${measurementLabel(gas).replace(/ concentration$/,'').replace(/\s*\(.*\)$/,'')} by test`, 'max',
      'Highest recorded value per test; no toxicity or exposure threshold implied.')
    byTest('peak-temperature-test', 'temperature', 'Peak temperature by test', 'max', 'Highest recorded temperature per test; check sensor location and calibration.')
    featureBar('o2-drop-test', 'oxygen-drop', 'O₂ before–after change by test', 'median', (row, i) => entityKey(row, i, mapping), 'Test')
    featureBar('mass-loss-test', 'mass-loss-fraction', 'Mass-loss fraction by material', 'median', (row) => materialOf(row), materialLabel)
    featureBar('burned-area-test', 'burned-area-fraction', 'Burned area fraction by material', 'median', (row) => materialOf(row), materialLabel)
  }

  // ----- Smoke detection & aerosols -----
  if (family === 'detection') {
    byMaterial('particle-size-material', 'particleSize', 'Characteristic (median) particle size by source material', 'median', 'Median of uploaded particle-size values per material; distribution moments need the full size distribution.')
    byMaterial('smoke-peak-material', 'smokeConcentration', 'Peak aerosol concentration by source material', 'max', 'Highest recorded concentration per material. True smoke yield needs mass-loss data; this is a proxy only.', 'peak')
    byMaterial('od-peak-material', 'opticalDensity', 'Peak optical density by source material', 'max', 'Highest recorded optical density per material; no detector alarm implied.', 'peak')
  }

  // ----- Fundamental flames / soot -----
  if (family === 'fundamental') {
    const soot = col('soot')
    if (soot) {
      const entries = rows.flatMap((row) => { const v = num(row[soot]); return v === null ? [] : [{ category: materialOf(row), series: 'x', value: v }] })
      const mean = groupedBars(entries, 'mean'), peak = groupedBars(entries, 'max', mean.categories)
      if (mean.categories.length) {
        const series = [{ ...mean.series[0], name: 'Mean' }, { ...peak.series[0], name: 'Peak' }].filter((s) => s.values)
        charts.push({ kind: 'bar', key: 'soot-by-fuel', title: 'Average and peak soot volume fraction by fuel', section: 'Summary statistics',
          xLabel: materialLabel, yLabel: withUnit('Soot volume fraction', unitOf(soot)), categories: mean.categories, series, barmode: 'group',
          method: 'Mean and maximum of uploaded soot values per fuel. Luminosity alone is not soot volume fraction.',
          insight: barInsight(mean.categories, [series[1]], unitOf(soot), 'peak') })
      }
    }
    byMaterial('smoke-point-fuel', 'smokePoint', 'Smoke point by fuel', 'median', 'Median of source-reported smoke-point values per fuel; never inferred from soot concentration.')
    byMaterial('peak-temp-fuel', 'temperature', 'Peak flame temperature by fuel', 'max', 'Highest uploaded temperature per fuel; measured and adiabatic temperatures are not equivalent.', 'peak')
    featureBar('ld-by-fuel', 'length-over-diameter', 'Median flame length / burner diameter by fuel', 'median', (row) => materialOf(row), materialLabel)
    const length = col('flameLength'), fuelFlow = col('fuelFlow')
    if (length && fuelFlow) {
      const flows = finiteValues(rows, fuelFlow), bins = levelBins(flows, unitOf(fuelFlow))
      const buckets = new Map<string, Map<string, { x: number[]; y: number[] }>>()
      rows.forEach((row) => {
        const x = num(row[fuelFlow]), y = num(row[length]); if (x === null || y === null) return
        const fuel = materialOf(row), level = bins.label(x)
        if (!buckets.has(fuel)) buckets.set(fuel, new Map())
        const b = buckets.get(fuel)!; if (!b.has(level)) b.set(level, { x: [], y: [] })
        b.get(level)!.x.push(x); b.get(level)!.y.push(y)
      })
      const traces: InsightLineTrace[] = [...buckets.entries()].slice(0, 10).map(([fuel, levels]) => {
        const pts = bins.order.filter((l) => levels.has(l)).map((l) => { const v = levels.get(l)!; return { x: v.x.reduce((a,b) => a+b, 0)/v.x.length, y: v.y.reduce((a,b) => a+b, 0)/v.y.length } })
        return { name: fuel, x: pts.map((p) => p.x), y: pts.map((p) => p.y) }
      }).filter((t) => t.x.length >= 2)
      if (traces.length) {
        const slopes = traces.map((t) => ({ name: t.name, fit: olsSlope(t.x, t.y) })).filter((s) => s.fit)
        charts.push({ kind: 'line', key: 'mean-length-vs-flow', title: 'Mean luminous flame length versus fuel flow rate', section: 'Summary statistics',
          xLabel: withUnit(fuelFlow, unitOf(fuelFlow)), yLabel: withUnit('Mean luminous flame length', unitOf(length)), traces,
          method: 'Rows grouped into fuel-flow levels per fuel; each point is the mean flow and mean length of its level. Normal and inverse diffusion flames must not be pooled.',
          insight: slopes.length ? slopes.map((s) => `${s.name}: ${formatInsightNumber(s.fit!.slope)} ${shortUnit(unitOf(length)) || 'length unit'} per ${shortUnit(unitOf(fuelFlow)) || 'flow unit'}`).join('; ') + ' (descriptive linear slope).' : '' })
      }
    }
  }
  return charts
}

function timeResolvedCharts(data: ParsedData, kind: InvestigationType, mapping: Mapping, options: InsightOptions): InsightChart[] {
  if (!mapping.time) return []
  const family = scientificProfile(kind).family
  const tUnit = timeUnitOf(mapping.time)
  const xLabel = withUnit(mapping.time, tUnit)
  const charts: InsightChart[] = []
  const channels = family === 'spacecraft' ? ['flameArea','flameLength','temperature','co','co2','oxygen','hcl','hf','smokeConcentration','opticalDensity']
    : family === 'detection' ? ['opticalDensity','smokeConcentration','particleSize']
    : family === 'droplet' ? ['radiance','temperature','soot','flameDiameter']
    : family === 'solid' ? ['spread','temperature','hrr','preheat','smokeConcentration']
    : family === 'fundamental' ? ['soot','temperature','flameLength','radiance']
    : ['temperature','pressure','oxygen']
  const perTestBar = (key: string, title: string, yLabel: string, unit: string, values: { name: string; v: number }[], method: string, word: string, section: InsightSection = 'Time-resolved behaviour') => {
    if (!values.length) return
    const categories = values.map((v) => v.name).slice(0, 30)
    const series = [{ name: yLabel, values: values.slice(0, 30).map((v) => v.v), n: values.slice(0, 30).map(() => 1) }]
    charts.push({ kind: 'bar', key, title, section, xLabel: mapping.experiment ? `Test (${mapping.experiment})` : 'Uploaded session', yLabel: withUnit(yLabel, unit),
      categories, series, barmode: 'group', method, insight: barInsight(categories, series, unit, word) })
  }
  const done = new Set<string>()
  for (const key of channels) {
    const column = scientificColumn(data, key)
    if (!column || done.has(column)) continue
    done.add(column)
    const groups = samplesByEntity(data, mapping, column)
    if (!groups.size) continue
    const unit = scientificColumnUnit(column), label = measurementLabel(key, column)
    const entries = [...groups.entries()].slice(0, 10)
    const peaks = entries.map(([name, list]) => ({ name, peak: peakOf(list), start: list[0] }))
    const top = peaks.reduce((a,b) => b.peak.v > a.peak.v ? b : a)
    const u = shortUnit(unit)
    charts.push({ kind: 'line', key: `ts-${key}`, title: `${label} over time, by test`, section: 'Time-resolved behaviour', sourceColumn: column,
      xLabel, yLabel: withUnit(label, unit), traces: entries.map(([name, list]) => ({ name, x: list.map((s) => s.t), y: list.map((s) => s.v) })),
      method: `Source-recorded samples grouped by test${groups.size > 10 ? ' (first 10 tests shown)' : ''}; no interpolation or smoothing. Sensor position and calibration must be checked.`,
      insight: `Highest peak: ${top.name} = ${formatInsightNumber(top.peak.v)}${u ? ` ${u}` : ''} at ${formatInsightNumber(top.peak.t - top.start.t)} ${tUnit} after the first sample.` })

    const list = [...groups.entries()]
    if (family === 'spacecraft' && (key === 'flameArea' || key === 'flameLength') && !done.has('flame-growth')) {
      done.add('flame-growth')
      perTestBar('time-to-max-flame', 'Time to maximum flame size, by test', 'Time to maximum flame size', tUnit,
        list.map(([name, s]) => ({ name, v: peakOf(s).t - s[0].t })), 'Peak timestamp minus first recorded timestamp per test; descriptive, not a fire-growth prediction.', 'time to peak', 'Summary statistics')
      perTestBar('flame-growth-rate', 'Mean flame growth rate to peak, by test', `${label} growth rate`, u ? `${u}/${tUnit}` : `unit/${tUnit}`,
        list.flatMap(([name, s]) => { const p = peakOf(s); return p.t > s[0].t ? [{ name, v: (p.v - s[0].v)/(p.t - s[0].t) }] : [] }),
        '(peak − first value)/(time of peak − first time); average growth, not an instantaneous rate.', 'growth rate', 'Engineered features')
    }
    if (key === 'temperature' && (family === 'spacecraft' || family === 'fundamental' || family === 'solid')) {
      perTestBar('temp-rise-rate', 'Mean temperature rise rate to peak, by test', 'Temperature rise rate', u ? `${u}/${tUnit}` : `unit/${tUnit}`,
        list.flatMap(([name, s]) => { const p = peakOf(s); return p.t > s[0].t ? [{ name, v: (p.v - s[0].v)/(p.t - s[0].t) }] : [] }),
        '(peak − first temperature)/(time to peak); descriptive mean heating rate.', 'rise rate', 'Engineered features')
    }
    if (key === 'oxygen' && family === 'spacecraft') {
      perTestBar('o2-drawdown', 'O₂ drawdown during each test', 'O₂ drawdown (first − minimum)', unit,
        list.map(([name, s]) => ({ name, v: s[0].v - Math.min(...s.map((p) => p.v)) })),
        'First recorded O₂ minus the lowest recorded O₂. A concentration change, NOT total oxygen mass consumed (that needs calibrated flow and volume).', 'drawdown', 'Summary statistics')
    }
    if (key === 'hrr' && tUnit === 's') {
      const hu = (column.match(/\(([^)]+)\)/)?.[1] ?? '').trim()
      const energyUnit = /^kw$/i.test(hu) ? 'kJ' : /^w$/i.test(hu) ? 'J' : /^mw$/i.test(hu) ? 'MJ' : hu ? `${hu}·s` : 'unit·s'
      perTestBar('total-heat', 'Total heat released per test (∫HRR dt)', 'Total heat released', energyUnit,
        list.map(([name, s]) => { let total = 0; for (let i = 1; i < s.length; i++) total += (s[i].v + s[i-1].v)/2*(s[i].t - s[i-1].t); return { name, v: total } }),
        'Trapezoidal integral of uploaded HRR samples over recorded seconds. Requires calibrated HRR; never computed from O₂ alone.', 'total heat', 'Engineered features')
      perTestBar('peak-hrr-test', 'Peak heat release rate per test', 'Peak HRR', unit, list.map(([name, s]) => ({ name, v: peakOf(s).v })),
        'Highest recorded HRR sample per test.', 'peak HRR', 'Summary statistics')
    }
    if (key === 'opticalDensity') {
      perTestBar('od-max-rate', 'Fastest rise in optical density, by test', 'Maximum dOD/dt', u ? `${u}/${tUnit}` : `OD/${tUnit}`,
        list.map(([name, s]) => { let best = -Infinity; for (let i = 1; i < s.length; i++) if (s[i].t > s[i-1].t) best = Math.max(best, (s[i].v - s[i-1].v)/(s[i].t - s[i-1].t)); return { name, v: best } }).filter((v) => Number.isFinite(v.v)),
        'Largest change between consecutive samples divided by their time gap; sensitive to noise. How fast visibility is lost.', 'rate', 'Engineered features')
      const threshold = options.opticalDensityThreshold
      if (threshold !== undefined && threshold > 0) {
        const reached = list.flatMap(([name, s]) => { const hit = s.find((p) => p.v >= threshold); return hit ? [{ name, v: hit.t - s[0].t }] : [] })
        const missed = list.length - reached.length
        perTestBar('od-threshold-time', `Time to reach optical density ${formatInsightNumber(threshold)}`, 'Time to threshold', tUnit, reached,
          `First sample at or above the user-supplied threshold, minus the first timestamp.${missed ? ` ${missed} test(s) never reached it and are not shown.` : ''} Not a qualified detector alarm.`, 'time', 'Summary statistics')
      }
    }
    if (key === 'smokeConcentration' && (family === 'detection' || family === 'spacecraft')) {
      perTestBar('smoke-decay', 'Smoke decay time constant τ, by test', 'Decay time constant τ', tUnit,
        list.flatMap(([name, s]) => {
          const i = s.indexOf(peakOf(s)), tail = s.slice(i).filter((p) => p.v > 0)
          const fit = olsSlope(tail.map((p) => p.t), tail.map((p) => Math.log(p.v)))
          return fit && fit.slope < 0 ? [{ name, v: -1/fit.slope }] : []
        }),
        'Log-linear fit of post-peak concentration, assuming exponential decay (c ∝ e^(−t/τ)). Describes transport/dilution in this test only.', 'τ', 'Engineered features')
    }
  }

  // Droplet d² law: only from LIQUID droplet diameter, never flame diameter.
  const dropletColumn = family === 'droplet' ? scientificColumn(data, 'dropletDiameter') : ''
  const factor = dropletColumn ? lengthToMm(dropletColumn) : null
  if (dropletColumn && factor !== null) {
    const groups = [...samplesByEntity(data, mapping, dropletColumn).entries()].slice(0, 8)
    const traces: InsightLineTrace[] = [], fits: { name: string; v: number }[] = []
    groups.forEach(([name, s], index) => {
      const x = s.map((p) => p.t), y = s.map((p) => (p.v*factor)**2)
      traces.push({ name: `${name} d²`, x, y, markersOnly: true, colorIndex: index })
      const fit = olsSlope(x, y)
      if (fit && fit.slope < 0) {
        fits.push({ name, v: -fit.slope })
        traces.push({ name: `${name} fit (K = ${formatInsightNumber(-fit.slope)})`, x: [x[0], x[x.length-1]], y: [fit.intercept + fit.slope*x[0], fit.intercept + fit.slope*x[x.length-1]], dash: true, colorIndex: index })
      }
    })
    if (traces.length) {
      charts.push({ kind: 'line', key: 'droplet-d2', title: 'Droplet d² versus time with fitted K', section: 'Engineered features', sourceColumn: dropletColumn,
        xLabel, yLabel: 'Droplet diameter² [mm²]', traces,
        method: 'd² from the uploaded liquid-droplet diameter column; dashed lines are ordinary least-squares fits whose negative slope is K. Model-fit diagnostic, not observed extinction.',
        insight: fits.length ? fits.map((f) => `${f.name}: K ≈ ${formatInsightNumber(f.v)} mm²/s`).join('; ') + '.' : 'No test shows a decreasing d² trend, so no K is reported.' })
      if (fits.length > 1) perTestBar('droplet-k-fit', 'Fitted burning-rate constant K by test', 'Fitted K', 'mm²/s', fits,
        'Negative OLS slope of d² versus time per test.', 'fitted K', 'Engineered features')
    }
  }
  return charts
}

export interface ExtractionPriorityItem { rank: number; label: string; columns: string[]; complete: boolean }
/** Group 5 extraction priority from the PSI guide (fundamental investigations only). */
export function extractionPriorityStatus(data: ParsedData, kind: InvestigationType): ExtractionPriorityItem[] {
  if (data.layout === 'paired_series' || scientificProfile(kind).family !== 'fundamental') return []
  const items: [string, string[], 'any' | 'all'][] = [
    ['Soot volume fraction (or luminosity)', ['soot','radiance'], 'any'],
    ['Smoke point', ['smokePoint'], 'any'],
    ['Luminous flame length', ['flameLength'], 'any'],
    ['Peak temperature', ['temperature'], 'any'],
    ['Fuel flow rate + burner diameter', ['fuelFlow','burnerDiameter'], 'all'],
  ]
  return items.map(([label, keys, rule], index) => {
    const columns = keys.map((key) => scientificColumn(data, key)).filter(Boolean)
    return { rank: index + 1, label, columns, complete: rule === 'all' ? columns.length === keys.length : columns.length > 0 }
  })
}

/** Suggest a reference profile only when its name literally occurs in the file name.
 * PSI numbers alone do not uniquely establish how a user's file is structured.
 */
export function suggestInvestigationType(filename:string):InvestigationType|null {
  const normalized=filename.toUpperCase().replace(/[_\s]+/g,'-')
  if(/CFI-G/.test(normalized)) return 'ACME-CFI-G'
  const match=INVESTIGATIONS.filter(type=>type!=='Other / unknown').sort((a,b)=>b.length-a.length).find(type=>{
    const token=type.toUpperCase().replace(/[_\s]+/g,'-')
    return normalized.includes(token)
  })
  if(match)return match
  return null
}
