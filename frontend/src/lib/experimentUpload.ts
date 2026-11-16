/** All parsing is local to the browser; no uploaded measurements are sent to NASA or our API. */
export type Cell = string | number | boolean | null
export type DataRow = Record<string, Cell>
export type InvestigationType = 'ACME-CFI-G' | 'ACME-BRE' | 'ACME-E-FIELD' | 'FLEX' | 'FLEX-2' | 'CFI' | 'BASS' | 'BASS-II' | 'SPICE' | 'SLICE' | 'Saffire-I' | 'Saffire-II' | 'Saffire-III' | 'SAME' | 'SAME-R' | 'DAFT' | 'DAFT-2' | 'BASS-M' | 'Saffire-IV' | 'Saffire-V' | 'Saffire-VI' | 'ACME-CLD' | 'Other / unknown'
export const INVESTIGATIONS: InvestigationType[] = ['ACME-CFI-G','ACME-BRE','ACME-E-FIELD','FLEX','FLEX-2','CFI','BASS','BASS-II','SPICE','SLICE','Saffire-I','Saffire-II','Saffire-III','SAME','SAME-R','DAFT','DAFT-2','BASS-M','Saffire-IV','Saffire-V','Saffire-VI','ACME-CLD','Other / unknown']
export interface ParsedData { columns: string[]; rows: DataRow[]; filename: string }
export interface Mapping { experiment: string; time: string; x: string; y: string; z: string; regime: string; source: string; fuel: string }
export const EMPTY_MAPPING: Mapping = { experiment:'',time:'',x:'',y:'',z:'',regime:'',source:'',fuel:'' }
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_ROWS = 40000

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
    if (columns.some((v) => !v) || new Set(columns).size !== columns.length) throw new Error('Column headers must be unique and non-empty.')
    rows = table.slice(1).map((line) => Object.fromEntries(columns.map((name,i) => [name,asCell(line[i] ?? null)])) as DataRow)
  } else throw new Error('Upload a .csv, .tsv, or .json file.')
  if (!rows.length) throw new Error('No experimental rows found in the uploaded file.')
  if (!columns.length) throw new Error('No columns were found in the uploaded file.')
  return { columns, rows, filename }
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
  const experiment = match(all, [/^test[_ -]?id$/, /^experiment[_ -]?id$/, /^run[_ -]?id$/, /^test_number$/])
  const time = match(numeric, [/^time[_ -]?(s|sec|seconds)?$/, /^elapsed[_ -]?time/, /^timestamp$/, /^t_s$/])
  const regime = match(all, [/^regime/, /^flame[_ -]?type$/, /^combustion[_ -]?regime$/])
  const source = match(all, [/^source[_ -]?ref$/, /^doi$/, /^psi[_ -]?id$/, /^source_url$/])
  const fuel = match(all, [/^fuel/, /^material[_ -]?name$/, /^sample[_ -]?material$/])
  const o2 = match(numeric, [/^x[_ -]?o2$/, /^oxygen[_ -]?(fraction|percent|pct|mole)/, /^o2[_ -]?(percent|fraction|pct)/])
  const pressure = match(numeric, [/^pressure/, /^chamber[_ -]?pressure/, /^p[_ -]?kpa$/, /^p[_ -]?psi$/])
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
    if (populated.length < 2 || new Set(populated).size !== populated.length) continue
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
    throw new Error('The selected header row needs unique, non-empty column names. Choose another header row.')
  }
  const rawRows = grid.slice(headerRow).filter((row) => Array.isArray(row) && row.some((value) => value != null && String(value).trim() !== ''))
  if (rawRows.length > MAX_ROWS) throw new Error(`Worksheet exceeds ${MAX_ROWS.toLocaleString()} rows. Split it first.`)
  if (!rawRows.length) throw new Error('No data rows were found below the selected header.')
  const rows = rawRows.map((row) => Object.fromEntries(columns.map((column, index) => [column, asCell(row[index] ?? null)])) as DataRow)
  return { columns, rows, filename }
}
