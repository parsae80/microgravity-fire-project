'use client'

import { useEffect, useMemo, useState } from 'react'
import type { RankedInvestigation, ScoreKey } from '@/lib/types'
import { api } from '@/lib/api'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice, Pill } from '@/components/ui'

const FACTORS: { key: ScoreKey; title: string; description: string }[] = [
  { key: 'S_atm', title: 'Atmosphere', description: 'How closely recorded ambient oxygen and pressure align with the selected habitat; missing data lower confidence.' },
  { key: 'S_mat', title: 'Material', description: 'How relevant the experimental fuel or material is to habitable spacecraft systems.' },
  { key: 'S_scale', title: 'Scale', description: 'How closely the experimental apparatus reflects the mission-scale physical setting.' },
  { key: 'S_data', title: 'Data quality', description: 'Availability and completeness of test records suitable for scientific analysis.' },
  { key: 'S_func', title: 'Safety function', description: 'Alignment with the shared Prevention / Detection / Suppression selection.' },
]

export default function MissionRanking() {
  const { habitatKey, habitats, weights, setWeight, functions, setTab, setEvidenceQuery } = useAppStore()
  const [rows, setRows] = useState<RankedInvestigation[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showMethod, setShowMethod] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    const task = setTimeout(() => api.rank(habitatKey, weights, functions)
      .then((result) => { if (active) { setRows(result); setError('') } })
      .catch((err) => { if (active) setError((err as Error).message) })
      .finally(() => { if (active) setLoading(false) }), 180)
    return () => { active = false; clearTimeout(task) }
  }, [habitatKey, weights, functions])

  const shown = useMemo(() => rows.filter((r) => functions.some((f) => r.safety_functions.includes(f))), [rows, functions])
  const habitat = habitats.find((h) => h.key === habitatKey)
  const total = Object.values(weights).reduce((sum, n) => sum + n, 0)

  return (
    <div className="grid gap-5 xl:grid-cols-[315px_minmax(0,1fr)]">
      <aside className="space-y-4">
        <Card title="Mission context">
          <h2 className="font-display text-lg font-semibold">{habitat?.label ?? habitatKey.replace('_', ' ')}</h2>
          <p className="mt-2 text-sm text-muted">The habitat selector above controls the ranking. Safety-domain chips also control the results here and in Evidence Explorer.</p>
          {habitat?.assumption && <p className="mt-2 text-xs text-amber-300">Assumed atmosphere — not a direct Mars measurement.</p>}
          <p className="mt-2 text-xs text-muted">No direct PSI partial-gravity data for Moon or Mars. Relevance is prioritization, not a safety certification.</p>
        </Card>
        <Card title="Five-factor relevance weighting">
          <p className="mb-3 text-xs leading-relaxed text-muted">Adjust weights to reflect mission priorities. The backend provides each factor and final score; the displayed contributions use its returned weights. Scales are intended to be 0–1.</p>
          <div className="space-y-4">{FACTORS.map((factor) => <label key={factor.key} className="block">
            <span className="flex items-center justify-between text-sm"><span title={factor.description}>{factor.title} <span className="cursor-help text-muted" aria-label={factor.description}>ⓘ</span></span><span className="tabular-nums text-muted">{weights[factor.key].toFixed(2)}</span></span>
            <input aria-label={`${factor.title} weight`} className="mt-1 w-full" type="range" min="0" max="1" step="0.05" value={weights[factor.key]} onChange={(e) => setWeight(factor.key, Number(e.target.value))} />
          </label>)}</div>
          <p className="mt-3 text-xs text-muted">Sum of chosen weights: {total.toFixed(2)}. Relative contribution shown using normalized weights where sum is nonzero.</p>
          <button type="button" className="mt-3 text-xs font-semibold text-accent hover:underline" aria-expanded={showMethod} onClick={() => setShowMethod(!showMethod)}>{showMethod ? 'Hide' : 'Show'} ranking formula and assumptions</button>
          {showMethod && <div className="mt-3 rounded-lg border border-line bg-base p-3 text-xs leading-relaxed">
            <p className="font-semibold">Weighted relevance (interpretation)</p>
            <code className="mt-1 block whitespace-normal text-accent">sum(wᵢ × Sᵢ) / sum(wᵢ)</code>
            <p className="mt-2 text-muted">The numeric score displayed on each card is returned by the backend. The calculation above is an explanatory contribution model, not an independently verified implementation of the backend formula. A mismatch is flagged rather than hidden. A zero sum yields no weighted estimate.</p>
          </div>}
        </Card>
      </aside>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-display text-xl font-semibold">Ranked investigations</h2><p className="text-xs text-muted">Research priorities for {habitat?.label ?? 'selected habitat'} · {shown.length} entries</p></div><Pill tone="warn">Relevance ≠ certified risk</Pill></div>
        {loading && <p role="status" className="text-sm text-muted">Updating rankings…</p>}
        {error && <Notice tone="error">{error}</Notice>}
        {!loading && !error && !shown.length && <Notice tone="info">No matching rankings available. Check the selected safety functions and whether PSI evidence has been loaded.</Notice>}
        {shown.map((item, index) => {
          const returnedSum = FACTORS.reduce((s, f) => s + (Number(item.weights?.[f.key]) || 0), 0)
          const calculation = returnedSum > 0 ? FACTORS.reduce((s, f) => s + (Number(item.breakdown?.[f.key]) || 0) * (Number(item.weights?.[f.key]) || 0), 0) / returnedSum : null
          const mismatch = calculation != null && Number.isFinite(item.score) && Math.abs(calculation - item.score) > 0.025
          return <Card key={item.investigation_id}>
            <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><span className="text-xs text-muted">#{index+1}</span><h3 className="font-display text-lg font-semibold">{item.investigation_id}</h3></div><p className="text-sm text-muted">{item.hardware} · {item.family.replace('_',' ')}</p></div><div className="text-right"><p className="text-3xl font-semibold tabular-nums">{Number.isFinite(item.score) ? item.score.toFixed(2) : '—'}</p><p className="text-xs text-muted">Backend relevance</p></div></div>
            <div className="mt-3 flex flex-wrap gap-1.5">{item.safety_functions.map((fn) => <Pill key={fn} tone="accent">{fn}</Pill>)}</div>
            <div className="mt-4 space-y-2">{FACTORS.map((factor) => {
              const component = Number(item.breakdown?.[factor.key]) || 0
              const w = Number(item.weights?.[factor.key]) || 0
              const contribution = returnedSum > 0 ? component * w / returnedSum : 0
              return <div key={factor.key} className="grid grid-cols-[90px_1fr_105px] items-center gap-3 text-xs" title={factor.description}><span className="text-muted">{factor.title}</span><div className="h-2 rounded-full bg-white/5"><div className="h-2 rounded-full bg-accent" style={{width: `${Math.min(100,Math.max(0,component*100))}%`}} /></div><span className="text-right tabular-nums text-muted">{component.toFixed(2)} × {w.toFixed(2)}<span className="sr-only"> yields contribution {contribution.toFixed(3)}</span></span></div>
            })}</div>
            {item.n_tests === 0 && <p className="mt-3 text-xs text-amber-200">No experimental tests loaded: this score reflects only available metadata and is not measured fire behavior.</p>}
            <p className="mt-3 text-xs text-muted">Weighted estimate: {calculation == null ? 'not defined (zero weights)' : calculation.toFixed(3)} · {item.n_tests} tests recorded</p>
            {mismatch && <p className="mt-2 text-xs text-amber-300">Backend total differs from the weighted estimate. Check the backend&apos;s score normalization and flags.</p>}
            {!!item.flags.length && <div className="mt-3 flex flex-wrap gap-1">{item.flags.map((f) => <Pill key={f} tone="warn">{f}</Pill>)}</div>}
            <button type="button" className="mt-4 text-sm text-accent hover:underline" onClick={() => { setEvidenceQuery(item.investigation_id); setTab('evidence') }}>Inspect underlying evidence →</button>
          </Card>
        })}
      </div>
    </div>
  )
}
