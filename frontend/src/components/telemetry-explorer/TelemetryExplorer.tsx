'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { buildExperimentPoints, detectRateAnomalies, getTelemetrySeries } from './analysis'
import { INVESTIGATIONS } from './catalog'
import { readUploadedFile } from './csv'
import { asNumber, classifyChannel, inferUnit, numericColumns, regimeColor, suggestMapping } from './mapping'
import TelemetryChannelChart from './TelemetryChannelChart'
import type { ChartChannelGroup, FieldMapping, InvestigationId, UploadedTable } from './types'

const Plot = dynamic(() => import('./LazyPlot'), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-slate-400">Loading scientific chart…</div>,
})

const palette = { ink: '#e6e9f0', muted: '#9da8bd', accent: '#ff7a3d', line: '#343b51', surface: '#121826', base: '#0a0d16' }
const fieldNames: Array<[keyof FieldMapping, string]> = [
  ['testId', 'Test / experiment ID'], ['regime', 'Reported combustion regime'],
  ['fuel', 'Fuel / material'], ['outcome', 'Reported outcome'],
  ['source', 'Source reference'], ['doi', 'DOI / PSI reference'], ['oxygenLocation', 'Oxygen location'],
]
const EMPTY_MAP: FieldMapping = {
  testId: '', x: '', y: '', z: '', regime: '', time: '', fuel: '', source: '', doi: '', outcome: '', oxygenLocation: '',
}
const groupLabels: Record<ChartChannelGroup, string> = {
  thermal: 'Thermal / thermocouples', pressure: 'Pressure / transducers', oxygen: 'Oxygen measurements', other: 'Other recorded channels',
}

function FieldSelect({ label, value, columns, onChange, numericOnly = false, rows, optional = true }: {
  label: string; value: string; columns: string[]; onChange: (value: string) => void
  numericOnly?: boolean; rows?: UploadedTable['rows']; optional?: boolean
}) {
  const options = numericOnly && rows ? numericColumns(columns, rows) : columns
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-slate-300">
      <span className="font-medium">{label}</span>
      <select aria-label={label} className="w-full min-w-0 rounded-lg border border-slate-700 bg-[#111a29] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-400"
        value={options.includes(value) ? value : ''} onChange={e => onChange(e.target.value)}>
        {optional && <option value="">Not mapped</option>}
        {options.map(col => <option key={col} value={col}>{col}</option>)}
      </select>
    </label>
  )
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="inline-flex rounded-full border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-xs text-slate-300">{children}</span>
}

function ChartShell({ title, children, sub }: { title: string; children: ReactNode; sub?: string }) {
  return <section className="min-w-0 rounded-xl border border-slate-700/70 bg-[#121826] p-3 sm:p-4">
    <h4 className="text-sm font-semibold text-slate-100">{title}</h4>
    {sub && <p className="mt-1 text-xs text-slate-400">{sub}</p>}
    {children}
  </section>
}

function axisLabel(name: string, unit: string) { return `${name}${unit ? ` (${unit})` : ' (unit not specified)'}` }

function readPlotlyRange(data: Record<string, unknown>): [number, number] | null | undefined {
  if (data['xaxis.autorange'] === true) return null
  const lo = data['xaxis.range[0]']
  const hi = data['xaxis.range[1]']
  if (lo === undefined || hi === undefined) return undefined
  const convert = (x: unknown): number => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x) ? Date.parse(x) : Number(x)
  const a = convert(lo); const b = convert(hi)
  return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : undefined
}

export interface TelemetryExplorerProps {
  /** Optional integration with an existing parent upload workflow. No API calls are made. */
  files?: File[]
  onFilesSelected?: (files: File[]) => void
  hideUpload?: boolean
}

/** User-supplied data only. No remote NASA fetch and no fabricated traces. */
export default function TelemetryExplorer({ files, onFilesSelected, hideUpload = false }: TelemetryExplorerProps) {
  const [internalFiles, setInternalFiles] = useState<File[]>([])
  const selectedFiles = files ?? internalFiles
  const [tables, setTables] = useState<UploadedTable[]>([])
  const [loading, setLoading] = useState(false)
  const [loadErrors, setLoadErrors] = useState<string[]>([])
  const [investigation, setInvestigation] = useState<InvestigationId>('unspecified')
  const [conditionTableId, setConditionTableId] = useState('')
  const [telemetryTableId, setTelemetryTableId] = useState('')
  const [mapping, setMapping] = useState<FieldMapping>(EMPTY_MAP)
  const [telemetryTestId, setTelemetryTestId] = useState('')
  const [telemetryTime, setTelemetryTime] = useState('')
  const [unitOverrides, setUnitOverrides] = useState<Record<string, string>>({})
  const [mode, setMode] = useState<'2d' | '3d'>('2d')
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null)
  const [enabledChannels, setEnabledChannels] = useState<string[]>([])
  const [cursor, setCursor] = useState<number | null>(null)
  const [xRange, setXRange] = useState<[number, number] | null>(null)
  const [detect, setDetect] = useState(false)
  const [anomalyChannel, setAnomalyChannel] = useState('')
  const [anomalyThreshold, setAnomalyThreshold] = useState('')
  const [play, setPlay] = useState(false)
  const [replayIndex, setReplayIndex] = useState(0)
  const [reducedMotion, setReducedMotion] = useState(false)
  const hoverStamp = useRef(0)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(media.matches)
    update()
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true); setLoadErrors([])
      const result: UploadedTable[] = []
      const errors: string[] = []
      for (let i = 0; i < selectedFiles.length; i++) {
        try { result.push(await readUploadedFile(selectedFiles[i], i)) }
        catch (error) { errors.push(`${selectedFiles[i].name}: ${error instanceof Error ? error.message : 'Failed to parse file.'}`) }
      }
      if (!cancelled) {
        setTables(result); setLoadErrors(errors); setLoading(false)
        setConditionTableId(result[0]?.id ?? '')
        setTelemetryTableId(result[0]?.id ?? '')
      }
    }
    void load()
    return () => { cancelled = true }
    // Consumer should pass a stable files array when using controlled uploads.
  }, [selectedFiles])

  const conditionTable = tables.find(t => t.id === conditionTableId) || null
  const telemetryTable = tables.find(t => t.id === telemetryTableId) || null
  const preset = INVESTIGATIONS.find(x => x.id === investigation) || INVESTIGATIONS[0]

  useEffect(() => {
    if (!conditionTable) { setMapping(EMPTY_MAP); return }
    setMapping(suggestMapping(conditionTable.columns, conditionTable.rows, investigation))
    setSelectedPointId(null); setMode('2d'); setUnitOverrides({}); setXRange(null); setCursor(null)
  }, [conditionTable, investigation])

  useEffect(() => {
    if (!telemetryTable) { setTelemetryTestId(''); setTelemetryTime(''); setEnabledChannels([]); return }
    const suggested = suggestMapping(telemetryTable.columns, telemetryTable.rows, investigation)
    setTelemetryTestId(suggested.testId)
    setTelemetryTime(suggested.time)
    const num = numericColumns(telemetryTable.columns, telemetryTable.rows)
    setEnabledChannels(num.filter(c => c !== suggested.testId && c !== suggested.time && classifyChannel(c) !== 'other').slice(0, 8))
    setXRange(null); setCursor(null); setReplayIndex(0)
  }, [telemetryTable, investigation])

  const changeMapping = useCallback((key: keyof FieldMapping, value: string) => {
    setMapping(old => ({ ...old, [key]: value }))
    if (key === 'testId' || key === 'x' || key === 'y' || key === 'z') setSelectedPointId(null)
  }, [])

  const points = useMemo(() => conditionTable ? buildExperimentPoints(conditionTable, mapping) : [], [conditionTable, mapping])
  const point = points.find(p => p.id === selectedPointId) || null
  const conditionNumbers = useMemo(() => conditionTable ? numericColumns(conditionTable.columns, conditionTable.rows) : [], [conditionTable])
  const telemetryNumbers = useMemo(() => telemetryTable ? numericColumns(telemetryTable.columns, telemetryTable.rows) : [], [telemetryTable])
  const availableChannels = useMemo(() => telemetryNumbers.filter(c => c !== telemetryTestId && c !== telemetryTime), [telemetryNumbers, telemetryTestId, telemetryTime])
  const channels = enabledChannels.filter(c => availableChannels.includes(c)).slice(0, 16)
  const timeUnit = telemetryTime ? (unitOverrides[telemetryTime] ?? inferUnit(telemetryTime)) : ''
  const series = useMemo(() => {
    if (!telemetryTable || !point) return null
    return getTelemetrySeries(telemetryTable, point, mapping.testId, telemetryTestId, telemetryTime, channels, timeUnit)
  }, [telemetryTable, point, mapping.testId, telemetryTestId, telemetryTime, channels.join('|'), timeUnit])
  const groups = useMemo(() => {
    const map: Record<ChartChannelGroup, string[]> = { thermal: [], pressure: [], oxygen: [], other: [] }
    channels.forEach(c => map[classifyChannel(c)].push(c))
    return map
  }, [channels.join('|')])
  const activeAnomaly = anomalyChannel && channels.includes(anomalyChannel) ? anomalyChannel : channels[0] || ''
  const threshold = asNumber(anomalyThreshold)
  const anomalies = useMemo(() => (detect && series && threshold !== null && threshold > 0)
    ? detectRateAnomalies(series, activeAnomaly, threshold) : [], [detect, series, activeAnomaly, threshold])

  useEffect(() => { setPlay(false); setReplayIndex(0); setCursor(null); setXRange(null) }, [selectedPointId, telemetryTableId])
  useEffect(() => {
    if (!play || !series?.samples.length || reducedMotion) return
    const timer = window.setInterval(() => {
      setReplayIndex(i => {
        if (i + 1 >= series.samples.length) { setPlay(false); return i }
        return i + 1
      })
    }, 120)
    return () => window.clearInterval(timer)
  }, [play, series, reducedMotion])
  useEffect(() => {
    if (play && series?.samples[replayIndex]) setCursor(series.samples[replayIndex].t)
  }, [play, replayIndex, series])

  const chooseFiles = (chosen: File[]) => {
    setInternalFiles(chosen)
    onFilesSelected?.(chosen)
  }
  const unit = (column: string) => unitOverrides[column] ?? inferUnit(column)
  const axisUnit = (column: string) => unit(column) || 'unit not specified'

  const chartBase = useMemo(() => ({
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: 'Inter, sans-serif', size: 11, color: palette.ink },
    margin: { t: 15, l: 65, r: 18, b: 60 },
    legend: { orientation: 'h', y: -0.23 },
    hovermode: 'closest',
    uirevision: `${conditionTableId}:${mapping.x}:${mapping.y}:${mode}`,
  }), [conditionTableId, mapping.x, mapping.y, mode])

  const pointGroups = useMemo(() => {
    const byRegime = new Map<string, typeof points>()
    for (const p of points) {
      if (mode === '3d' && p.z === null) continue
      if (!byRegime.has(p.regime)) byRegime.set(p.regime, [])
      byRegime.get(p.regime)!.push(p)
    }
    return Array.from(byRegime)
  }, [points, mode])

  const plotData = useMemo(() => {
    const traces: Array<Record<string, unknown>> = pointGroups.map(([name, pts]) => ({
    type: mode === '3d' ? 'scatter3d' : 'scattergl',
    mode: 'markers', name,
    x: pts.map(p => p.x), y: pts.map(p => p.y),
    ...(mode === '3d' ? { z: pts.map(p => p.z) } : {}),
    customdata: pts.map(p => p.id),
    text: pts.map(p => `${p.displayId}<br>Reported regime: ${p.regime}`),
    hovertemplate: `%{text}<br>${mapping.x}: %{x}<br>${mapping.y}: %{y}${mode === '3d' ? '<br>' + mapping.z + ': %{z}' : ''}<extra></extra>`,
    marker: { size: mode === '3d' ? 5 : 10, opacity: 0.9, color: regimeColor(name),
      ...(mode === '2d' ? { symbol: pts.map(p => p.id === selectedPointId ? 'circle-open' : 'circle'),
        line: { width: 1.5, color: '#e5e7eb' } } : {}),
    },
  }))
    const selected = points.find(p => p.id === selectedPointId)
    if (selected && mode === '3d' && selected.z !== null) {
      traces.push({
        type: 'scatter3d', mode: 'markers', name: 'Selected experiment', showlegend: false,
        x: [selected.x], y: [selected.y], z: [selected.z], customdata: [selected.id],
        marker: { size: 9, color: '#fbbf24', opacity: 0.95, line: { color: '#ffffff', width: 2 } },
        hovertemplate: `Selected: ${selected.displayId}<extra></extra>`,
      })
    }
    return traces
  }, [pointGroups, points, mode, mapping.x, mapping.y, mapping.z, selectedPointId])

  const plotLayout = useMemo(() => ({ ...chartBase, height: 425,
    ...(mode === '3d' ? {
      scene: { bgcolor: 'rgba(0,0,0,0)', xaxis: { title: axisLabel(mapping.x, unit(mapping.x)), color: palette.muted },
        yaxis: { title: axisLabel(mapping.y, unit(mapping.y)), color: palette.muted },
        zaxis: { title: axisLabel(mapping.z, unit(mapping.z)), color: palette.muted } },
      margin: { l: 0, r: 0, b: 0, t: 0 },
    } : {
      xaxis: { title: axisLabel(mapping.x, unit(mapping.x)), color: palette.muted, gridcolor: palette.line, zeroline: false },
      yaxis: { title: axisLabel(mapping.y, unit(mapping.y)), color: palette.muted, gridcolor: palette.line, zeroline: false },
    }),
  }), [chartBase, mode, mapping.x, mapping.y, mapping.z, unitOverrides])

  const setSharedCursor = useCallback((value: unknown) => {
    const num = typeof value === 'number' ? value : typeof value === 'string'
      ? (/^\d{4}-\d{2}-\d{2}/.test(value) ? Date.parse(value) : Number(value)) : NaN
    if (Number.isFinite(num) && Date.now() - hoverStamp.current > 45) {
      hoverStamp.current = Date.now(); setCursor(num)
    }
  }, [])
  const setSharedRange = useCallback((data: Record<string, unknown>) => {
    const next = readPlotlyRange(data)
    if (next === undefined) return
    setXRange(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next)
  }, [])

  return (
    <section aria-label="User-uploaded scientific telemetry explorer" className="space-y-5 text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-400">Scientific telemetry · uploaded evidence</p>
          <h2 className="mt-1 text-2xl font-semibold">Experiment explorer</h2>
          <p className="mt-1 text-sm text-slate-400">Experimental-condition mapping, recorded telemetry and transparent event detection. No NASA records are preloaded.</p>
        </div>
        <Badge>Local browser analysis · no upload to server</Badge>
      </div>

      <ChartShell title="1 · Load your own experimental data" sub="Select the investigation family to configure suggested columns; NASA PSI is a catalog reference only.">
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-300">Investigation type
            <select className="rounded-lg border border-slate-700 bg-[#111a29] px-3 py-2 text-sm text-slate-100" value={investigation} onChange={e => setInvestigation(e.target.value as InvestigationId)}>
              {INVESTIGATIONS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          {!hideUpload && <label className="flex flex-col gap-1 text-xs font-medium text-slate-300">Upload experiment and optional telemetry files
            <input aria-label="Upload CSV TSV or JSON experiment files" type="file" accept=".csv,.tsv,.txt,.json" multiple
              className="block w-full rounded-lg border border-dashed border-slate-600 bg-[#111a29] px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-orange-600 file:px-3 file:py-1 file:text-white"
              onChange={e => chooseFiles(Array.from(e.target.files || []))} />
          </label>}
        </div>
        <p className="mt-2 text-xs text-slate-400">{preset.description} {preset.cautions}</p>
        {loading && <p role="status" className="mt-2 text-sm">Reading uploaded files…</p>}
        {loadErrors.map((err, i) => <p role="alert" key={i} className="mt-2 text-xs text-rose-300">{err}</p>)}
        {tables.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{tables.map(t => <Badge key={t.id}>{t.filename}: {t.rows.length.toLocaleString()} uploaded rows</Badge>)}</div>}
        {tables.flatMap(t => t.warnings.map(w => `${t.filename}: ${w}`)).map((w, i) => <p key={i} className="mt-1 text-xs text-amber-300">{w}</p>)}
        {!tables.length && !loading && <div className="mt-4 rounded-lg border border-dashed border-slate-600 px-4 py-6 text-center text-sm text-slate-400">Awaiting user-uploaded CSV, TSV, or flat JSON data. No demonstration or NASA measurements are generated.</div>}
      </ChartShell>

      {!!tables.length && <>
        <ChartShell title="2 · Dataset and variable mapping" sub="Mappings are suggestions only. Verify column identity and original units before interpreting the plot.">
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-slate-300">Experiment / condition file
              <select className="rounded-lg border border-slate-700 bg-[#111a29] px-3 py-2 text-sm" value={conditionTableId} onChange={e => setConditionTableId(e.target.value)}>
                {tables.map(t => <option key={t.id} value={t.id}>{t.filename}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-300">Time-series file (can be the same file)
              <select className="rounded-lg border border-slate-700 bg-[#111a29] px-3 py-2 text-sm" value={telemetryTableId} onChange={e => setTelemetryTableId(e.target.value)}>
                {tables.map(t => <option key={t.id} value={t.id}>{t.filename}</option>)}
              </select>
            </label>
          </div>
          {conditionTable && <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <FieldSelect label="X · condition variable" value={mapping.x} columns={conditionNumbers} onChange={v => changeMapping('x', v)} />
              <FieldSelect label="Y · condition variable" value={mapping.y} columns={conditionNumbers} onChange={v => changeMapping('y', v)} />
              <FieldSelect label="Z · optional third variable" value={mapping.z} columns={conditionNumbers} onChange={v => changeMapping('z', v)} />
              {fieldNames.map(([key, label]) => <FieldSelect key={key} label={label} value={mapping[key]} columns={conditionTable.columns} onChange={v => changeMapping(key, v)} />)}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {[mapping.x, mapping.y, mapping.z].filter(Boolean).map(col => <label key={col} className="flex flex-col gap-1 text-xs text-slate-300">Unit for {col} (leave blank if unknown)
                <input className="rounded-lg border border-slate-700 bg-[#111a29] px-3 py-2 text-sm text-slate-100" aria-label={`Unit for ${col}`} value={unit(col)} onChange={e => setUnitOverrides(old => ({ ...old, [col]: e.target.value }))} />
              </label>)}
            </div>
          </>}
          {telemetryTable && <>
            <h4 className="mt-5 text-sm font-semibold">Telemetry linking</h4>
            <p className="mt-1 text-xs text-slate-400">The same exact test ID must exist in both files. Missing identifiers cannot be joined reliably.</p>
            <div className="mt-2 grid gap-3 md:grid-cols-2">
              <FieldSelect label="Telemetry file test ID column" value={telemetryTestId} columns={telemetryTable.columns} onChange={setTelemetryTestId} />
              <FieldSelect label="Recorded time column" value={telemetryTime} columns={telemetryTable.columns} onChange={setTelemetryTime} />
            </div>
            {!!telemetryTime && <label className="mt-3 flex max-w-xs flex-col gap-1 text-xs text-slate-300">Time unit (numeric timestamps only)
              <input className="rounded-lg border border-slate-700 bg-[#111a29] px-3 py-2 text-sm text-slate-100" aria-label="Telemetry time unit" value={timeUnit} onChange={e => setUnitOverrides(old => ({ ...old, [telemetryTime]: e.target.value }))} />
            </label>}
          </>}
        </ChartShell>

        <ChartShell title="3 · Experimental-condition map" sub="Each marker represents an uploaded experiment ID or individual record; selecting a marker inspects its evidence.">
          {!mapping.x || !mapping.y || !points.length ? <p className="mt-4 rounded-lg border border-dashed border-slate-600 p-5 text-sm text-slate-400">No plot-ready numeric condition pairs. Map two numeric columns in the uploaded experiment file.</p> : <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2"><Badge>{points.length.toLocaleString()} actual records / experiment IDs</Badge><Badge>{points.filter(p => p.regime !== 'Unknown / Unclassified').length} reported regime values</Badge></div>
              <div className="flex gap-2" role="group" aria-label="Scatter plot dimension">
                <button type="button" aria-pressed={mode === '2d'} onClick={() => setMode('2d')} className={`rounded-md px-3 py-1.5 text-xs ${mode === '2d' ? 'bg-orange-600 text-white' : 'bg-slate-700 text-slate-200'}`}>2D</button>
                <button type="button" aria-pressed={mode === '3d'} disabled={!mapping.z || !points.some(p => p.z !== null)} onClick={() => setMode('3d')} className={`rounded-md px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-30 ${mode === '3d' ? 'bg-orange-600 text-white' : 'bg-slate-700 text-slate-200'}`}>3D</button>
              </div>
            </div>
            <div className="h-[425px] w-full min-w-0" role="group" aria-label="Interactive experimental-condition plot">
              <Plot data={plotData} layout={plotLayout} onClick={p => { if (typeof p.customdata === 'string') setSelectedPointId(p.customdata) }} />
            </div>
            {mode === '3d' && <p className="mt-1 text-xs text-slate-400">3D excludes {points.filter(p => p.z === null).length} records without an uploaded Z value.</p>}
            {!mapping.regime && <p className="mt-1 text-xs text-amber-300">No reported regime column mapped. All markers are unclassified; colors do not imply physical regimes.</p>}
            <p className="text-xs text-slate-400">Axes reflect the original uploaded values. No pressure or oxygen unit conversion is performed automatically. Current labels: {mapping.x} [{axisUnit(mapping.x)}], {mapping.y} [{axisUnit(mapping.y)}].</p>
          </>}
        </ChartShell>

        <ChartShell title="4 · Selected experimental record" sub="Measurements and identifiers below come directly from the chosen uploaded record.">
          {!point ? <p className="mt-3 text-sm text-slate-400">Click a marker in the scatter plot to inspect an experiment.</p> : <>
            <div className="mt-3 flex flex-wrap gap-2"><Badge>{point.displayId}</Badge><Badge>{preset.label}</Badge><Badge>Regime: {point.regime}</Badge><Badge>{point.rowCount} matching plot row(s)</Badge></div>
            {point.warning && <p className="mt-3 text-xs text-amber-300">{point.warning}</p>}
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ['Fuel / material', mapping.fuel], ['Reported outcome', mapping.outcome], ['Oxygen location', mapping.oxygenLocation],
                ['Source reference', mapping.source], ['DOI / PSI ID', mapping.doi],
              ].map(([label, col]) => <div key={label} className="min-w-0 rounded-lg bg-[#0c1220] px-3 py-2">
                <p className="text-xs text-slate-400">{label}</p>
                <p className="break-words text-sm">{col && point.row[col] ? point.row[col] : 'Not provided in uploaded record'}</p>
              </div>)}
            </div>
            <details className="mt-3 text-xs"><summary className="cursor-pointer text-slate-300">View all original fields (verbatim)</summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">{conditionTable?.columns.map(col => <div key={col} className="break-words border-b border-slate-700/70 pb-1"><span className="text-slate-400">{col}:</span> {point.row[col] || 'Missing'}</div>)}</div>
            </details>
          </>}
        </ChartShell>

        <ChartShell title="5 · Synchronized recorded telemetry" sub="Only time-series samples explicitly present in the uploaded files are plotted. Pan/zoom on one chart is shared with the others.">
          {!point ? <p className="mt-3 text-sm text-slate-400">Select an experimental record above.</p> : <>
            <div className="mt-3 max-h-36 overflow-y-auto rounded-lg border border-slate-700/60 p-3">
              <p className="mb-2 text-xs text-slate-400">Recorded numerical channels (up to 16 selected, 4 per chart)</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {availableChannels.map(ch => <label key={ch} className="flex items-center gap-2 break-all text-xs text-slate-200">
                  <input type="checkbox" checked={channels.includes(ch)} onChange={e => setEnabledChannels(old => e.target.checked ? [...old, ch].slice(0, 16) : old.filter(v => v !== ch))} />{ch}
                </label>)}
              </div>
              {!availableChannels.length && <p className="text-xs text-slate-400">No recorded numerical channels identified.</p>}
            </div>
            {!series || series.samples.length < 2 ? <div className="mt-3 rounded-lg border border-dashed border-amber-700/50 bg-amber-900/10 p-5">
              <p className="text-sm font-semibold text-amber-200">Telemetry Log Unavailable / Parametric Only</p>
              <p className="mt-1 text-xs text-slate-300">A matching test ID, recorded time column, and at least two measured time points are required. The experiment condition map and summary remain available.</p>
            </div> : <>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                <Badge>{series.samples.length.toLocaleString()} recorded sample rows</Badge>
                <button type="button" onClick={() => { if (reducedMotion) return; if (replayIndex >= series.samples.length - 1) setReplayIndex(0); setPlay(old => !old) }} disabled={reducedMotion} className="rounded-md bg-slate-700 px-3 py-1.5 disabled:opacity-40">{play ? 'Pause replay' : 'Replay recorded samples'}</button>
                <button type="button" onClick={() => { setPlay(false); setReplayIndex(0); setCursor(null); setXRange(null) }} className="rounded-md border border-slate-600 px-3 py-1.5">Reset view</button>
                {reducedMotion && <span className="text-slate-400">Playback disabled for reduced-motion preference.</span>}
              </div>
              <label className="mt-3 flex flex-col gap-1 text-xs text-slate-300">Recorded sample position: {replayIndex + 1} / {series.samples.length}
                <input type="range" min={0} max={series.samples.length - 1} value={replayIndex} onChange={e => { const n = Number(e.target.value); setReplayIndex(n); setCursor(series.samples[n].t); setPlay(false) }} />
              </label>
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {(Object.keys(groups) as ChartChannelGroup[]).map(group => {
                  const chs = groups[group].slice(0, 4)
                  if (!chs.length) return null
                  return <TelemetryChannelChart
                    key={group} group={group} channels={chs} series={series}
                    anomalyChannel={activeAnomaly} anomalies={anomalies} detect={detect}
                    cursor={cursor} range={xRange} timeColumn={telemetryTime} timeUnit={timeUnit}
                    unitOverrides={unitOverrides} selectedPointId={selectedPointId || ''}
                    onCursor={setSharedCursor} onRange={setSharedRange}
                  />
                })}
              </div>
              <p className="mt-2 text-xs text-slate-400">Dashed yellow line = synchronized cursor / replay position. Grey/other channels are measurements as labeled by your file. Hover one chart to align crosshairs; zoom one chart to share its time range. Replay reveals recorded samples only.</p>
            </>}
          </>}
        </ChartShell>

        <ChartShell title="6 · Rule-based event detection" sub="Flags unusually rapid numerical changes; does not classify flame regime or prove extinction.">
          <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={detect} onChange={e => setDetect(e.target.checked)} /> Enable deterministic slope-threshold markers</label>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <FieldSelect label="Channel to inspect" columns={channels} value={activeAnomaly} onChange={setAnomalyChannel} optional={false} />
            <label className="flex flex-col gap-1 text-xs text-slate-300">Maximum allowed absolute change / time unit
              <input type="number" inputMode="decimal" min="0" step="any" placeholder="Enter a positive threshold" value={anomalyThreshold} onChange={e => setAnomalyThreshold(e.target.value)} className="rounded-lg border border-slate-700 bg-[#111a29] px-3 py-2 text-sm" />
            </label>
          </div>
          <p className="mt-3 text-xs text-slate-400">Rule: flag consecutive recorded samples when |Δ{activeAnomaly || 'signal'} / Δt| exceeds the chosen threshold. Units: {unit(activeAnomaly) || 'signal unit unspecified'} per {series?.isDateTime ? 'second' : timeUnit || 'uploaded time unit'}. No automatic threshold, assumption of stable/oscillatory flames, or fabricated outcomes.</p>
          {detect && (!series || !activeAnomaly || threshold === null || threshold <= 0) && <p className="mt-2 text-xs text-amber-300">Detection requires recorded telemetry, a selected channel, and a positive numeric threshold.</p>}
          {detect && series && threshold !== null && threshold > 0 && <div className="mt-3 text-sm">
            <Badge>{anomalies.length} algorithmically detected events</Badge>
            {!!anomalies.length && <div className="mt-2 max-h-40 overflow-y-auto text-xs text-slate-300">{anomalies.slice(0, 40).map((a, i) => <div key={`${a.time}-${i}`} className="border-b border-slate-700/60 py-1">t={series.isDateTime ? new Date(a.time).toISOString() : a.time}, measured {a.channel}={a.value}, |Δ/Δt|={a.rate.toPrecision(4)}</div>)}{anomalies.length > 40 && <p>Showing first 40 of {anomalies.length} events.</p>}</div>}
          </div>}
        </ChartShell>
      </>}
      <p className="text-xs text-slate-500">Scientific integrity: all plots and thresholds depend on uploaded data; investigation categories are parsing suggestions, not NASA dataset downloads or validated source assignments. Research decision support only, not a certified safety rating.</p>
    </section>
  )
}
