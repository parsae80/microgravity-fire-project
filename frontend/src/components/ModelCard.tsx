'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { ModelCardEntry, ProvenanceEntry } from '@/lib/types'
import { fmt } from '@/lib/units'
import { Card, Notice, Pill } from './ui'

function MetricTable({ metrics }: { metrics: NonNullable<ModelCardEntry['metrics']> }) {
  const keys = Array.from(new Set(Object.values(metrics).flatMap((m) => Object.keys(m ?? {}))))
  return (
    <table className="mt-3 w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th className="py-1">Metric</th>
          <th>Raw features</th>
          <th>Physics features</th>
        </tr>
      </thead>
      <tbody>
        {keys.map((k) => (
          <tr key={k} className="border-t border-line">
            <td className="py-1 text-muted">{k}</td>
            <td className="tabular-nums">{fmt(metrics.raw?.[k] ?? null, 3)}</td>
            <td className="tabular-nums">{fmt(metrics.physics?.[k] ?? null, 3)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function ModelCard() {
  const [entries, setEntries] = useState<ModelCardEntry[]>([])
  const [provenance, setProvenance] = useState<ProvenanceEntry[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([api.modelCard(), api.provenance()])
      .then(([m, p]) => {
        setEntries(m)
        setProvenance(p)
      })
      .catch((e) => setError((e as Error).message))
  }, [])

  return (
    <div className="space-y-5">
      {error && <Notice tone="error">{error}</Notice>}
      <Notice tone="info">
        One model per hardware family. Validation: group k-fold by test series (or investigation). Baselines: majority
        class (classification), training mean and d² law (regression). Intervals: split conformal on out-of-fold errors.
        Research decision support only, not a certified safety rating.
      </Notice>

      <div className="grid gap-5 lg:grid-cols-2">
        {entries.map((e) => (
          <Card key={`${e.spec.family}-${e.spec.target}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{e.spec.label}</h3>
                <p className="text-xs text-muted">
                  {e.spec.family} · {e.spec.kind}
                </p>
              </div>
              <Pill tone={e.status === 'ok' ? 'accent' : 'warn'}>{e.status.replace('_', ' ')}</Pill>
            </div>
            <dl className="mt-3 grid grid-cols-[150px_1fr] gap-y-1 text-sm">
              <dt className="text-muted">Training tests</dt>
              <dd>{e.n_rows}</dd>
              <dt className="text-muted">Test series</dt>
              <dd>
                {e.n_groups ?? '—'}
                {e.groups ? ` (${e.groups.join(', ')})` : ''}
              </dd>
              <dt className="text-muted">Chosen variant</dt>
              <dd>{e.chosen_variant ?? '—'}</dd>
              <dt className="text-muted">Conformal q</dt>
              <dd>{fmt(e.q ?? null, 3)}</dd>
              <dt className="text-muted">Intended use</dt>
              <dd>{e.spec.intended_use}</dd>
            </dl>
            {e.metrics && <MetricTable metrics={e.metrics} />}
            <ul className="mt-3 list-disc pl-5 text-xs text-muted">
              {e.spec.known_failure_modes.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <Card title="Data provenance log">
        {provenance.length === 0 ? (
          <p className="text-sm text-muted">No data issues logged (or no data loaded).</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-1">File</th>
                <th>Column</th>
                <th>Issue</th>
                <th>Action</th>
                <th>Rows</th>
                <th>Examples</th>
              </tr>
            </thead>
            <tbody>
              {provenance.map((p, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-1">{p.source}</td>
                  <td>{p.column}</td>
                  <td>{p.issue}</td>
                  <td>{p.action}</td>
                  <td className="tabular-nums">{p.n_rows}</td>
                  <td className="text-muted">{p.examples.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
