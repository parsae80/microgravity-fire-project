'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import type { EnvelopePoint, EnvelopeResponse } from '@/lib/types'
import { fmt, kpaToPsi } from '@/lib/units'
import { Card, Notice } from './ui'

const Plot = dynamic(() => import('./Plot'), { ssr: false, loading: () => <p className="p-4 text-sm text-slate-300">Loading scientific plot…</p> })
const OUTCOME: Record<string, string> = { burned: '#ff9052', extinguished: '#60a5fa', 'no sustained flame': '#a3e635', 'no outcome data': '#ef4444' }
const OUTCOME_SYMBOL: Record<string, string> = {
  burned: 'circle', extinguished: 'diamond', 'no sustained flame': 'triangle-up', 'no outcome data': 'x',
}
const SYMBOL_LABEL: Record<string, string> = {
  circle: '●', diamond: '◆', 'triangle-up': '▲', x: '×',
}
const AXIS = { gridcolor: 'rgba(255,255,255,0.12)', zerolinecolor: 'rgba(255,255,255,0.20)' }
const DARK = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(255,255,255,0.02)', font: { color: '#eef2ff' } }

function validPoint(value: unknown): value is EnvelopePoint {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<EnvelopePoint>
  return typeof item.x_o2 === 'number' && Number.isFinite(item.x_o2)
    && typeof item.pressure_kpa === 'number' && Number.isFinite(item.pressure_kpa)
}
function validArray<T>(value: T[] | null | undefined): T[] { return Array.isArray(value) ? value : [] }
function outcomeOf(p: EnvelopePoint): string {
  if (p.outcome && OUTCOME[p.outcome]) return p.outcome
  const raw = p as EnvelopePoint & { outcome_burned?: number | null; outcome_extinguished?: number | null }
  if (raw.outcome_extinguished === 1) return 'extinguished'
  if (raw.outcome_burned === 1) return 'burned'
  return 'no outcome data'
}

export default function HabitatEnvelope() {
  const [data, setData] = useState<EnvelopeResponse | null>(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<EnvelopePoint | null>(null)
  const [hiddenOutcomes, setHiddenOutcomes] = useState<string[]>(['no outcome data'])

  useEffect(() => {
    api.envelope().then((response) => { setData(response); setError('') })
      .catch((reason) => setError((reason as Error).message))
  }, [])

  const ambient = useMemo(() => validArray(data?.points).filter(validPoint), [data])
  const investigations = useMemo(() => Array.from(new Set(ambient.map((point) => point.investigation_id || 'Unknown investigation'))), [ambient])
  const rawBurner = useMemo(() => validArray(data?.burner_points), [data])
  const burner = useMemo(() => rawBurner.filter((p): p is EnvelopePoint & { burner_x_o2: number } =>
    typeof (p as EnvelopePoint & { burner_x_o2?: number }).burner_x_o2 === 'number' &&
    Number.isFinite((p as EnvelopePoint & { burner_x_o2?: number }).burner_x_o2) &&
    typeof p.pressure_kpa === 'number' && Number.isFinite(p.pressure_kpa)), [rawBurner])
  const traces = useMemo(() => {
    const labels = Array.from(new Set(ambient.map(outcomeOf))).filter((outcome) => !hiddenOutcomes.includes(outcome))
    const results = labels.map((outcome) => {
      const points = ambient.filter((p) => outcomeOf(p) === outcome)
      return { type: 'scattergl', mode: 'markers', name: outcome,
        x: points.map((p) => p.x_o2 * 100), y: points.map((p) => kpaToPsi(p.pressure_kpa)),
        customdata: points,
        text: points.map((p) => `<b>${p.investigation_id || 'Unknown investigation'}</b>${p.test_id ? `<br>Test ${p.test_id}` : ''}<br>${outcome}`),
        marker: { color: OUTCOME[outcome], size: 12, symbol: OUTCOME_SYMBOL[outcome] ?? 'circle',
          line: { color: '#111827', width: 1 } },
        hovertemplate: '%{text}<br>%{x:.1f}% ambient O₂ · %{y:.2f} psi<extra></extra>' }
    })
    // Isolines are optional. The backend may correctly return none when no measured coverage exists.
    for (const line of validArray(data?.isolines)) {
      if (!Array.isArray(line?.x) || !Array.isArray(line?.pressure_kpa) || !Number.isFinite(line?.p_o2_kpa)) continue
      results.push({ type: 'scattergl', mode: 'lines', name: `O₂ partial pressure ${fmt(kpaToPsi(line.p_o2_kpa), 1)} psi`,
        x: line.x.map((x) => x * 100), y: line.pressure_kpa.map(kpaToPsi), customdata: [], text: [],
        marker: { color: '#d4d4d4', size: 1, symbol: 'circle', line: { color: 'transparent', width: 0 } },
        hovertemplate: '%{fullData.name}<extra></extra>' })
    }
    return results
  }, [ambient, data, hiddenOutcomes])


  return <div className="space-y-4">
    <Card title="Recorded oxygen–pressure conditions">
      <p className="mb-3 max-w-4xl text-sm leading-relaxed text-slate-300">Each marker is one loaded NASA PSI test with recorded ambient oxygen and pressure. Color shows the recorded outcome; shape identifies the investigation. This maps tested conditions, not a calculated fire-safety boundary.</p>
      {error && <Notice tone="error">Envelope data unavailable: {error}</Notice>}
      {!error && !data && <p role="status" className="text-sm text-slate-300">Loading experimental coverage…</p>}
      {!error && data && ambient.length === 0 && <Notice tone="info">No verified ambient-oxygen test records are currently loaded. A coverage map cannot be drawn without measurements.</Notice>}
      {ambient.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2" aria-label="Chart legend">
        <span className="rounded-full border border-line bg-base px-3 py-2 text-sm font-semibold text-white">{ambient.filter((point) => !hiddenOutcomes.includes(outcomeOf(point))).length.toLocaleString()} shown / {ambient.length.toLocaleString()} tests · {investigations.length} investigations</span>
        {Object.entries(OUTCOME).filter(([outcome]) => ambient.some((point) => outcomeOf(point) === outcome)).map(([outcome, color]) => {
          const count = ambient.filter((point) => outcomeOf(point) === outcome).length
          const active = !hiddenOutcomes.includes(outcome)
          return <button key={outcome} type="button" aria-pressed={active} onClick={() => setHiddenOutcomes((current) => active ? [...current, outcome] : current.filter((item) => item !== outcome))}
            title={`${active ? 'Hide' : 'Show'} ${outcome} records`} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold capitalize transition-colors ${active ? 'border-slate-500 bg-slate-800 text-white' : 'border-line bg-base text-slate-500 opacity-70'}`}>
            <span aria-hidden className="text-xl leading-none" style={{ color }}>{SYMBOL_LABEL[OUTCOME_SYMBOL[outcome]] ?? '●'}</span>{outcome}<span className="rounded-full bg-black/25 px-2 py-0.5 text-xs tabular-nums">{count}</span>
          </button>
        })}
        {hiddenOutcomes.length > 0 && <button type="button" onClick={() => setHiddenOutcomes([])} className="rounded-lg px-2 py-2 text-sm font-semibold text-orange-200 hover:underline">Show all</button>}
      </div>}
      {ambient.length > 0 && <Plot data={traces}
        layout={{ ...DARK, autosize: true, height: 560, margin: { l: 76, r: 28, t: 24, b: 76 },
          showlegend: false, hovermode: 'closest',
          xaxis: { ...AXIS, rangemode: 'tozero', ticksuffix: '%', title: { text: 'Ambient oxygen concentration', font: { color: '#e5e5e5' } } },
          yaxis: { ...AXIS, rangemode: 'tozero', title: { text: 'Chamber pressure (psi)', font: { color: '#e5e5e5' } } } }}
        config={{ responsive: true, displaylogo: false }} useResizeHandler style={{ width: '100%' }}
        onClick={(event: { points?: Array<{ customdata?: unknown }> }) => {
          const point = event.points?.[0]?.customdata
          if (validPoint(point)) setSelected(point)
        }} />}
      {selected && <div className="mt-3 rounded-xl border border-line bg-base p-4 text-sm">
        <h3 className="font-semibold text-white">{selected.investigation_id || 'Investigation unknown'} · {selected.test_id || 'Test ID missing'}</h3>
        <p className="mt-2 text-slate-200">Ambient oxygen {(selected.x_o2 * 100).toFixed(2)}% · Pressure {kpaToPsi(selected.pressure_kpa).toFixed(2)} psi · Outcome: {outcomeOf(selected)}</p>
        <p className="mt-1 break-words text-xs text-slate-300">Source: {selected.source_ref || 'Not supplied'}</p>
      </div>}
    </Card>
    {rawBurner.length > 0 && burner.length === 0 && <Notice tone="info">Burner-fed tests are present, but no verified burner-oxygen concentrations were supplied. No burner-concentration chart can be drawn.</Notice>}
    {burner.length > 0 && <Card title="Separate burner-supplied oxygen experiments">
      <p className="mb-3 text-sm text-slate-300">In ACME CFI-G and similar burner-supplied cases, O₂ comes from the burner, not the ambient cabin atmosphere. These values must never be treated as ambient oxygen.</p>
      <Plot data={[{ type: 'scattergl', mode: 'markers', name: 'Burner-fed O₂',
        x: burner.map((p) => p.burner_x_o2 * 100), y: burner.map((p) => kpaToPsi(p.pressure_kpa)),
        marker: { color: '#60a5fa', size: 10 }, hovertemplate: 'Burner-fed O₂ %{x:.1f}% · %{y:.1f} psi<extra></extra>' }]}
        layout={{ ...DARK, height: 290, margin: { l: 55, r: 20, t: 15, b: 60 },
          xaxis: { ...AXIS, title: 'Burner-fed O₂ (%)' }, yaxis: { ...AXIS, title: 'Pressure (psi)' } }}
        config={{ responsive: true, displaylogo: false }} useResizeHandler style={{ width: '100%' }} />
    </Card>}
    <p className="text-xs leading-relaxed text-slate-300">No direct lunar or Martian partial-gravity combustion measurements are available in the current PSI evidence. Absence of recorded tests does not imply a safe combustion condition.</p>
  </div>
}
