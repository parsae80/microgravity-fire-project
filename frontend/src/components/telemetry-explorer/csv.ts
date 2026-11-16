import type { DataRow, UploadedTable } from './types'

const MAX_FILE_BYTES = 24 * 1024 * 1024
const MAX_RECORDS = 150_000
const MAX_COLUMNS = 300

/** CSV/TSV parser respecting escaped quotes, embedded newlines, CRLF and BOM. */
export function parseDelimited(text: string, delimiter: string): { columns: string[]; rows: DataRow[]; warnings: string[] } {
  const lines: string[][] = []
  let cell = ''
  let record: string[] = []
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++ }
      else if (quoted) quoted = false
      else if (cell === '') quoted = true
      else cell += c
    } else if (!quoted && c === delimiter) {
      record.push(cell); cell = ''
    } else if (!quoted && (c === '\n' || c === '\r')) {
      record.push(cell); cell = ''
      if (record.some(v => v.trim() !== '')) lines.push(record)
      record = []
      if (c === '\r' && text[i + 1] === '\n') i++
      if (lines.length > MAX_RECORDS + 1) throw Error(`File exceeds ${MAX_RECORDS.toLocaleString()} records. Upload a filtered subset.`)
    } else {
      cell += c
    }
  }
  if (quoted) throw Error('Unclosed quoted field in delimited file.')
  record.push(cell)
  if (record.some(v => v.trim() !== '')) lines.push(record)
  if (!lines.length) throw Error('File contains no tabular records.')
  const warnings: string[] = []
  const used = new Set<string>()
  const columns = lines[0].map((name, i) => {
    const base = (i === 0 ? name.replace(/^\uFEFF/, '') : name).trim() || `unnamed_${i + 1}`
    let resolved = base
    let n = 2
    while (used.has(resolved)) resolved = `${base}_${n++}`
    if (resolved !== base) warnings.push(`Duplicate column '${base}' renamed '${resolved}'.`)
    used.add(resolved)
    return resolved
  })
  if (columns.length > MAX_COLUMNS) throw Error('Too many columns for interactive charting.')
  const rows: DataRow[] = []
  let varying = 0
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i]
    if (values.length !== columns.length) varying++
    const row: DataRow = {}
    columns.forEach((col, j) => { row[col] = (values[j] ?? '').trim() })
    rows.push(row)
  }
  if (varying) warnings.push(`${varying} row(s) had a different number of columns; absent cells are empty, excess cells ignored.`)
  return { columns, rows, warnings }
}

function detectDelimiter(text: string): string {
  // Examine header outside quotes only.
  let quoted = false
  const counts: Record<string, number> = { ',': 0, '\t': 0, ';': 0 }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { i++; continue }
      quoted = !quoted
    } else if (!quoted && (c === '\n' || c === '\r')) break
    else if (!quoted && c in counts) counts[c]++
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ','
}

export function parseTabularText(text: string, filename: string): Omit<UploadedTable, 'id'> {
  const file = filename.toLowerCase()
  if (file.endsWith('.json')) {
    let input: unknown
    try { input = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { throw Error('Invalid JSON document.') }
    const array = Array.isArray(input) ? input : (
      input && typeof input === 'object' && 'rows' in input ? (input as { rows: unknown }).rows : null
    )
    if (!Array.isArray(array)) throw Error('JSON must contain an array of flat row objects, or {"rows": [...]}')
    if (array.length > MAX_RECORDS) throw Error('Too many JSON records.')
    if (array.some(x => !x || typeof x !== 'object' || Array.isArray(x))) throw Error('Every JSON row must be a flat object.')
    const columns = Array.from(new Set(array.flatMap(v => Object.keys(v as Record<string, unknown>))))
    if (columns.length > MAX_COLUMNS) throw Error('Too many JSON columns.')
    const rows = array.map(raw => {
      const obj = raw as Record<string, unknown>
      const row: DataRow = {}
      columns.forEach(k => { row[k] = obj[k] == null ? '' : (typeof obj[k] === 'object' ? JSON.stringify(obj[k]) : String(obj[k])) })
      return row
    })
    return { filename, columns, rows, warnings: [] }
  }
  if (!/\.(csv|tsv|txt)$/.test(file)) throw Error('Upload CSV, TSV, or flat JSON files.')
  const parsed = parseDelimited(text, file.endsWith('.tsv') ? '\t' : detectDelimiter(text))
  return { filename, ...parsed }
}

export async function readUploadedFile(file: File, index: number): Promise<UploadedTable> {
  if (file.size > MAX_FILE_BYTES) throw Error(`${file.name} exceeds 24 MiB. Upload a smaller filtered subset.`)
  const result = parseTabularText(await file.text(), file.name)
  if (result.rows.length === 0) throw Error(`${file.name} contains no data rows.`)
  return { id: `upload_${index}`, ...result }
}
