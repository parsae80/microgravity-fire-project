'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import type { InvestigationSummary, SafetyEvidence as Evidence, SafetyFunction } from '@/lib/types'
import { ATMOSPHERES, PILLARS, SOURCES, SPINOFFS, keyPublications, measuredFindings, type Finding, type Source } from '@/lib/safetySystems'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice } from '@/components/ui'
import SafetyEvidence, { CoverageMap } from './SafetyEvidence'

function PillarIcon({ id, className = 'h-6 w-6' }: { id: SafetyFunction | 'protection' | 'energy' | 'earth'; className?: string }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {id === 'prevention' && <path {...common} d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3zM9 12l2 2 4-4" />}
      {id === 'detection' && <path {...common} d="M4 12a8 8 0 0116 0M7.5 12a4.5 4.5 0 019 0M12 12v.01M12 16v5" />}
      {id === 'suppression' && <path {...common} d="M12 3c3 4 6 7 6 11a6 6 0 01-12 0c0-4 3-7 6-11zM9 15a3 3 0 003 3" />}
      {id === 'protection' && <path {...common} d="M6 4h12l-1 6H7L6 4zm1 6l-1 10h12l-1-10M10 14h4" />}
      {id === 'energy' && <path {...common} d="M13 2L5 13h6l-1 9 8-11h-6l1-9z" />}
      {id === 'earth' && <path {...common} d="M12 3a9 9 0 100 18 9 9 0 000-18zM3.5 9h17M3.5 15h17M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9M12 3C9.5 5.5 8.5 8.5 8.5 12s1 6.5 3.5 9" />}
    </svg>
  )
}

function SourceTag({ source }: { source: Source }) {
  const cls = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]'
  const prefix = <span className="text-[10px] uppercase tracking-wider text-slate-500">Source</span>
  return source.url
    ? <a href={source.url} target="_blank" rel="noopener noreferrer" className={`${cls} border-sky-400/30 bg-sky-400/[0.06] text-sky-300 hover:border-sky-300 hover:text-sky-200`}>{prefix}{source.label} ↗</a>
    : <span className={`${cls} border-line text-slate-300`}>{prefix}{source.label}</span>
}

const CONTEXT_KEY = 'fif-safety-context'
// Which coverage-chart groups hold each step's evidence (detection tests have no O₂/pressure, so none).
const COVERAGE_FOCUS: Record<SafetyFunction, string[]> = {
  prevention: ['Solid materials', 'Gas flames'], detection: [], suppression: ['Fuel droplets'],
}

export default function SafetySystems() {
  const { setTab, setEvidenceQuery, openChat } = useAppStore()
  const [active, setActive] = useState<SafetyFunction>('prevention')
  const [entries, setEntries] = useState<InvestigationSummary[]>([])
  const [error, setError] = useState('')
  const [evidence, setEvidence] = useState<Evidence | null>(null)
  const [evidenceError, setEvidenceError] = useState('')

  useEffect(() => {
    api.investigations().then((value) => { setEntries(value); setError('') })
      .catch((reason) => setError((reason as Error).message))
    api.safetyEvidence().then((value) => { setEvidence(value); setEvidenceError('') })
      .catch((reason) => setEvidenceError((reason as Error).message))
  }, [])

  // The context card starts open; a reader's choice to collapse it is remembered in this browser only.
  const [contextOpen, setContextOpen] = useState(true)
  useEffect(() => {
    try { if (localStorage.getItem(CONTEXT_KEY) === 'collapsed') setContextOpen(false) } catch { /* storage unavailable */ }
  }, [])
  const toggleContext = () => setContextOpen((open) => {
    try { localStorage.setItem(CONTEXT_KEY, open ? 'collapsed' : 'open') } catch { /* storage unavailable */ }
    return !open
  })
  const near = evidence?.coverage?.near_moon ?? []
  const nearTotal = near.reduce((sum, n) => sum + n.n_tests, 0)
  const nearSolid = near.some((n) => n.group === 'Solid materials')
  const contextSummary = `Moon base 30–34% O₂ at 8.2–10.2 psi${evidence?.coverage ? ` · ${nearTotal} PSI tests nearby · ${nearSolid ? 'some' : 'none'} with solid cabin materials` : ''}`

  const byId = useMemo(() => new Map(entries.map((entry) => [entry.investigation_id, entry])), [entries])
  const pillar = PILLARS.find((item) => item.id === active) ?? PILLARS[0]
  const withData = (ids: string[]) => ids.filter((id) => (byId.get(id)?.n_tests ?? 0) > 0).length

  const openInvestigation = (id: string) => { setEvidenceQuery(id); setTab('evidence') }
  const chip = (id: string) => {
    const entry = byId.get(id)
    const future = (entry?.status && entry.status !== 'archived') || (entry && !entry.psi_id)
    return <button key={id} type="button" onClick={() => openInvestigation(id)} title={entry?.title ?? id}
      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:border-orange-400 hover:text-white ${future ? 'border-amber-500/40 text-amber-200' : 'border-line text-slate-100'}`}>
      {id}{entry && entry.n_tests > 0 ? ` · ${entry.n_tests} tests` : ''}
    </button>
  }

  return <div className="space-y-6">
    <header>
      <h2 className="font-display text-2xl font-semibold text-white">Next-generation fire-safety equipment</h2>
      <p className="mt-1 max-w-3xl text-sm text-slate-300">
        NASA’s spacecraft fire safety rests on three steps: prevent a fire, detect it early, and put it out.
        See what microgravity research found for each step and which equipment it informs.
      </p>
    </header>

    {/* Prevent → Detect → Suppress */}
    <div role="tablist" aria-label="Fire-safety steps" className="grid gap-3 md:grid-cols-3">
      {PILLARS.map((item, index) => {
        const selected = item.id === active
        return <button key={item.id} type="button" role="tab" aria-selected={selected} aria-controls="safety-panel" onClick={() => setActive(item.id)}
          className={`relative flex items-start gap-3 rounded-xl border p-4 text-left transition-colors ${selected ? 'border-orange-400 bg-orange-500/15' : 'border-slate-600/60 bg-panel hover:border-slate-400'}`}>
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${selected ? 'bg-orange-500 text-black' : 'bg-orange-500/15 text-orange-300'}`}><PillarIcon id={item.id} /></span>
          <span className="min-w-0">
            <span className="block text-xs font-bold text-orange-300">Step {index + 1}</span>
            <span className="block text-[1rem] font-semibold text-white">{item.name}</span>
            <span className="mt-0.5 block text-sm text-slate-300">{item.question}</span>
            <span className="mt-1 block text-xs text-slate-400">{entries.length ? `${item.tiers.direct.length} direct · ${withData(item.tiers.direct)} with PSI test data` : ' '}</span>
          </span>
          {index < PILLARS.length - 1 && <span aria-hidden className="absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 text-lg text-orange-300 md:block">→</span>}
        </button>
      })}
    </div>

    <div id="safety-panel" role="tabpanel" aria-label={`${pillar.name} step`} className="space-y-4 rounded-2xl border border-orange-500/30 bg-orange-500/[0.03] p-3 sm:p-4">
    <Card>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-orange-300">Measured evidence · {pillar.name}</h3>
        <span className="text-xs text-slate-400">Computed from the loaded NASA PSI test tables</span>
      </div>
      <SafetyEvidence pillar={pillar.id} data={evidence} error={evidenceError} />
    </Card>

    <Card>
        <div className="flex items-center gap-2 text-orange-300"><PillarIcon id={pillar.id} className="h-5 w-5" /><h3 className="text-xs font-semibold uppercase tracking-widest">What the research shows</h3></div>
        <p className="mt-2 text-sm text-slate-200">{pillar.summary}</p>
        <div className="mt-4 space-y-4">
        {([
          ['Measured', 'NASA PSI test data', measuredFindings(pillar.id, evidence), 'border-l-emerald-400 bg-emerald-400/[0.04]', 'text-emerald-300'],
          ['Reported', 'NASA fact sheets & fire-science literature', pillar.findings, 'border-l-orange-400 bg-orange-400/[0.04]', 'text-orange-300'],
        ] as [string, string, Finding[], string, string][]).filter(([, , items]) => items.length).map(([kind, label, items, box, accent]) => <section key={kind} aria-label={`${kind} findings`} className="rounded-xl border border-line/70 bg-black/10 p-3">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest">
            <span className={accent}>{kind}</span><span className="text-slate-500">·</span><span className="text-slate-400">{label}</span>
            <span className="ml-auto rounded-full bg-white/5 px-2 py-0.5 text-[10px] tracking-normal text-slate-400">{items.length}</span>
          </p>
          <ul className="mt-2 grid gap-2.5 md:grid-cols-2">
            {items.map((finding) => <li key={finding.text} className={`flex flex-col rounded-lg border border-line/60 border-l-[3px] ${box} px-3 py-2.5`}>
              <p className="text-sm font-medium leading-relaxed text-white">{finding.text}</p>
              {finding.implication && <p className="mt-2 border-t border-white/5 pt-2 text-[13px] leading-relaxed text-slate-400">
                <span className={`mr-1 text-[10px] font-semibold uppercase tracking-widest ${accent}`}>Why it matters</span>{finding.implication}</p>}
              <div className="mt-auto pt-2"><SourceTag source={finding.source} /></div>
            </li>)}
          </ul>
        </section>)}
        </div>
        <button type="button" onClick={() => openChat(pillar.ask, false)} className="mt-5 inline-flex items-center gap-2 rounded-full border border-orange-400/60 px-3 py-1.5 text-sm font-medium text-orange-200 hover:bg-orange-500/10">
          <span aria-hidden className="h-2 w-2 rounded-full bg-orange-400" />Ask Prometheus AI about {pillar.name.toLowerCase()}
        </button>
    </Card>

    {/* Equipment on the left; publications and gaps stacked on the right. Both columns share one height. */}
    <div className="grid gap-4 lg:grid-cols-2">
        <Card className="h-full">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-orange-300">Equipment this research informs</h3>
          <ul className="mt-3 space-y-3">
            {pillar.equipment.map((item) => <li key={item.name} className="rounded-xl border border-line/70 bg-black/10 p-3">
              <p className="font-semibold text-white">{item.name}</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">{item.informs}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">{item.investigations.map(chip)}</div>
            </li>)}
          </ul>
        </Card>
      <div className="flex flex-col gap-4">
        {keyPublications(pillar.id, entries).length > 0 && <Card>
          <h3 className="text-xs font-semibold uppercase tracking-widest text-orange-300">Key publications</h3>
          <p className="mt-1 text-xs text-slate-400">From the NASA PSI pages of these investigations.</p>
          <ul className="mt-3 space-y-2.5">
            {keyPublications(pillar.id, entries).map((pub) => <li key={pub.title} className="text-sm leading-snug">
              <a href={pub.url} target="_blank" rel="noopener noreferrer" className="text-slate-100 underline decoration-slate-500 underline-offset-2 hover:text-orange-200 hover:decoration-orange-300">{pub.title} ↗</a>
              <span className="mt-0.5 block text-xs text-slate-400">{pub.investigation}{pub.authors ? ` · ${pub.authors.split(',').slice(0, 2).join(',')}${pub.authors.split(',').length > 2 ? ' et al.' : ''}` : ''}</span>
            </li>)}
          </ul>
        </Card>}
        <Card className="flex-1">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-amber-300">Evidence gaps</h3>
          <ul className="mt-3 space-y-3">
            {pillar.gaps.map((gap) => <li key={gap.text}>
              <p className="text-sm leading-relaxed text-amber-100/90">{gap.text}</p>
              <div className="mt-1.5"><SourceTag source={gap.source} /></div>
            </li>)}
          </ul>
        </Card>
      </div>
    </div>

    {pillar.earth.length > 0 && <Card>
      <div className="flex items-center gap-2 text-emerald-300"><PillarIcon id="earth" className="h-5 w-5" /><h3 className="text-xs font-semibold uppercase tracking-widest">{pillar.name} on Earth</h3></div>
      <p className="mt-1 text-sm text-slate-300">Where this space research applies to fire safety back on Earth, as stated by NASA.</p>
      <ul className={`mt-3 grid gap-3 md:grid-cols-2 ${pillar.earth.length > 2 ? "xl:grid-cols-3" : ""}`}>
        {pillar.earth.map((use) => <li key={use.setting} className="flex flex-col rounded-xl border border-line/70 border-l-[3px] border-l-emerald-400 bg-emerald-400/[0.04] p-3">
          <p className="font-semibold text-white">{use.setting}</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">{use.text}</p>
          {use.investigations.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{use.investigations.map(chip)}</div>}
          <div className="mt-auto pt-2"><SourceTag source={use.source} /></div>
        </li>)}
      </ul>
    </Card>}

    <Card>
      <h3 className="text-xs font-semibold uppercase tracking-widest text-orange-300">How strong is the evidence?</h3>
      {error ? <div className="mt-3"><Notice tone="error">Could not load investigations: {error}</Notice></div>
        : <div className="mt-3 grid gap-4 md:grid-cols-3">
          {([
            ['direct', 'Direct evidence', `Studies ${pillar.name.toLowerCase()} with real materials, smoke or suppressants.`],
            ['supporting', 'Supporting evidence', 'Combustion science (model fuels, gas flames) that informs it indirectly.'],
            ['unavailable', 'Future or not in PSI', 'Current, planned or non-PSI experiments: no measurements to analyse yet.'],
          ] as const).map(([tier, title, help]) => <div key={tier} className="rounded-xl border border-line/70 bg-black/10 p-3">
            <p className="font-semibold text-white">{title}</p>
            <p className="mt-0.5 text-xs text-slate-400">{help}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{pillar.tiers[tier].length ? pillar.tiers[tier].map(chip) : <span className="text-sm text-slate-500">None</span>}</div>
          </div>)}
        </div>}
      <p className="mt-3 text-xs text-slate-400">Test counts show loaded NASA PSI test rows. Amber = current, future or not in PSI.</p>
    </Card>
    </div>

    {/* Shared context, shown once below the steps: why a Moon base changes fire safety, and where the PSI tests sit. */}
    <Card>
      <button type="button" onClick={toggleContext} aria-expanded={contextOpen} aria-controls="safety-context"
        className="flex w-full flex-wrap items-center justify-between gap-2 text-left">
        <span>
          <span className="block text-xs font-semibold uppercase tracking-widest text-orange-300">Why the Moon base changes the picture</span>
          <span className="mt-1 block text-sm text-slate-200">{contextSummary}</span>
        </span>
        <span className="text-sm font-semibold text-orange-300">{contextOpen ? 'Hide' : 'Show'} details {contextOpen ? '▴' : '▾'}</span>
      </button>
      {contextOpen && <div id="safety-context" className="mt-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {ATMOSPHERES.map((item, index) => <div key={item.name} className={`rounded-xl border p-3 ${index === 1 ? 'border-orange-400/70 bg-orange-500/10' : 'border-line/70'}`}>
            <p className="text-xs text-slate-300">{item.name}</p>
            <p className="mt-1 font-display text-2xl font-semibold text-white">{item.o2} <span className="text-sm font-normal text-slate-300">O₂</span></p>
            <p className="text-sm text-slate-300">{item.pressure}</p>
          </div>)}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          The challenge expects a Moon base and rovers at <span className="font-medium text-amber-200">30% oxygen or more</span>, and NASA has considered up to 34% O₂ at 8.2 psia for exploration vehicles (26.5% at 10.2 psia is another option).
          Even 30% is more than a 40% increase over Earth’s air, making materials much more flammable, so all three steps need data at these conditions.
          The app uses this <span className="font-medium text-amber-200">30–34% O₂, 8.2–10.2 psi</span> band for Mission relevance; Fire scenarios predict at 30% and 10.2 psi.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5"><SourceTag source={SOURCES.challenge} /><SourceTag source={SOURCES.brePsi} /></div>
        {evidence?.coverage && <div className="mt-5 border-t border-line/70 pt-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-widest text-orange-300">Where the PSI tests sit vs these atmospheres</h4>
          <CoverageMap data={evidence.coverage} highlight={COVERAGE_FOCUS[pillar.id]} focusLabel={pillar.name} />
        </div>}
      </div>}
    </Card>

    <section aria-labelledby="spinoffs-title" className="border-t border-line/70 pt-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">Beyond the three steps</p>
      <h3 id="spinoffs-title" className="mt-1 font-display text-lg font-semibold text-white">Back on Earth</h3>
      <p className="mt-1 text-sm text-slate-300">Space fire-safety work has also improved fire safety on the ground.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {SPINOFFS.map((item) => <Card key={item.name}>
          <div className="flex items-center gap-2 text-orange-300"><PillarIcon id={item.pillar} className="h-5 w-5" /><p className="font-semibold text-white">{item.name}</p></div>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{item.text}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">{item.sources.map((source) => <SourceTag key={source.label} source={source} />)}</div>
        </Card>)}
      </div>
    </section>
  </div>
}
