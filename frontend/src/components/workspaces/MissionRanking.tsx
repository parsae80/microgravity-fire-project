'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import type { RankedInvestigation, ScoreKey } from '@/lib/types'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice } from '@/components/ui'

const FACTORS: { key: ScoreKey; title: string; description: string }[] = [
  { key: 'S_atm', title: 'Atmosphere', description: 'Match between measured ambient oxygen/pressure and selected habitat. Unmeasured conditions score zero.' },
  { key: 'S_mat', title: 'Material', description: 'How representative the tested fuel/material is for a habitable crew environment.' },
  { key: 'S_scale', title: 'Experiment scale', description: 'Similarity of experimental apparatus to the mission environment.' },
  { key: 'S_data', title: 'Available data', description: 'Completeness of sourced tests, not model accuracy or certified safety.' },
  { key: 'S_func', title: 'Safety goal', description: 'Alignment with the selected prevention, detection or suppression goal.' },
]

export default function MissionRanking() {
  const { habitatKey, setHabitatKey, habitats, weights, functions, setTab, setEvidenceQuery } = useAppStore()
  const [rows, setRows] = useState<RankedInvestigation[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [explain, setExplain] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    api.rank(habitatKey, weights, functions).then((value) => { if (active) { setRows(value); setError('') } })
      .catch((reason) => { if (active) setError((reason as Error).message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [habitatKey, weights, functions])

  const habitat = habitats.find((value) => value.key === habitatKey)
  const shown = useMemo(() => rows.filter((row) => row.safety_functions.some((goal) => functions.includes(goal))), [rows, functions])
  return <div className="space-y-5">
    <header>
      <h2 className="font-display text-2xl font-semibold text-white">Which investigations matter for this mission?</h2>
      <p className="mt-1 text-sm text-slate-300">Prioritize research by habitat and fire-safety goal. These are relevance scores, not fire-risk ratings.</p>
    </header>
    <div className="flex flex-wrap items-end gap-4 rounded-xl border border-line bg-panel p-4">
      <label className="w-full max-w-sm text-sm font-semibold text-slate-100">Mission environment
        <select className="lab-input mt-2" value={habitatKey} onChange={(event) => setHabitatKey(event.target.value)}>
          {habitats.length ? habitats.map((item) => <option key={item.key} value={item.key}>{item.label}{item.assumption ? ' (assumed atmosphere)' : ''}</option>) : <option value={habitatKey}>{habitatKey.replace('_', ' ')} (loading)</option>}
        </select>
      </label>
      <div className="max-w-xl text-xs leading-relaxed text-slate-300">{habitat?.assumption ? 'This habitat atmosphere is an assumption. ' : ''}No directly measured Moon or Mars partial-gravity combustion evidence is available in PSI.</div>
    </div>
    {error && <Notice tone="error">Mission ranking is unavailable: {error}</Notice>}
    {loading && <p role="status" className="text-sm text-slate-300">Loading mission relevance…</p>}
    {!loading && !error && !shown.length && <Notice tone="info">No investigations match this safety goal, or rankings are not available.</Notice>}
    {!loading && !error && shown.length > 0 && <p className="text-sm text-slate-300">{shown.length} matching investigation(s) · equal weights across five documented factors.</p>}
    <div className="grid gap-3 lg:grid-cols-2">
      {shown.map((item, index) => {
        const measured = item.n_tests > 0
        return <Card key={item.investigation_id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0"><span className="text-xs font-semibold text-orange-300">Priority {index + 1}</span>
              <h3 className="mt-1 font-display text-lg font-semibold text-white">{item.investigation_id}</h3>
              <p className="text-xs text-slate-300">{item.hardware} · {item.family.replace('_', ' ')}</p>
            </div>
            <div className="text-right"><p className="text-2xl font-bold tabular-nums text-white">{Number.isFinite(item.score) ? item.score.toFixed(2) : '—'}</p><p className="text-xs text-slate-300">Relevance (0–1)</p></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">{item.safety_functions.map((goal) => <span key={goal} className="rounded-full bg-orange-500/15 px-2 py-1 text-xs capitalize text-orange-200">{goal}</span>)}</div>
          <p className={`mt-3 text-xs leading-relaxed ${measured ? 'text-emerald-200' : 'text-amber-200'}`}>{measured ? `${item.n_tests} measured tests loaded` : 'Catalog-based relevance only — no measured tests loaded'}</p>
          <details className="mt-4 border-t border-line pt-3 text-sm">
            <summary className="cursor-pointer font-semibold text-orange-300">Why this score?</summary>
            <p className="mt-2 text-xs text-slate-300">{item.flags.includes('atmosphere_not_applicable_detection')
              ? 'Smoke-detection tests have no flame atmosphere to match, so this score averages the other four factors. Available data counts tests with a recorded material and airflow.'
              : 'The score combines five factors using equal importance. Values originate from the backend; zero availability is not proof of physical safety.'}</p>
            <dl className="mt-3 space-y-2">{FACTORS.map((factor) => {
              const score = item.breakdown?.[factor.key]
              return <div key={factor.key} className="flex items-center justify-between gap-2 text-xs" title={factor.description}>
                <dt className="text-slate-200">{factor.title}</dt><dd className="tabular-nums text-slate-100">{typeof score === 'number' && Number.isFinite(score) ? score.toFixed(2) : factor.key === 'S_atm' && item.flags.includes('atmosphere_not_applicable_detection') ? 'Not applicable' : 'Unavailable'}</dd>
              </div>
            })}</dl>
            {item.flags.filter((flag) => flag !== 'atmosphere_not_applicable_detection').length > 0 && <p className="mt-3 text-xs text-amber-200">Limitations: {item.flags.filter((flag) => flag !== 'atmosphere_not_applicable_detection').join(' · ')}</p>}
          </details>
          <button type="button" className="mt-4 text-sm font-semibold text-orange-300 hover:underline" onClick={() => { setEvidenceQuery(item.investigation_id); setTab('evidence') }}>View investigation evidence →</button>
        </Card>
      })}
    </div>
    <div className="rounded-xl border border-line bg-panel p-4">
      <button type="button" onClick={() => setExplain(!explain)} aria-expanded={explain} className="text-sm font-semibold text-orange-300 hover:underline">{explain ? 'Hide' : 'How does'} the ranking work{explain ? '' : '?'}</button>
      {explain && <div className="mt-3 space-y-2 text-sm leading-relaxed text-slate-200">
        <p>The backend combines five normalized factors: atmosphere, material, scale, available data, and safety goal. In this simplified view each factor has weight 0.20.</p>
        <p className="font-mono text-xs text-orange-200">score = 0.2 × (atmosphere + material + scale + data + safety goal)</p>
        <p>This is a research relevance heuristic, not a validated prediction of fire risk. The detailed methodology is in Methods &amp; sources.</p>
      </div>}
    </div>
  </div>
}
