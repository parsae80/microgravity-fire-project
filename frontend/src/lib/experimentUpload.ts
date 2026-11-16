/** All parsing is local to the browser; no uploaded measurements are sent to NASA or our API. */
export type Cell = string | number | boolean | null
export type DataRow = Record<string, Cell>
export type InvestigationType = 'ACME-CFI-G' | 'ACME-BRE' | 'ACME-E-FIELD' | 'FLEX' | 'FLEX-2' | 'CFI' | 'BASS' | 'BASS-II' | 'SPICE' | 'SLICE' | 'Saffire-I' | 'Saffire-II' | 'Saffire-III' | 'SAME' | 'SAME-R' | 'DAFT' | 'DAFT-2' | 'SoFIE' | 'SoFIE-GEL' | 'Saffire-IV' | 'Saffire-V' | 'Saffire-VI' | 'Other / unknown'
export const INVESTIGATIONS: InvestigationType[] = ['ACME-CFI-G','ACME-BRE','ACME-E-FIELD','FLEX','FLEX-2','CFI','BASS','BASS-II','SPICE','SLICE','Saffire-I','Saffire-II','Saffire-III','SAME','SAME-R','DAFT','DAFT-2','SoFIE','SoFIE-GEL','Saffire-IV','Saffire-V','Saffire-VI','Other / unknown']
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
  const time = match(numeric, [/^time[_ -]?(s|sec|seconds)?$/, /^elapsed[_ -]?time/, /^timestamp$/, /^t_s$/])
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
]

const MEASUREMENTS_BY_KEY = new Map(MEASUREMENT_DEFINITIONS.map((definition) => [definition.key,definition]))
const PROFILE_DEFS: Record<ScientificFamily, ScientificProfile> = {
  solid:{ family:'solid',title:'Solid material flammability & flame spread',description:'BASS / BASS-II / SoFIE: material, oxygen, forced-flow and spread measurements.',priorities:['material','oxygen','flow','flowDirection','thickness','sampleSize','spread','extinction','burned','burnTime','hrr','preheat','ignitionTime'],cautions:'A minimum tested oxygen concentration with burning is not a limiting oxygen index (LOI); an extinction fraction requires an explicitly reported outcome.'},
  droplet:{ family:'droplet',title:'Droplet combustion & suppressants',description:'FLEX / FLEX-2 / CFI: droplet size, burning-rate constants, oxygen, pressure and suppression.',priorities:['material','initialDiameter','dropletDiameter','flameDiameter','oxygen','pressure','burnRate','burnTime','coolFlame','suppressant','radiance','soot','radiativeLoss'],cautions:'Flame diameter is not liquid-droplet diameter. A d²-law K must not be fitted from visible flame-size traces. A cool flame must be source-reported.'},
  spacecraft:{ family:'spacecraft',title:'Large-scale spacecraft fire behavior',description:'Saffire: large-fuel geometry, growth, temperature, toxic gases and aerosols.',priorities:['material','sampleSize','thickness','flow','time','flameArea','flameLength','temperature','co','co2','hcl','hf','oxygen','smokeConcentration','massLoss','burnTime'],cautions:'Heat release and total oxygen consumption require calibrated flows or directly reported values; do not derive either from a single oxygen concentration.'},
  detection:{ family:'detection',title:'Smoke detection & aerosol characterization',description:'SAME / DAFT: particle size, number density, optical obscuration and transport.',priorities:['material','time','particleSize','smokeConcentration','opticalDensity','flow','temperature'],cautions:'A detector response threshold must be explicitly supplied; an observed value is not automatically a qualified detector alarm.'},
  fundamental:{ family:'fundamental',title:'Fundamental flames / soot / flow',description:'ACME / SPICE / SLICE: soot, temperature, luminous geometry, flow and oxidizer.',priorities:['soot','smokePoint','flameLength','temperature','fuelFlow','burnerDiameter','oxygen','pressure','radiance','radiativeLoss','coolFlame','suppressant'],cautions:'Ambient O₂ and burner-supplied oxidizer are different conditions. Do not infer smoke point from soot concentration or infer regime from numerical inputs.'},
  general:{family:'general',title:'Unclassified uploaded research dataset',description:'Choose a NASA investigation type to see relevant scientific measurement priorities.',priorities:['oxygen','pressure','flow','temperature','flameLength','flameDiameter','radiance','burnTime','soot','spread','smokeConcentration'],cautions:'Suggested measurements are reference guidance only. Data and outcomes must come from the uploaded file.'},
}

export function scientificProfile(kind: InvestigationType): ScientificProfile {
  if (['BASS','BASS-II','SoFIE','SoFIE-GEL'].includes(kind)) return PROFILE_DEFS.solid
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

function scientificColumn(data: ParsedData, key: string): string {
  const definition = MEASUREMENTS_BY_KEY.get(key)
  if (!definition) return ''
  const matches = data.columns.filter((column) => definition.patterns.some((re)=>re.test(column)))
  // Avoid mapping oxygen-after values as the primary oxygen input, when possible.
  const preferable = key === 'oxygen' ? matches.find(column => !/\bafter\b|post.?test/i.test(column)) : key === 'temperature' ? matches.find(column => /peak.*burner|thermocouple|t[_ -]?max|measured.*temp/i.test(column)) : undefined
  return preferable ?? matches[0] ?? ''
}

export function scientificColumnUnit(column: string): string {
  const inParens = column.match(/\(([^)]+)\)/)?.[1]?.trim()
  if (inParens) return inParens
  if (/[_ -]mm2[_ -]s\b/i.test(column)) return 'mm²/s'
  const suffix = column.match(/(?:^|[_ -])(kpa|psi|bar|atm|mm|cm|ppm|mg_s|cm_s|mm_s|m_s)$/i)?.[1]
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
  ],
  droplet:[
    {id:'size-duration',x:'initialDiameter',y:'burnTime',title:'Droplet size versus burning duration',method:'This plot does not itself estimate d²-law K.'},
    {id:'oxygen-k',x:'oxygen',y:'burnRate',title:'Reported K versus oxygen',method:'K is plotted only if explicitly present in a source column.'},
    {id:'pressure-k',x:'pressure',y:'burnRate',title:'Reported K versus pressure',method:'No pressure normalization or model fit is inferred.'},
    {id:'oxygen-duration',x:'oxygen',y:'burnTime',title:'Burn duration versus oxygen',method:'Measured burn times only; visible extinction and cool flame may differ.'},
    {id:'pressure-duration',x:'pressure',y:'burnTime',title:'Burn duration versus pressure',method:'Ambient pressure and test duration are source-provided.'},
    {id:'suppressant-duration',x:'suppressant',y:'burnTime',title:'Burn duration versus dilution condition',method:'Dilution substance/location must be checked in the original record.'},
  ],
  spacecraft:[
    {id:'time-flame',x:'time',y:'flameArea',title:'Recorded flame area / size versus time',method:'Time-series rows only; time to maximum is descriptive, not a fire-development prediction.'},
    {id:'time-temperature',x:'time',y:'temperature',title:'Temperature versus elapsed time',method:'Source-recorded samples; sensor locations and calibration must be checked.'},
    {id:'flow-flame',x:'flow',y:'flameLength',title:'Flame length versus airflow',method:'Test-level observations, not a validated spacecraft-fire growth model.'},
    {id:'oxygen-temperature',x:'oxygen',y:'temperature',title:'Temperature versus oxygen',method:'Source-reported temperature quantity; check sensor position and definition.'},
    {id:'oxygen-co',x:'oxygen',y:'co',title:'CO versus oxygen',method:'Measured gas concentrations only; no toxicity threshold inferred.'},
    {id:'oxygen-co2',x:'oxygen',y:'co2',title:'CO₂ versus oxygen',method:'Measured gas concentrations only; no heat release inferred.'},
    {id:'flow-smoke',x:'flow',y:'smokeConcentration',title:'Smoke concentration versus forced flow',method:'Use test-level pairs only.'},
  ],
  detection:[
    {id:'time-density',x:'time',y:'opticalDensity',title:'Optical density versus time',method:'No detector threshold is assumed; a threshold must be user- or source-supplied.'},
    {id:'time-count',x:'time',y:'smokeConcentration',title:'Aerosol concentration versus time',method:'Recorded samples only; no alarm inference.'},
    {id:'size-conc',x:'particleSize',y:'smokeConcentration',title:'Particle size versus aerosol concentration',method:'No detector sensitivity or response threshold inferred.'},
    {id:'flow-density',x:'flow',y:'opticalDensity',title:'Optical density versus airflow',method:'Observed optical density only; no alarm threshold inferred.'},
    {id:'flow-count',x:'flow',y:'smokeConcentration',title:'Aerosol concentration versus flow',method:'Measured channels only.'},
    {id:'temp-density',x:'temperature',y:'opticalDensity',title:'Optical density versus temperature',method:'Both values are source measurements; no alarm inference.'},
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
  const burned=scientificColumn(data,'burned'), oxygen=scientificColumn(data,'oxygen')
  if(burned&&oxygen) {
    const recorded=data.rows.filter(r=>['yes','y','true','1'].includes(String(r[burned]).toLowerCase()) && num(r[oxygen])!==null)
    if(recorded.length)result.push({key:'minimum-tested-burning-oxygen',label:'Lowest observed O₂ with reported burning',
      value:`${formatInsightNumber(Math.min(...recorded.map(r=>num(r[oxygen])!)))} ${scientificColumnUnit(oxygen)}`,
      note:`Minimum of ${recorded.length} uploaded positive-outcome rows. NOT a limiting oxygen index or validated flammability limit.`,provenance:'computed_from_uploaded_rows'})
  }
  return result.slice(0,8)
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
