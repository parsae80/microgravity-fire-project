'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { Card, Notice } from '@/components/ui'
import {
  EMPTY_MAPPING, INVESTIGATIONS, MAX_FILE_BYTES, detectStepChanges, inferMapping,
  num, numericColumns, parseSpreadsheetGrid, parseUserData, plotRecords, suggestHeaderRow,
  telemetryGroups, type DataRow, type InvestigationType, type Mapping, type ParsedData,
} from '@/lib/experimentUpload'

const Plot = dynamic(() => import('@/components/Plot'), { ssr: false, loading: () => <p className="p-4 text-sm text-slate-300">Loading charts…</p> })
const COLOR = ['#60a5fa', '#ff995e', '#6ee7b7', '#facc77', '#c4b5fd', '#f9a8d4']
const PLOT_STYLE = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(255,255,255,0.025)',
  font: { color: '#e2e8f0' }, margin: { l: 64, r: 18, t: 18, b: 65 } }
const AXIS = { gridcolor: 'rgba(255,255,255,0.12)', zerolinecolor: 'rgba(255,255,255,0.16)' }
type Sheet = { sheet: string; data: unknown[][] }
const display = (value: unknown) => value == null || value === '' ? 'Not supplied' : String(value)

export default function ExperimentalDataLab() {
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<InvestigationType>('Other / unknown')
  const [data, setData] = useState<ParsedData | null>(null)
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [sheetIndex, setSheetIndex] = useState(0)
  const [headerRow, setHeaderRow] = useState(1)
  const [mapping, setMapping] = useState<Mapping>(EMPTY_MAPPING)
  const [parseError, setParseError] = useState('')
  const [loading, setLoading] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [view3d, setView3d] = useState(false)
  const [cursor, setCursor] = useState<number | null>(null)
  const [timeRange, setTimeRange] = useState<[number, number] | null>(null)
  const [detect, setDetect] = useState(false)
  const [detectedChannel, setDetectedChannel] = useState('')
  const [threshold, setThreshold] = useState('')

  function adopt(parsed: ParsedData, selectedKind: InvestigationType) {
    setData(parsed)
    setMapping(inferMapping(parsed, selectedKind))
    setSelectedId('')
    setCursor(null)
    setTimeRange(null)
    setParseError('')
  }

  async function upload(candidate: File | null) {
    setFile(candidate); setData(null); setSheets([]); setSelectedId(''); setParseError('')
    if (!candidate) return
    if (candidate.size > MAX_FILE_BYTES) { setParseError('Maximum file size is 10 MB. Split the workbook before analysis.'); return }
    const extension = candidate.name.split('.').pop()?.toLowerCase()
    if (!['csv', 'tsv', 'json', 'xlsx'].includes(extension ?? '')) { setParseError('Upload a CSV, TSV, JSON or .xlsx workbook. Legacy .xls is not supported.'); return }
    setLoading(true)
    try {
      if (extension === 'xlsx') {
        // Import only on demand; Excel files stay inside the browser.
        const { default: readWorkbook } = await import('read-excel-file/browser')
        const workbook = await readWorkbook(candidate)
        const entries = workbook.map((item) => ({ sheet: item.sheet, data: item.data as unknown[][] }))
        if (!entries.length) throw new Error('No worksheets were found in this workbook.')
        setSheets(entries)
        setSheetIndex(0)
        const suggestion = suggestHeaderRow(entries[0].data)
        setHeaderRow(suggestion)
        adopt(parseSpreadsheetGrid(entries[0].data, `${candidate.name} / ${entries[0].sheet}`, suggestion), kind)
      } else adopt(parseUserData(await candidate.text(), candidate.name), kind)
    } catch (reason) { setParseError((reason as Error).message) }
    finally { setLoading(false) }
  }

  function chooseSheet(index: number) {
    const item = sheets[index]
    if (!item || !file) return
    setSheetIndex(index)
    const suggested = suggestHeaderRow(item.data)
    setHeaderRow(suggested)
    try { adopt(parseSpreadsheetGrid(item.data, `${file.name} / ${item.sheet}`, suggested), kind) }
    catch (reason) { setData(null); setParseError((reason as Error).message) }
  }

  function chooseHeader(row: number) {
    setHeaderRow(row)
    const item = sheets[sheetIndex]
    if (!item || !file) return
    try { adopt(parseSpreadsheetGrid(item.data, `${file.name} / ${item.sheet}`, row), kind) }
    catch (reason) { setData(null); setParseError((reason as Error).message) }
  }

  const numeric = useMemo(() => data ? numericColumns(data) : [], [data])
  const points = useMemo(() => data ? plotRecords(data, mapping) : { records: [], omitted: 0, grouped: false }, [data, mapping])
  const selected = useMemo(() => points.records.find((record) => record.id === selectedId) ?? points.records[0], [points, selectedId])
  const can3d = Boolean(mapping.z && points.records.some((record) => record.z !== null))
  useEffect(() => { if (!can3d) setView3d(false) }, [can3d])
  const telemetry = useMemo(() => {
    if (!selected || !mapping.time || selected.rows.length < 2) return null
    const list = selected.rows.map((row) => ({ row, time: num(row[mapping.time]) }))
      .filter((value): value is { row: DataRow; time: number } => value.time !== null)
      .sort((a, b) => a.time - b.time)
    return list.length >= 2 ? list : null
  }, [selected, mapping.time])
  const groups = useMemo(() => telemetryGroups(numeric, mapping), [numeric, mapping])
  const anomalies = useMemo(() => detect && telemetry && detectedChannel
    ? detectStepChanges(telemetry.map((item) => item.row), mapping.time, detectedChannel, Number(threshold)) : [],
    [detect, telemetry, detectedChannel, mapping.time, threshold])

  const traces = useMemo(() => {
    const labels = [...new Set(points.records.map((record) => record.regime || 'Unknown / Unclassified'))]
    const results = labels.map((label, index) => {
      const filtered = points.records.filter((record) => record.regime === label && (!view3d || record.z !== null))
      return { type: view3d ? 'scatter3d' : 'scattergl', mode: 'markers', name: label,
        x: filtered.map((record) => record.x), y: filtered.map((record) => record.y),
        ...(view3d ? { z: filtered.map((record) => record.z) } : {}),
        customdata: filtered.map((record) => record.id), text: filtered.map((record) => record.label),
        marker: { size: view3d ? 5 : 10, color: COLOR[index % COLOR.length], opacity: 0.9 },
        hovertemplate: '%{text}<br>X: %{x}<br>Y: %{y}<extra>%{fullData.name}</extra>' }
    })
    if (selectedId) {
      const active = points.records.find((record) => record.id === selectedId)
      if (active && (!view3d || active.z !== null)) results.push({
        type: view3d ? 'scatter3d' : 'scattergl', mode: 'markers', name: 'Selected experiment',
        x: [active.x], y: [active.y], ...(view3d ? { z: [active.z] } : {}),
        customdata: [active.id], text: [active.label],
        marker: { size: view3d ? 9 : 17, color: '#fff1b8', opacity: 1 },
        hovertemplate: 'Selected %{text}<extra></extra>',
      })
    }
    return results
  }, [points, selectedId, view3d])

  const updateMapping = (key: keyof Mapping, value: string) => {
    setMapping((previous) => ({ ...previous, [key]: value }))
    setSelectedId(''); setCursor(null); setTimeRange(null)
  }

  return <div className="space-y-5">
    <header>
      <h2 className="font-display text-2xl font-semibold text-white">Analyze your experiment file</h2>
      <p className="mt-1 text-sm text-slate-300">Upload a table, choose the axes, then click a point to inspect its actual records.</p>
    </header>
    <Notice tone="info">Your measurements are processed locally in this browser. NASA investigation names help suggest columns; they do not load NASA datasets or certify the uploaded data.</Notice>
    <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card title="Upload a dataset">
          <label htmlFor="experimental-file" className="block text-sm font-medium text-slate-100">CSV, TSV, JSON or Excel (.xlsx)</label>
          <input id="experimental-file" type="file" accept=".csv,.tsv,.json,.xlsx" onChange={(event) => void upload(event.target.files?.[0] ?? null)}
            className="mt-2 block w-full text-xs text-slate-200 file:mr-3 file:rounded-md file:border-0 file:bg-orange-500 file:px-3 file:py-2 file:font-semibold file:text-black" />
          <p className="mt-2 text-xs text-slate-300">Up to 10 MB, 40,000 data rows. Excel spreadsheets can contain multiple sheets.</p>
          <label className="mt-4 block text-sm text-slate-100">Investigation type (optional reference)
            <select className="lab-input mt-2" value={kind} onChange={(event) => {
              const next = event.target.value as InvestigationType
              setKind(next)
              if (data) { setMapping(inferMapping(data, next)); setSelectedId('') }
            }}>
              {INVESTIGATIONS.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          {sheets.length > 0 && <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <label className="block text-sm text-slate-100">Worksheet
              <select className="lab-input mt-1" value={sheetIndex} onChange={(event) => chooseSheet(Number(event.target.value))}>
                {sheets.map((sheet, index) => <option value={index} key={index}>{sheet.sheet}</option>)}
              </select>
            </label>
            <label className="block text-sm text-slate-100">Header row number
              <input className="lab-input mt-1" type="number" min="1" max={sheets[sheetIndex]?.data.length ?? 1} value={headerRow}
                onChange={(event) => chooseHeader(Number(event.target.value))} />
              <span className="mt-1 block text-xs text-slate-300">Auto-suggested; change it for title/introductory rows.</span>
            </label>
          </div>}
          {loading && <p role="status" className="mt-3 text-sm text-slate-200">Reading file locally…</p>}
          {parseError && <div className="mt-3"><Notice tone="error">{parseError}</Notice></div>}
          {data && <p className="mt-3 text-sm text-emerald-200">Loaded {data.rows.length.toLocaleString()} rows · {data.columns.length} columns.</p>}
        </Card>
        {data && <Card title="Choose chart axes">
          <div className="space-y-3">
            {([['x', 'Horizontal axis'], ['y', 'Vertical axis']] as [keyof Mapping, string][]).map(([key, label]) => <label key={key} className="block text-sm text-slate-100">{label}
              <select value={mapping[key]} onChange={(event) => updateMapping(key, event.target.value)} className="lab-input mt-1">
                <option value="">Choose numerical column</option>{numeric.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>)}
          </div>
          <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-orange-300">More mapping options</summary>
            <p className="mt-2 text-xs text-slate-300">Column suggestions are based on names, not a NASA schema. Confirm meaning and units.</p>
            <div className="mt-3 space-y-3">{([
              ['experiment', 'Experiment/test ID', data.columns], ['time', 'Elapsed time', numeric],
              ['z', 'Optional 3D axis', numeric], ['regime', 'Reported flame regime', data.columns],
              ['fuel', 'Fuel/material', data.columns], ['source', 'Source/DOI/PSI ID', data.columns],
            ] as [keyof Mapping, string, string[]][]).map(([key, label, options]) => <label key={key} className="block text-xs text-slate-200">{label}
              <select className="lab-input mt-1" value={mapping[key]} onChange={(event) => updateMapping(key, event.target.value)}>
                <option value="">Not available</option>{options.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>)}</div>
          </details>
          <p className="mt-3 text-xs text-slate-300">Axes retain the units written in your column headers; units are never guessed.</p>
        </Card>}
      </div>

      <div className="min-w-0 space-y-4">
        <Card title="Experimental conditions">
          {!data ? <div className="flex min-h-[250px] items-center justify-center rounded-lg border border-dashed border-slate-600 text-sm text-slate-300">Choose a file to visualize your measurements.</div> :
            !mapping.x || !mapping.y || mapping.x === mapping.y ? <Notice tone="warn">Select two different numerical columns to plot.</Notice> :
            points.records.length === 0 ? <Notice tone="warn">No numeric records match the selected axes.</Notice> : <>
              {can3d && <label className="mb-2 flex items-center justify-end gap-2 text-xs text-slate-200"><input type="checkbox" checked={view3d} onChange={(event) => setView3d(event.target.checked)} />Use third recorded axis (3D)</label>}
              <Plot data={traces} layout={{ ...PLOT_STYLE, autosize: true, height: 420,
                legend: { orientation: 'h', y: -0.25 },
                ...(view3d ? { scene: { xaxis: { title: mapping.x }, yaxis: { title: mapping.y }, zaxis: { title: mapping.z } } } :
                  { xaxis: { ...AXIS, title: mapping.x }, yaxis: { ...AXIS, title: mapping.y } }) }}
                config={{ responsive: true, displaylogo: false, scrollZoom: true }} useResizeHandler style={{ width: '100%' }}
                onClick={(event: { points?: Array<{ customdata?: unknown }> }) => {
                  const id = event.points?.[0]?.customdata
                  if (typeof id === 'string') setSelectedId(id)
                }} />
              <p className="mt-2 text-xs text-slate-300">{points.records.length} plotted record(s), {points.omitted} rows omitted for missing axis values. Point colors use only labels supplied by the upload; otherwise they are unclassified.</p>
            </>}
        </Card>
        {selected && <Card title="Selected experiment">
          <h3 className="font-semibold text-white">{selected.label}</h3>
          <p className="mt-2 text-xs text-slate-300">{display(mapping.x)}: {selected.x} · {display(mapping.y)}: {selected.y} · Source: {selected.source || 'Not supplied'}</p>
          <p className="mt-1 text-xs text-slate-300">Regime: {mapping.regime ? display(selected.primary[mapping.regime]) : 'Unclassified'} · File: {data?.filename}</p>
          <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-orange-300">Show all uploaded fields</summary>
            <dl className="mt-2 grid max-h-64 grid-cols-2 gap-2 overflow-auto text-xs">{Object.entries(selected.primary).map(([key, value]) => <div key={key} className="contents"><dt className="break-words text-slate-300">{key}</dt><dd className="break-words text-slate-100">{display(value)}</dd></div>)}</dl>
          </details>
        </Card>}
        <Card title="Recorded telemetry">
          {!selected || !telemetry ? <p className="text-sm text-amber-200">Telemetry Log Unavailable / Parametric Only. Summary measurements remain usable above.</p> : <>
            <p className="mb-3 text-xs text-slate-300">{telemetry.length} recorded time samples. Hover and zoom are synchronized between charts.</p>
            {groups.map((group) => <div key={group.title} className="mb-5">
              <h4 className="mb-1 text-sm font-semibold text-slate-100">{group.title}</h4>
              <Plot data={[
                ...group.columns.map((column, index) => ({ type: 'scattergl', mode: 'lines', name: column,
                  x: telemetry.map((value) => value.time), y: telemetry.map((value) => num(value.row[column])),
                  line: { color: COLOR[index % COLOR.length], width: 2 }, connectgaps: false })),
                ...(anomalies.length && group.columns.includes(detectedChannel) ? [{ type: 'scattergl', mode: 'markers', name: 'Rule-detected change',
                  x: anomalies.map((event) => event.time), y: anomalies.map((event) => event.after),
                  marker: { color: '#f87171', size: 11, symbol: 'x' } }] : []),
              ]} layout={{ ...PLOT_STYLE, autosize: true, height: 265, uirevision: 'recorded',
                xaxis: { ...AXIS, title: mapping.time, ...(timeRange ? { range: timeRange, autorange: false } : { autorange: true }) },
                yaxis: { ...AXIS, title: 'Recorded channel values (see legend/units)' },
                shapes: cursor == null ? [] : [{ type: 'line', xref: 'x', yref: 'paper', x0: cursor, x1: cursor, y0: 0, y1: 1,
                  line: { color: '#facc77', width: 1, dash: 'dot' } }] }}
                config={{ responsive: true, displaylogo: false, scrollZoom: true }} useResizeHandler style={{ width: '100%' }}
                onHover={(event: { points?: Array<{ x?: unknown }> }) => { const value = event.points?.[0]?.x; if (typeof value === 'number') setCursor(value) }}
                onUnhover={() => setCursor(null)}
                onRelayout={(event: Record<string, unknown>) => {
                  const low = event['xaxis.range[0]'], high = event['xaxis.range[1]']
                  if (typeof low === 'number' && typeof high === 'number') setTimeRange([low, high])
                  else if (event['xaxis.autorange']) setTimeRange(null)
                }} />
            </div>)}
            {groups.length === 0 && <p className="text-sm text-slate-300">No numerical telemetry channels were found in the selected experiment.</p>}
            {timeRange && <button type="button" className="text-sm text-orange-300 hover:underline" onClick={() => setTimeRange(null)}>Reset shared time range</button>}
          </>}
        </Card>
        {telemetry && <Card title="Optional change detection">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-100"><input type="checkbox" checked={detect} onChange={(event) => setDetect(event.target.checked)} />Highlight unusually large recorded steps</label>
          {detect && <div className="mt-3 space-y-3">
            <p className="text-xs text-slate-300">Algorithm: flag consecutive samples when |value(t) – value(t−1)| ≥ your absolute threshold. These are candidates, not confirmed flame events.</p>
            <label className="block text-sm text-slate-100">Recorded channel<select className="lab-input mt-1" value={detectedChannel} onChange={(event) => setDetectedChannel(event.target.value)}>
              <option value="">Select a channel</option>{numeric.filter((name) => name !== mapping.time).map((name) => <option value={name} key={name}>{name}</option>)}
            </select></label>
            <label className="block text-sm text-slate-100">Threshold (same units as channel)<input className="lab-input mt-1" type="number" min="0" step="any" value={threshold} onChange={(event) => setThreshold(event.target.value)} placeholder="Enter positive threshold" /></label>
            {detectedChannel && Number(threshold) > 0 ? <p className="text-sm text-amber-200">{anomalies.length} detected candidate changes (not experimentally reported outcomes).</p> : <p className="text-xs text-slate-300">Select a channel and enter a positive threshold to begin.</p>}
          </div>}
        </Card>}
      </div>
    </div>
  </div>
}
