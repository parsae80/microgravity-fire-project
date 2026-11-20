'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import type { RankedInvestigation, ScoreKey } from '@/lib/types'
import { kpaToPsi } from '@/lib/units'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice } from '@/components/ui'
import SafetyFocusFilter from './SafetyFocusFilter'

const UNMATCHED_ATMOS = 0.25
const FLAG_LABEL: Record<string, string> = {
  atmosphere_not_recorded: 'No test records both O₂ and pressure',
  atmosphere_from_documents: 'Atmosphere from mission documents, not recorded per test',
  day_level_records_only: 'PSI gives results per test day, not per test',
  summary_records_only: 'Only condition-summary records are loaded',
  no_psi_records_loaded: 'No PSI records loaded',
  no_direct_partial_gravity_data: 'No partial-gravity data in PSI',
  habitat_atmosphere_assumption: 'Habitat atmosphere is an assumption',
  some_tests_burner_oxygen_not_ambient: 'Some tests feed O₂ through the burner, not the chamber',
  burner_oxygen_not_ambient: 'O₂ is fed through the burner, not the chamber',
}
const flagLabel = (flag: string) => FLAG_LABEL[flag] ?? (flag.endsWith('_experiment_no_psi_data_yet') ? `${flag.split('_')[0].replace(/^./, (c) => c.toUpperCase())} experiment, no PSI data yet` : flag.replace(/_/g, ' '))
const RECORDS: Record<string, string> = { test: 'tests', test_day: 'test-day records', condition_summary: 'condition-summary records' }

const FACTORS: { key: ScoreKey; title: string; description: string }[] = [
  { key: 'S_atm', title: 'Atmosphere', description: 'How close the nearest single test (O₂ and pressure together) is to the habitat. When no test records both, it counts as 0.25.' },
  { key: 'S_mat', title: 'Material', description: 'How representative the tested fuel/material is for a habitable crew environment.' },
  { key: 'S_scale', title: 'Experiment scale', description: 'Similarity of experimental apparatus to the mission environment.' },
  { key: 'S_data', title: 'Available data', description: 'Share of sourced records × record count (full at 100) × record detail (per test 1, per test day 0.6, summary 0.4). Not model accuracy or certified safety.' },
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
    <SafetyFocusFilter />
    <div className="rounded-xl border border-line bg-panel p-4">
      <h3 className="text-sm font-semibold text-white">Mission environment</h3>
      <p className="mt-1 text-xs text-slate-400">Choose a habitat preset to update the relevance ranking.</p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Mission environment">
        {habitats.map((item) => <button key={item.key} type="button" aria-pressed={habitatKey === item.key} onClick={() => setHabitatKey(item.key)}
          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${habitatKey === item.key ? 'border-orange-400 bg-orange-500 text-slate-950' : 'border-line bg-white/5 text-slate-200 hover:border-orange-300 hover:text-white'}`}>
          {item.label}{item.assumption ? ' *' : ''}
        </button>)}
        {!habitats.length && <span className="text-sm text-slate-400">Loading habitat presets…</span>}
      </div>
      {habitat && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
        {habitat.x_o2 != null && <span>O₂ <strong className="text-white">{(habitat.x_o2 * 100).toFixed(1)}%</strong></span>}
        {habitat.pressure_kpa != null && <span>Pressure <strong className="text-white">{kpaToPsi(habitat.pressure_kpa).toFixed(1)} psi</strong></span>}
        {habitat.gravity_g != null && <span>Gravity <strong className="text-white">{habitat.gravity_g.toFixed(2)} g</strong></span>}
        {habitat.assumption && <span className="text-amber-200">* Assumed atmosphere</span>}
      </div>}
      {(habitatKey === 'moon_base' || habitatKey === 'rover' || habitatKey === 'mars_base')
        ? <div className="mt-4"><Notice tone="warn"><strong>Evidence limit:</strong> This ranks investigations by atmosphere, materials, scale, available data, and safety goal. Gravity is not part of the score because PSI has no direct lunar or Martian partial-gravity combustion tests. The selected atmosphere is a scenario assumption, so this is not validation for that habitat.</Notice></div>
        : <p className="mt-4 text-xs leading-relaxed text-slate-400">Moon and Mars scenarios use assumed habitat conditions. PSI has no direct partial-gravity combustion evidence.</p>}
    </div>
    {error && <Notice tone="error">Mission ranking is unavailable: {error}</Notice>}
    {loading && <p role="status" className="text-sm text-slate-300">Loading mission relevance…</p>}
    {!loading && !error && !shown.length && <Notice tone="info">No investigations match this safety goal, or rankings are not available.</Notice>}
    {!loading && !error && shown.length > 0 && <p className="text-sm text-slate-300">{shown.length} matching investigation(s) · equal weights across five documented factors.</p>}
    {[['With PSI data', shown.filter((row) => row.n_tests > 0)], ['Catalog only · planned or not yet in PSI', shown.filter((row) => row.n_tests === 0)]].map(([groupLabel, group]) => (group as RankedInvestigation[]).length > 0 && <section key={groupLabel as string} className="space-y-3">
    <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400">{groupLabel as string} <span className="text-slate-500">({(group as RankedInvestigation[]).length})</span></h3>
    <div className="grid gap-3 lg:grid-cols-2">
      {(group as RankedInvestigation[]).map((item, index) => {
        const measured = item.n_tests > 0
        const near = item.n_tests_near_habitat ?? 0
        return <Card key={item.investigation_id}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><span className={`text-xs font-semibold ${measured ? 'text-orange-300' : 'text-slate-400'}`}>{measured ? `Priority ${index + 1}` : 'Catalog only'}</span>
              <h3 className="mt-1 font-display text-lg font-semibold">
                <button type="button" title={`Open ${item.investigation_id} in Investigations`} onClick={() => { setEvidenceQuery(item.investigation_id); setTab('evidence') }}
                  className="text-white underline decoration-slate-500 decoration-1 underline-offset-4 hover:text-orange-200 hover:decoration-orange-300">{item.investigation_id}</button>
              </h3>
              <p className="text-xs text-slate-300">{item.hardware} · {item.family.replace('_', ' ')}</p>
            </div>
            <div className="shrink-0 text-right"><p className="text-2xl font-bold tabular-nums text-white">{Number.isFinite(item.score) ? item.score.toFixed(2) : '—'}</p><p className="text-xs text-slate-300">Relevance (0–1)</p></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">{item.safety_functions.map((goal) => <span key={goal} className="rounded-full bg-orange-500/15 px-2 py-1 text-xs capitalize text-orange-200">{goal}</span>)}</div>
          <p className={`mt-3 text-xs leading-relaxed ${measured ? 'text-emerald-200' : 'text-amber-200'}`}>{measured ? `${item.n_tests} ${RECORDS[item.record_level ?? 'test'] ?? 'records'} loaded` : 'Catalog-based relevance only — no PSI records loaded'}
            {measured && item.atmosphere_basis === 'measured' && <span className="text-slate-300"> · {near} within the habitat’s O₂/pressure range</span>}</p>
          <details className="mt-4 border-t border-line pt-3 text-sm">
            <summary className="cursor-pointer font-semibold text-orange-300">Why this score?</summary>
            <p className="mt-2 text-xs text-slate-300">{item.flags.includes('atmosphere_not_applicable_detection')
              ? `Smoke-detection tests have no flame atmosphere to match the habitat, so atmosphere counts as ${UNMATCHED_ATMOS}.`
              : item.atmosphere_basis === 'documented'
                ? 'The test tables don’t record O₂ or pressure, so atmosphere uses the O₂ range and cabin pressure stated in the mission documents.'
              : item.breakdown.S_atm === null
                ? `No test records both O₂ and pressure, so atmosphere counts as ${UNMATCHED_ATMOS}: above zero, but below a measured match.`
                : 'Atmosphere uses the single test closest to the habitat’s O₂ and pressure.'}</p>
            <dl className="mt-3 space-y-2">{FACTORS.map((factor) => {
              const score = item.breakdown?.[factor.key]
              return <div key={factor.key} className="flex items-center justify-between gap-2 text-xs" title={factor.description}>
                <dt className="text-slate-200">{factor.title}</dt><dd className="tabular-nums text-slate-100">{typeof score === 'number' && Number.isFinite(score) ? score.toFixed(2) : factor.key === 'S_atm' ? `${item.flags.includes('atmosphere_not_applicable_detection') ? 'Not applicable' : 'Not recorded'} (counts ${UNMATCHED_ATMOS})` : 'Unavailable'}</dd>
              </div>
            })}</dl>
            {item.flags.filter((flag) => flag !== 'atmosphere_not_applicable_detection').length > 0 && <ul className="mt-3 list-disc space-y-0.5 pl-4 text-xs text-amber-200">{item.flags.filter((flag) => flag !== 'atmosphere_not_applicable_detection').map((flag) => <li key={flag}>{flagLabel(flag)}</li>)}</ul>}
          </details>
        </Card>
      })}
    </div>
    </section>)}
    <div className="rounded-xl border border-line bg-panel p-4">
      <button type="button" onClick={() => setExplain(!explain)} aria-expanded={explain} className="text-sm font-semibold text-orange-300 hover:underline">{explain ? 'Hide' : 'How does'} the ranking work{explain ? '' : '?'}</button>
      {explain && <div className="mt-3 space-y-2 text-sm leading-relaxed text-slate-200">
        <p>The backend combines five normalized factors: atmosphere, material, scale, available data, and safety goal, each with weight 0.20.</p>
        <p className="font-mono text-xs text-orange-200">score = 0.2 × (atmosphere + material + scale + data + safety goal)</p>
        <p>Atmosphere comes from the single test closest to the habitat’s O₂ and pressure. When no test records both, or for smoke-detection tests, it counts as {UNMATCHED_ATMOS}. Available data weighs how many records are loaded and whether PSI gives them per test, per test day or only as summaries. Investigations with no PSI records are listed separately, below those with data.</p>
        <p>This is a research relevance heuristic, not a validated prediction of fire risk. The detailed methodology is in Methods &amp; sources.</p>
        <p>Gravity is not a ranking factor. For lunar and Martian scenarios, treat the results as studies to consult; the PSI data does not validate how those tests transfer to partial gravity.</p>
      </div>}
    </div>
  </div>
}
