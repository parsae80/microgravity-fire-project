'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { CONCEPTS } from '@/lib/glossary'
import type { EnvelopePoint, EnvelopeResponse, GapCell, ModelFamily } from '@/lib/types'
import { fmt, kpaToPsi } from '@/lib/units'
import { useAppStore } from '@/store/useAppStore'
import Plot from './Plot'
import { Card, Notice } from './ui'

const OUTCOME_COLOR: Record<EnvelopePoint['outcome'], string> = {
  burned: '#f97316',
  extinguished: '#38bdf8',
  'no sustained flame': '#a3e635',
  'no outcome data': '#64748b',
}

const FAMILY_SYMBOL: Record<ModelFamily, string> = {
  droplet: 'circle',
  flow_duct: 'square',
  gaseous: 'diamond',
  spacecraft_scale: 'triangle-up',
}

const DARK = {
  paper_bgcolor: 'rgba(0,0,0,0)',
  plot_bgcolor: 'rgba(255,255,255,0.02)',
  font: { color: '#d7dcea', family: 'Inter, system-ui, sans-serif' },
}

const AXIS = { gridcolor: 'rgba(255,255,255,0.08)', zerolinecolor: 'rgba(255,255,255,0.15)' }

export default function HabitatEnvelope() {
  const { setInputs, setFamily, setTab, family, audience } = useAppStore()
  const [data, setData] = useState<EnvelopeResponse | null>(null)
  const [flowMin, setFlowMin] = useState<number | null>(null)
  const [flowMax, setFlowMax] = useState<number | null>(null)
  const [selected, setSelected] = useState<EnvelopePoint | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .envelope(flowMin, flowMax)
      .then((d) => {
        setData(d)
        setError('')
      })
      .catch((e) => setError((e as Error).message))
  }, [flowMin, flowMax])

  const traces = useMemo(() => {
    if (!data) return []

    const byOutcome = (Object.keys(OUTCOME_COLOR) as EnvelopePoint['outcome'][]).map((outcome) => {
      const pts = data.points.filter((p) => p.outcome === outcome)
      return {
        type: 'scatter',
        mode: 'markers',
        name: outcome,
        x: pts.map((p) => p.x_o2 * 100),
        y: pts.map((p) => kpaToPsi(p.pressure_kpa)),
        customdata: pts,
        marker: {
          color: OUTCOME_COLOR[outcome],
          size: 10,
          symbol: pts.map((p) => FAMILY_SYMBOL[p.family] ?? 'circle'),
          line: { color: '#0a0d16', width: 1 },
        },
        hovertemplate:
          '%{customdata.investigation_id}/%{customdata.test_id}<br>O₂ %{x:.1f}% · %{y:.2f} psi<extra></extra>',
      }
    })

    const habitats = data.habitats.filter((h) => h.x_o2 != null && h.pressure_kpa != null)
    const habitatTrace = {
      type: 'scatter',
      mode: 'markers+text',
      name: 'Habitats',
      x: habitats.map((h) => (h.x_o2 as number) * 100),
      y: habitats.map((h) => kpaToPsi(h.pressure_kpa as number)),
      text: habitats.map((h) => (h.assumption ? `${h.label}*` : h.label)),
      textposition: 'top center',
      marker: { symbol: 'star', size: 16, color: '#ffffff', line: { color: '#ff7a3d', width: 1.5 } },
      hoverinfo: 'text',
    }

    const isolines = data.isolines.map((l) => ({
      type: 'scatter',
      mode: 'lines',
      name: `p_O₂ = ${fmt(kpaToPsi(l.p_o2_kpa), 1)} psi`,
      x: l.x.map((v) => v * 100),
      y: l.pressure_kpa.map(kpaToPsi),
      line: { color: 'rgba(255,255,255,0.35)', dash: 'dot', width: 1 },
      hoverinfo: 'name',
    }))

    return [...byOutcome, habitatTrace, ...isolines]
  }, [data])

  const shapes = useMemo(
    () =>
      (data?.gaps ?? []).map((g) => ({
        type: 'rect',
        layer: 'below',
        line: { width: 0 },
        fillcolor: 'rgba(148,163,184,0.07)',
        x0: g.x0 * 100,
        x1: g.x1 * 100,
        y0: kpaToPsi(g.p0),
        y1: kpaToPsi(g.p1),
      })),
    [data],
  )

  function loadIntoSandbox(x_o2: number, pressure_kpa: number, fam?: ModelFamily) {
    const target = fam ?? family
    setFamily(target)
    setInputs(target, { x_o2, pressure_kpa })
    setTab('scenario')
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
      <Card
        title="Habitat fire envelope · ambient O₂ vs pressure"
        actions={
          <div className="flex items-center gap-2 text-xs text-muted">
            Airflow (cm/s)
            <input
              type="number"
              placeholder="min"
              className="w-16 rounded border border-line bg-base px-2 py-1"
              onChange={(e) => setFlowMin(e.target.value === '' ? null : Number(e.target.value))}
            />
            <input
              type="number"
              placeholder="max"
              className="w-16 rounded border border-line bg-base px-2 py-1"
              onChange={(e) => setFlowMax(e.target.value === '' ? null : Number(e.target.value))}
            />
          </div>
        }
      >
        {error && <Notice tone="error">{error}</Notice>}
        {audience === 'student' && (
          <p className="mb-3 text-sm text-muted">
            {CONCEPTS.p_o2} Grey squares are conditions NASA has not tested.
          </p>
        )}
        {data && data.points.length === 0 && (
          <Notice tone="info">No ambient-O₂ tests loaded yet. Add PSI tables to data/processed/tests/.</Notice>
        )}
        <Plot
          data={traces}
          layout={{
            ...DARK,
            autosize: true,
            height: 520,
            shapes,
            legend: { orientation: 'h', y: -0.18 },
            margin: { l: 60, r: 20, t: 20, b: 60 },
            xaxis: { ...AXIS, title: 'Ambient O₂ (%)', range: [5, 105] },
            yaxis: { ...AXIS, title: 'Total pressure (psi)' },
          }}
          config={{ displaylogo: false, responsive: true }}
          useResizeHandler
          style={{ width: '100%' }}
          onClick={(e: { points: { customdata?: unknown }[] }) => {
            const p = e.points?.[0]?.customdata as EnvelopePoint | undefined
            if (p && typeof p === 'object' && 'test_id' in p) setSelected(p)
          }}
        />
        <p className="mt-2 text-xs text-muted">
          * Mars base atmosphere is an assumption (Moon-base values). Marker shape = hardware family.
        </p>
      </Card>

      <div className="space-y-5">
        <Card title="Selected test">
          {selected ? (
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                {selected.investigation_id}/{selected.test_id}
              </p>
              <p>Outcome: {selected.outcome}</p>
              <p>
                O₂ {fmt(selected.x_o2 * 100, 1)}% · {fmt(kpaToPsi(selected.pressure_kpa))} psi · flow{' '}
                {fmt(selected.flow_cm_s, 1)} cm/s
              </p>
              <p className="text-muted">Source: {selected.source_ref}</p>
              <button
                className="mt-2 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-black"
                onClick={() => loadIntoSandbox(selected.x_o2, selected.pressure_kpa, selected.family)}
              >
                Query these conditions in sandbox
              </button>
            </div>
          ) : (
            <p className="text-sm text-muted">Click a test marker.</p>
          )}
        </Card>

        <Card title="Next-experiment recommender">
          <p className="mb-3 text-xs text-muted">
            Untested microgravity conditions closest to habitat atmospheres (candidates for future LUCI / FM2 tests).
          </p>
          {(data?.recommendations ?? []).map((g: GapCell, i) => (
            <div key={i} className="mb-2 rounded-lg border border-line p-3 text-sm">
              <p>
                O₂ {fmt(g.x0 * 100, 0)}–{fmt(g.x1 * 100, 0)}% · {fmt(kpaToPsi(g.p0), 1)}–{fmt(kpaToPsi(g.p1), 1)} psi
              </p>
              <p className="text-xs text-muted">
                Near {g.nearest_habitat} · relevance {fmt(g.relevance)}
              </p>
              <button
                className="mt-1 text-xs text-accent hover:underline"
                onClick={() => loadIntoSandbox(g.x_center, g.p_center)}
              >
                Query in sandbox →
              </button>
            </div>
          ))}
        </Card>

        {data && data.burner_points.length > 0 && (
          <Card title="Burner-supplied O₂ (separate axis)">
            <p className="mb-2 text-xs text-muted">
              O₂ flowed from the burner (e.g. CFI-G), not the cabin atmosphere. Never compared with ambient O₂.
            </p>
            <Plot
              data={[
                {
                  type: 'scatter',
                  mode: 'markers',
                  x: data.burner_points.map((p) => p.x_o2 * 100),
                  y: data.burner_points.map((p) => kpaToPsi(p.pressure_kpa)),
                  marker: { color: data.burner_points.map((p) => OUTCOME_COLOR[p.outcome]), size: 8 },
                  hovertemplate: 'Burner O₂ %{x:.0f}% · %{y:.2f} psi<extra></extra>',
                },
              ]}
              layout={{
                ...DARK,
                height: 240,
                margin: { l: 50, r: 10, t: 10, b: 40 },
                xaxis: { ...AXIS, title: 'Burner-supplied O₂ (%)' },
                yaxis: { ...AXIS, title: 'psi' },
              }}
              config={{ displaylogo: false, responsive: true }}
              useResizeHandler
              style={{ width: '100%' }}
            />
          </Card>
        )}
      </div>
    </div>
  )
}
