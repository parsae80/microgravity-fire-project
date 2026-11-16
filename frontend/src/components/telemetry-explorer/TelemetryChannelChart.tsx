'use client'

import dynamic from 'next/dynamic'
import { memo, useMemo } from 'react'
import { sampleChannelForPlot } from './analysis'
import { inferUnit } from './mapping'
import type { AnomalyMarker, ChartChannelGroup, TelemetrySeries } from './types'

const Plot = dynamic(() => import('./LazyPlot'), { ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-xs text-slate-400">Loading chart…</div> })

const names: Record<ChartChannelGroup, string> = {
  thermal: 'Thermal / thermocouples', pressure: 'Pressure / transducers',
  oxygen: 'Oxygen measurements', other: 'Other recorded channels',
}

export interface TelemetryChannelChartProps {
  group: ChartChannelGroup
  channels: string[]
  series: TelemetrySeries
  anomalyChannel: string
  anomalies: AnomalyMarker[]
  detect: boolean
  cursor: number | null
  range: [number, number] | null
  timeColumn: string
  timeUnit: string
  unitOverrides: Record<string, string>
  selectedPointId: string
  onCursor: (value: unknown) => void
  onRange: (data: Record<string, unknown>) => void
}

function TelemetryChannelChart({ group, channels, series, anomalyChannel, anomalies, detect, cursor, range, timeColumn, timeUnit,
  unitOverrides, selectedPointId, onCursor, onRange }: TelemetryChannelChartProps) {
  const data = useMemo(() => {
    const traces: Array<Record<string, unknown>> = channels.map((ch, i) => {
      const points = sampleChannelForPlot(series, ch)
      const unit = unitOverrides[ch] ?? inferUnit(ch)
      return {
        type: 'scattergl', mode: 'lines', name: `${ch} (${unit || 'unit not specified'})`,
        x: points.x, y: points.y,
        line: { width: 1.7, color: ['#f97316', '#60a5fa', '#a78bfa', '#34d399'][i] },
        hovertemplate: `${ch}: %{y}<br>Recorded time: %{x}<extra></extra>`,
      }
    })
    if (detect && channels.includes(anomalyChannel) && anomalies.length) {
      traces.push({ type: 'scatter', mode: 'markers', name: 'Detected rapid changes',
        x: anomalies.map(a => a.time), y: anomalies.map(a => a.value),
        marker: { color: '#fb7185', size: 10, symbol: 'x', line: { width: 2 } },
        hovertemplate: 'Algorithmic event marker<br>Recorded value: %{y}<extra></extra>',
      })
    }
    return traces
  }, [channels.join('|'), series, anomalyChannel, anomalies, detect, unitOverrides])

  const layout = useMemo(() => ({
    height: 285, autosize: true, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    font: { color: '#e6e9f0', family: 'Inter, sans-serif', size: 11 },
    margin: { t: 12, l: 58, r: 18, b: 65 },
    legend: { orientation: 'h', y: -0.33 },
    showlegend: true, hovermode: 'x', uirevision: `${selectedPointId}:telemetry`,
    xaxis: { title: series.isDateTime ? 'Recorded time (ISO)' : `${timeColumn}${timeUnit ? ` (${timeUnit})` : ' (unit not specified)'}`,
      type: series.isDateTime ? 'date' : 'linear', color: '#9da8bd', gridcolor: '#343b51',
      ...(range ? { range, autorange: false } : {}) },
    yaxis: { title: 'Recorded values (units in legend)', color: '#9da8bd', gridcolor: '#343b51', zeroline: false },
    shapes: cursor === null ? [] : [{ type: 'line', x0: cursor, x1: cursor, y0: 0, y1: 1,
      xref: 'x', yref: 'paper', line: { color: '#fbbf24', width: 1, dash: 'dot' } }],
  }), [selectedPointId, series.isDateTime, timeColumn, timeUnit, range, cursor])

  const nearestSample = useMemo(() => {
    if (cursor === null || !series.samples.length) return null
    // Binary search, then choose an actual recorded sample (never interpolate).
    let lo = 0, hi = series.samples.length - 1
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (series.samples[mid].t < cursor) lo = mid + 1
      else hi = mid
    }
    const a = series.samples[lo]
    const b = lo > 0 ? series.samples[lo - 1] : a
    return Math.abs(a.t - cursor) < Math.abs(b.t - cursor) ? a : b
  }, [series, cursor])

  return <div className="min-w-0 rounded-lg border border-slate-700/60 p-2">
    <p className="mb-1 text-xs font-medium text-slate-200">{names[group]}</p>
    <div className="h-[285px]"><Plot data={data} layout={layout} onHover={p => onCursor(p.x)} onRelayout={onRange} /></div>
    {nearestSample && <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-300" aria-live="off">
      <span className="text-amber-300">Nearest recorded t: {series.isDateTime ? new Date(nearestSample.t).toISOString() : nearestSample.t}</span>
      {channels.map(ch => <span key={ch}>{ch}: {nearestSample.values[ch] === undefined ? 'no sample' : nearestSample.values[ch]}</span>)}
    </div>}
    {series.samples.length > 3500 && <p className="text-[11px] text-slate-500">Rendering a min/max-preserving view of real samples; anomaly checks use the full uploaded series.</p>}
  </div>
}

export default memo(TelemetryChannelChart)
