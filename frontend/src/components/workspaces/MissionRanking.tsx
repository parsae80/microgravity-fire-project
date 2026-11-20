'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import type { RankedInvestigation, RelevanceFactor } from '@/lib/types'
import { kpaToPsi } from '@/lib/units'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice } from '@/components/ui'
import SafetyFocusFilter from './SafetyFocusFilter'

const FLAG_LABEL: Record<string, string> = {
  atmosphere_from_documents: 'Atmosphere from mission documents, not recorded per test',
  day_level_records_only: 'PSI gives results per test day, not per test',
  summary_records_only: 'Only condition-summary records are loaded',
  no_psi_records_loaded: 'No PSI records loaded',
  no_direct_partial_gravity_data: 'No partial-gravity tests in PSI; gravity enters through buoyant airflow',
  habitat_atmosphere_assumption: 'Habitat atmosphere is an assumption',
  some_tests_burner_oxygen_not_ambient: 'Some tests feed O₂ through the burner, not the chamber',
  burner_oxygen_not_ambient: 'O₂ is fed through the burner, not the chamber',
}
const flagLabel = (flag: string) => FLAG_LABEL[flag] ?? (flag.endsWith('_experiment_no_psi_data_yet') ? `${flag.split('_')[0].replace(/^./, (c) => c.toUpperCase())} experiment, no PSI data yet` : flag.replace(/_/g, ' '))

const TOP_N = 10

const FACTORS: { key: RelevanceFactor; title: string; question: string }[] = [
  { key: 'applicability', title: 'Applicability', question: 'Does the evidence transfer to this habitat?' },
  { key: 'credibility', title: 'Credibility', question: 'How far can it be trusted?' },
  { key: 'decision', title: 'Decision value', question: 'Does it inform a safety choice?' },
]

const GRADE_STYLE: Record<RankedInvestigation['grade'], string> = {
  strong: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
  partial: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
  indirect: 'border-slate-500/60 bg-white/5 text-slate-300',
}
const BAR_STYLE: Record<RankedInvestigation['grade'], string> = { strong: 'bg-emerald-400', partial: 'bg-amber-400', indirect: 'bg-slate-400' }

function FactorBar({ title, question, value, reason, grade }: { title: string; question: string; value: number; reason: string; grade: RankedInvestigation['grade'] }) {
  const pct = Math.round(Math.min(Math.max(value, 0), 1) * 100)
  return <div>
    <div className="flex items-baseline justify-between gap-2 text-xs">
      <span className="font-semibold text-slate-100" title={question}>{title}</span>
      <span className="tabular-nums text-slate-200">{value.toFixed(2)}</span>
    </div>
    <div className="mt-1 h-1.5 rounded-full bg-white/10" role="meter" aria-label={title} aria-valuemin={0} aria-valuemax={1} aria-valuenow={value}>
      <div className={`h-1.5 rounded-full ${BAR_STYLE[grade]}`} style={{ width: `${pct}%` }} />
    </div>
    <p className="mt-1 text-xs leading-relaxed text-slate-400">{reason}</p>
  </div>
}

export default function MissionRanking() {
  const { habitatKey, setHabitatKey, habitats, functions, setTab, setEvidenceQuery } = useAppStore()
  const [rows, setRows] = useState<RankedInvestigation[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [explain, setExplain] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    api.rank(habitatKey, functions).then((value) => { if (active) { setRows(value); setError('') } })
      .catch((reason) => { if (active) setError((reason as Error).message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [habitatKey, functions])

  const habitat = habitats.find((value) => value.key === habitatKey)
  const shown = useMemo(() => rows.filter((row) => row.safety_functions.some((goal) => functions.includes(goal))), [rows, functions])
  const flow = rows[0]?.habitat_flow
  const measuredRows = shown.filter((row) => row.n_tests > 0)
  const catalogRows = shown.filter((row) => row.n_tests === 0)
  const top = measuredRows.slice(0, TOP_N)
  const rest = measuredRows.slice(TOP_N)
  const hidden = rest.length + catalogRows.length

  const card = (item: RankedInvestigation, priority: number | null) => {
    const flags = item.flags.filter((flag) => flag !== 'no_psi_records_loaded')
    return <Card key={item.investigation_id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><span className={`text-xs font-semibold ${priority ? 'text-orange-300' : 'text-slate-400'}`}>{priority ? `Priority ${priority}` : 'Catalog only'}</span>
          <h3 className="mt-1 font-display text-lg font-semibold">
            <button type="button" title={`Open ${item.investigation_id} in Investigations`} onClick={() => { setEvidenceQuery(item.investigation_id); setTab('evidence') }}
              className="text-white underline decoration-slate-500 decoration-1 underline-offset-4 hover:text-orange-200 hover:decoration-orange-300">{item.investigation_id}</button>
          </h3>
          <p className="text-xs text-slate-300">{item.hardware} · {item.family.replace('_', ' ')}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-2xl font-bold tabular-nums text-white">{Number.isFinite(item.score) ? item.score.toFixed(2) : '—'}</p>
          <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${GRADE_STYLE[item.grade]}`}>{item.grade_label}</span>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">{item.safety_functions.map((goal) => <span key={goal} className="rounded-full bg-orange-500/15 px-2 py-1 text-xs capitalize text-orange-200">{goal}</span>)}</div>
      <div className="mt-4 space-y-3">
        {FACTORS.map((f) => <FactorBar key={f.key} title={f.title} question={f.question} value={item.breakdown[f.key]} reason={item.reasons[f.key]} grade={item.grade} />)}
      </div>
      {item.gaps.length > 0 && <div className="mt-4 border-t border-line pt-3">
        <p className="text-xs font-semibold text-sky-300">Missing for this habitat</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-300">{item.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
      </div>}
      {flags.length > 0 && <ul className="mt-3 list-disc space-y-0.5 pl-4 text-xs text-amber-200">{flags.map((flag) => <li key={flag}>{flagLabel(flag)}</li>)}</ul>}
    </Card>
  }
  const section = (label: string, items: RankedInvestigation[], first: number | null) => items.length > 0 && <section key={label} className="space-y-3">
    <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400">{label} <span className="text-slate-500">({items.length})</span></h3>
    <div className="grid gap-3 lg:grid-cols-2">{items.map((item, i) => card(item, first === null ? null : first + i))}</div>
  </section>
  return <div className="space-y-5">
    <header>
      <h2 className="font-display text-2xl font-semibold text-white">Which investigations matter for this mission?</h2>
      <p className="mt-1 text-sm text-slate-300">Ranked by how well each investigation’s evidence transfers to the habitat, how far it can be trusted, and whether it informs a safety choice. Research relevance, not a fire-risk rating.</p>
    </header>
    <SafetyFocusFilter />
    <div className="rounded-xl border border-line bg-panel p-4">
      <h3 className="text-sm font-semibold text-white">Mission environment</h3>
      <p className="mt-1 text-xs text-slate-400">Choose a habitat preset to update the ranking.</p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Mission environment">
        {habitats.map((item) => <button key={item.key} type="button" aria-pressed={habitatKey === item.key} onClick={() => setHabitatKey(item.key)}
          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${habitatKey === item.key ? 'border-orange-400 bg-orange-500 text-slate-950' : 'border-line bg-white/5 text-slate-200 hover:border-orange-300 hover:text-white'}`}>
          {item.label}{item.assumption ? ' *' : ''}
        </button>)}
        {!habitats.length && <span className="text-sm text-slate-400">Loading habitat presets…</span>}
      </div>
      {habitat && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
        {habitat.x_o2_range
          ? <span>O₂ <strong className="text-white">{Math.round(habitat.x_o2_range[0] * 100)}–{Math.round(habitat.x_o2_range[1] * 100)}%</strong></span>
          : habitat.x_o2 != null && <span>O₂ <strong className="text-white">{(habitat.x_o2 * 100).toFixed(1)}%</strong></span>}
        {habitat.pressure_range_kpa
          ? <span>Pressure <strong className="text-white">{kpaToPsi(habitat.pressure_range_kpa[0]).toFixed(1)}–{kpaToPsi(habitat.pressure_range_kpa[1]).toFixed(1)} psi</strong> <span className="text-slate-400">({habitat.pressure_range_kpa[0].toFixed(0)}–{habitat.pressure_range_kpa[1].toFixed(0)} kPa)</span></span>
          : habitat.pressure_kpa != null && <span>Pressure <strong className="text-white">{kpaToPsi(habitat.pressure_kpa).toFixed(1)} psi</strong> <span className="text-slate-400">({habitat.pressure_kpa.toFixed(0)} kPa)</span></span>}
        <span>Gravity <strong className="text-white">{(habitat.gravity_g ?? 0).toFixed(2)} g</strong></span>
        {flow && <span>Airflow past a fire <strong className="text-white">{flow.buoyant_cm_s > 0.05 ? `${flow.buoyant_cm_s.toFixed(1)} cm/s buoyant` : 'still air'}</strong> with ventilation off, <strong className="text-white">~{flow.ventilation_cm_s} cm/s</strong> with it on</span>}
        {habitat.assumption && <span className="text-amber-200">* Assumed atmosphere</span>}
      </div>}
      {habitat && (habitat.gravity_g ?? 0) >= 0.95 && <p className="mt-2 text-xs text-slate-400">Earth confined spaces in 1 g: buoyancy is present, so the space tests rank by how well their conditions and findings carry over. The pressure band spans an airliner cabin (up to 8,000 ft cabin altitude) to sea level, as in a submarine.</p>}
      {habitat?.x_o2_range && <p className="mt-2 text-xs text-slate-400">Band from the challenge (“30% O₂ or greater”) and the NASA exploration atmospheres listed in the ACME BRE objectives (10.2 psia / 26.5% and 8.2 psia / 34% O₂). Fire scenarios use 30% at 10.2 psi.</p>}
    </div>
    {error && <Notice tone="error">Mission ranking is unavailable: {error}</Notice>}
    {loading && <p role="status" className="text-sm text-slate-300">Loading mission relevance…</p>}
    {!loading && !error && !shown.length && <Notice tone="info">No investigations match this safety goal, or rankings are not available.</Notice>}
    {!loading && !error && shown.length > 0 && <p className="text-sm text-slate-300">{shown.length} matching investigation(s) · relevance = (applicability × credibility × decision value)<sup>1/3</sup></p>}
    {section(`Top ${Math.min(TOP_N, top.length)} priorities`, top, 1)}
    {!loading && !error && hidden > 0 && <div className="flex justify-center">
      <button type="button" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}
        className="rounded-full border border-line bg-white/5 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-orange-300 hover:text-white">
        {showAll ? 'Hide the rest' : `Show ${hidden} more investigation${hidden === 1 ? '' : 's'}`} <span aria-hidden>{showAll ? '▴' : '▾'}</span>
      </button>
    </div>}
    {showAll && section('More with PSI data', rest, TOP_N + 1)}
    {showAll && section('Catalog only · planned or not yet in PSI', catalogRows, null)}
    <div className="rounded-xl border border-line bg-panel p-4">
      <button type="button" onClick={() => setExplain(!explain)} aria-expanded={explain} className="text-sm font-semibold text-orange-300 hover:underline">{explain ? 'Hide' : 'How does'} the ranking work{explain ? '' : '?'}</button>
      {explain && <div className="mt-3 space-y-2 text-sm leading-relaxed text-slate-200">
        <p className="font-mono text-xs text-orange-200">relevance = (applicability × credibility × decision value)^(1/3)</p>
        <p>The factors multiply, so an investigation that is weak on any one of them cannot rank high: a lot of data at the wrong conditions, or the right conditions with only a few tests.</p>
        <p><strong>Applicability</strong> compares the tests with the habitat on what controls a microgravity fire: the O₂ fraction and pressure (does the data bracket the habitat’s operating band? For the Moon, rovers and Mars that band is 30–34% O₂ at 8.2–10.2 psi), the airflow past the flame, and whether the material is a real cabin material, an emulated one or a model fuel. In partial gravity a flame still sees the buoyant velocity u<sub>g</sub> = [α·g·(T<sub>f</sub> − T<sub>∞</sub>)/T<sub>∞</sub>]<sup>1/3</sup> when ventilation stops (≈5 cm/s on the Moon, ≈7 cm/s on Mars, none in orbit; α for air, flame at 1600 K), so tests at that airflow transfer best.</p>
        <p><strong>Credibility</strong> counts distinct test conditions (not rows), checks whether results are per test and sourced, and whether a validated model trained on these tests covers the habitat’s atmosphere.</p>
        <p><strong>Decision value</strong> rewards data that maps where a flame switches between burning and going out near the habitat (the flammability boundary), measured smoke data for detection, and the match with the selected prevention, detection or suppression objective.</p>
        <p>Grades: strong transfer ≥ 0.70, partial ≥ 0.50, otherwise indirect evidence. Investigations with no PSI records are listed separately. This is a research relevance ranking, not a certified fire-risk rating.</p>
        <p className="text-slate-300">Our own assumptions, not taken from a source: the credibility mix (0.4 conditions, 0.3 record quality, 0.3 model coverage), the grade cut-offs, 0.3 for unrecorded and 0.5 for not-applicable values, the habitat band where none is stated (±2% O₂, ±7 kPa), a tested airflow within a factor of 3 counting as close, and the 1600 K flame temperature.</p>
        <div className="border-t border-line pt-3">
          <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400">References</h4>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-300">
            <li>NASA-STD-7009A, <em>Standard for Models and Simulations</em> (2016): credibility of evidence for a decision.</li>
            <li>Oberkampf, W. L. &amp; Roy, C. J., <em>Verification and Validation in Scientific Computing</em>, Cambridge University Press (2010); ASME V&amp;V 20: validation domain versus application domain, and extrapolation.</li>
            <li>OECD/JRC, <em>Handbook on Constructing Composite Indicators</em> (2008): geometric aggregation so a strong factor cannot offset a weak one.</li>
            <li>Olson, S. L., Ferkul, P. V. &amp; T’ien, J. S., “Near-limit flame spread over a thin solid fuel in microgravity”, <em>Proc. Combustion Institute</em> 22 (1988): characteristic buoyant velocity.</li>
            <li>NASA-STD-6001B, Test 1 (upward flame propagation): material acceptance from burn/no-burn outcomes, the flammability boundary.</li>
            <li>NASA-STD-3001 Vol. 2, crew health: cabin ventilation velocity.</li>
            <li>NASA PSI investigations BASS/BASS-II and Saffire: low-speed forced flow as a stand-in for buoyancy.</li>
          </ul>
        </div>
      </div>}
    </div>
  </div>
}
