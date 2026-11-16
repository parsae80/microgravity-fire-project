'use client'

import { useState } from 'react'
import { api } from '@/lib/api'
import type { TelemetryResponse } from '@/lib/types'
import { fmt } from '@/lib/units'
import { MiniMarkdown } from './MiniMarkdown'
import Plot from './Plot'
import { Card, Notice, Pill } from './ui'

const DARK = {
  paper_bgcolor: 'rgba(0,0,0,0)',
  plot_bgcolor: 'rgba(255,255,255,0.02)',
  font: { color: '#d7dcea', family: 'Inter, system-ui, sans-serif' },
}

type Meta = { investigation_id: string; test_id: string; source_ref: string }

export default function TelemetryAnalyzer() {
  const [file, setFile] = useState<File | null>(null)
  const [meta, setMeta] = useState<Meta>({ investigation_id: '', test_id: '', source_ref: '' })
  const [result, setResult] = useState<TelemetryResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const ready = Boolean(file && meta.investigation_id && meta.test_id && meta.source_ref)

  async function run() {
    if (!file) return
    setLoading(true)
    setError('')
    try {
      setResult(await api.telemetry(file, meta))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card title="Telemetry agent · raw PSI time series">
      <p className="mb-3 text-sm text-muted">
        Runs the team&apos;s original telemetry pipeline (event detection + LLM engineering brief) on a real PSI
        raw-data file. Source fields are required so every result is traceable.
      </p>

      <div className="grid gap-3 md:grid-cols-4">
        <input
          type="file"
          accept=".csv"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-ink"
        />
        {(['investigation_id', 'test_id', 'source_ref'] as const).map((k) => (
          <input
            key={k}
            placeholder={k}
            value={meta[k]}
            onChange={(e) => setMeta({ ...meta, [k]: e.target.value })}
            className="rounded-lg border border-line bg-base px-3 py-1.5 text-sm"
          />
        ))}
      </div>

      <button
        onClick={run}
        disabled={!ready || loading}
        className="mt-3 rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-black disabled:opacity-40"
      >
        {loading ? 'Analyzing…' : 'Analyze telemetry'}
      </button>

      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {result && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[280px_1fr]">
          <div className="space-y-3 text-sm">
            <p className="font-semibold">
              {result.investigation_id}/{result.test_id}
            </p>
            <p className="text-muted">Source: {result.source_ref}</p>
            <div>
              <Pill tone="warn">
                Relative severity: {result.relative_severity.label} ({fmt(result.relative_severity.score, 1)})
              </Pill>
              <p className="mt-1 text-xs text-muted">{result.relative_severity.note}</p>
            </div>
            <dl className="grid grid-cols-2 gap-y-1">
              {Object.entries(result.events).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k.replace(/_/g, ' ')}</dt>
                  <dd className="tabular-nums">{typeof v === 'number' ? fmt(v, 2) : '—'}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-widest text-muted">LLM agent engineering brief</h4>
            <MiniMarkdown text={result.summary} />
            {result.figure && (
              <Plot
                data={result.figure.data}
                layout={{ ...result.figure.layout, ...DARK, autosize: true }}
                config={{ displaylogo: false, responsive: true }}
                useResizeHandler
                style={{ width: '100%', height: 380 }}
              />
            )}
          </div>
        </div>
      )}
    </Card>
  )
}
