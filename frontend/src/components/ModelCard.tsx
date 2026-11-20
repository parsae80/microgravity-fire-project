'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { ModelCardEntry, ProvenanceResponse } from '@/lib/types'
import { Card, Notice } from './ui'

const STATUS: Record<string, { label: string; cls: string }> = {
  trained: { label: 'Trained · served', cls: 'bg-emerald-500/15 text-emerald-300' },
  low_confidence: { label: 'Few data · served with caution', cls: 'bg-amber-500/15 text-amber-300' },
  insufficient_skill: { label: 'Insufficient skill · not served', cls: 'bg-amber-500/15 text-amber-300' },
  not_trained: { label: 'Not trained', cls: 'bg-slate-500/20 text-slate-300' },
}
const n = (value: number | null | undefined, digits = 3) => (value == null || !Number.isFinite(value) ? '—' : value.toFixed(digits))
const fileName = (path: string) => path.split('/').pop() ?? path

function CrossValidation({ cv, kind }: { cv: NonNullable<ModelCardEntry['cross_validation']>; kind: ModelCardEntry['spec']['kind'] }) {
  return <div className="mt-3 rounded-lg border border-line/70 p-3 text-sm">
    <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">Grouped cross-validation</p>
    <p className="mt-1 text-slate-200">
      {kind === 'classification'
        ? <>ROC-AUC <span className="font-semibold tabular-nums">{n(cv.roc_auc, 2)}</span> (0.5 = chance)</>
        : <>Mean error <span className="font-semibold tabular-nums">{n(cv.mae)}</span> vs <span className="tabular-nums">{n(cv.baseline_mae)}</span> for always predicting the average</>}
    </p>
    <p className="mt-1 text-xs text-slate-400">{cv.scheme}, {cv.n_sessions} sessions · publish rule: {cv.rule} · <span className={cv.passed ? 'text-emerald-300' : 'text-amber-300'}>{cv.passed ? 'passed' : 'not met'}</span></p>
  </div>
}

export default function ModelCard() {
  const [entries, setEntries] = useState<ModelCardEntry[]>([])
  const [provenance, setProvenance] = useState<ProvenanceResponse | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([api.modelCard(), api.provenance()])
      .then(([models, log]) => { setEntries(models); setProvenance(log) })
      .catch((e) => setError((e as Error).message))
  }, [])

  return <div className="space-y-5">
    {error && <Notice tone="error">{error}</Notice>}
    <Notice tone="info">
      Simple linear models trained only on loaded NASA PSI tests in microgravity with ambient oxygen. Tests from the same
      session are never split between training and testing. A model is served only if grouped cross-validation shows real
      skill; predictions outside the tested ranges are withheld. Research decision support, not a certified safety rating.
    </Notice>

    <div className="grid gap-5 lg:grid-cols-2">
      {entries.map((e) => {
        const status = STATUS[e.status] ?? STATUS.not_trained
        const holdout = e.metrics?.grouped_holdout
        return <Card key={e.spec.id}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-semibold text-white">{e.spec.label}</h3>
              <p className="text-xs text-slate-400">{e.spec.family.replace('_', ' ')} · {e.spec.kind}{e.spec.units ? ` · ${e.spec.units}` : ''}</p>
            </div>
            <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${status.cls}`}>{status.label}</span>
          </div>
          <dl className="mt-3 grid grid-cols-[140px_1fr] gap-y-1 text-sm">
            <dt className="text-slate-400">Training tests</dt><dd className="tabular-nums text-slate-100">{e.n_rows ?? '—'}</dd>
            <dt className="text-slate-400">Predicts</dt><dd className="text-slate-100">{e.spec.target.replace(/_/g, ' ')}</dd>
          </dl>
          {e.cross_validation && <CrossValidation cv={e.cross_validation} kind={e.spec.kind} />}
          {holdout && <p className="mt-2 text-xs text-slate-400">
            Single held-out split: {Object.entries(holdout).map(([k, v]) => `${k.replace(/_/g, ' ')} ${typeof v === 'number' && !Number.isInteger(v) ? n(v) : v}`).join(' · ')}
          </p>}
          {e.limitations.length > 0 && <ul className="mt-3 list-disc pl-5 text-xs text-slate-400">{e.limitations.map((l) => <li key={l}>{l}</li>)}</ul>}
        </Card>
      })}
    </div>

    <Card title="Data provenance log">
      {!provenance || provenance.actions.length === 0
        ? <p className="text-sm text-slate-400">No data issues logged (or no data loaded).</p>
        : <>
          <p className="text-sm text-slate-300">{provenance.loaded_rows} rows loaded from {provenance.source_files.length} cleaned NASA PSI files. {provenance.note}</p>
          <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
            <thead><tr className="text-left text-xs text-slate-400"><th className="py-1">File</th><th>Action</th><th>Detail</th><th className="text-right">Rows</th></tr></thead>
            {/* One row per file: its actions and details are joined, and the row count is shown once when it is the same. */}
            <tbody>{Object.entries(provenance.actions.reduce<Record<string, typeof provenance.actions>>((groups, a) => {
              (groups[a.source_file] ??= []).push(a)
              return groups
            }, {})).sort(([x], [y]) => x.localeCompare(y)).map(([file, actions]) => {
              const counts = [...new Set(actions.map((a) => a.affected_rows))]
              return <tr key={file} className="border-t border-line align-top">
                <td className="py-2 pr-3 font-medium text-slate-200">{fileName(file)}</td>
                <td className="py-2 pr-3 capitalize text-slate-300">{[...new Set(actions.map((a) => a.action.replace(/_/g, ' ')))].join(', ')}</td>
                <td className="py-2 pr-3 text-slate-400">{[...new Set(actions.map((a) => a.detail))].join(' ')}</td>
                <td className="py-2 text-right tabular-nums text-slate-200">{counts.join(' / ')}</td>
              </tr>
            })}</tbody>
          </table></div>
        </>}
    </Card>
  </div>
}
