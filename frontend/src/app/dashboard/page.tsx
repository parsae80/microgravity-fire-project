'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import SiteHeader from '@/components/layout/SiteHeader'
import { Notice } from '@/components/ui'
import { api, DASHBOARD_DATA, preload } from '@/lib/api'
import { useAppStore, type Tab } from '@/store/useAppStore'

const Loading = () => <p className="rounded-xl border border-line p-6 text-sm text-slate-300" role="status">Loading…</p>
const EvidenceExplorer = dynamic(() => import('@/components/workspaces/EvidenceExplorer'), { loading: Loading })
const MissionRanking = dynamic(() => import('@/components/workspaces/MissionRanking'), { loading: Loading })
const ScenarioLab = dynamic(() => import('@/components/workspaces/ScenarioLab'), { loading: Loading })
const ExperimentalDataLab = dynamic(() => import('@/components/workspaces/ExperimentalDataLab'), { loading: Loading })
const SafetySystems = dynamic(() => import('@/components/workspaces/SafetySystems'), { loading: Loading })
const MethodsData = dynamic(() => import('@/components/workspaces/MethodsData'), { loading: Loading })

const NAV: { id: Tab; name: string; subtitle: string }[] = [
  { id: 'evidence', name: 'Investigations', subtitle: 'What NASA tested, side by side' },
  { id: 'systems', name: 'Fire-safety insights', subtitle: 'Prevention, detection, suppression' },
  { id: 'ranking', name: 'Mission relevance', subtitle: 'Ranked for spacecraft, Moon, Mars' },
  { id: 'data', name: 'Data for modeling', subtitle: 'Extract PSI tables or upload your own' },
  { id: 'scenario', name: 'Fire scenarios', subtitle: 'Predictions checked against tests' },
]
// Each section gets its own accent colour so the five tabs are easy to tell apart.
// Class names are written out in full so Tailwind keeps them.
const NAV_STYLE: Record<string, { bar: string; active: string; hover: string }> = {
  evidence: { bar: 'bg-sky-400', active: 'border-sky-400 bg-sky-500/10 ring-1 ring-sky-400/40', hover: 'hover:border-sky-400/60' },
  systems: { bar: 'bg-orange-400', active: 'border-orange-400 bg-orange-500/10 ring-1 ring-orange-400/40', hover: 'hover:border-orange-400/60' },
  ranking: { bar: 'bg-amber-400', active: 'border-amber-400 bg-amber-500/10 ring-1 ring-amber-400/40', hover: 'hover:border-amber-400/60' },
  data: { bar: 'bg-emerald-400', active: 'border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-400/40', hover: 'hover:border-emerald-400/60' },
  scenario: { bar: 'bg-violet-400', active: 'border-violet-400 bg-violet-500/10 ring-1 ring-violet-400/40', hover: 'hover:border-violet-400/60' },
}

const LEGACY: Record<string, Tab> = {
  explore: 'evidence', envelope: 'scenario', sandbox: 'scenario',
  telemetry: 'data', visualizer: 'scenario', models: 'methods',
}
const HABITAT_KEYS = ['iss', 'moon_base', 'rover', 'mars_base', 'spacesuit']

export default function DashboardPage() {
  const { tab, setTab, habitats, setHabitats, habitatKey, setHabitatKey, openChat } = useAppStore()
  const [apiError, setApiError] = useState('')
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const requested = query.get('tab')
    if (requested === 'agent') openChat()
    else if (requested) {
      const target = LEGACY[requested] ?? requested
      if ([...NAV.map((item) => item.id), 'methods'].includes(target)) setTab(target as Tab)
    }
    const requestedHabitat = query.get('habitat')
    if (requestedHabitat && HABITAT_KEYS.includes(requestedHabitat)) setHabitatKey(requestedHabitat)
  }, [openChat, setHabitatKey, setTab])

  // Load every tab's data in the background now, so switching tabs is instant.
  useEffect(() => { preload(...DASHBOARD_DATA) }, [])

  useEffect(() => {
    api.habitats().then((value) => { setHabitats(value); setApiError('') }).catch((error) => setApiError((error as Error).message))
  }, [setHabitats])

  // On phones the section tabs are a horizontal row; keep the selected one in view.
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'start' })
  }, [tab])

  function navigate(target: Tab) {
    setTab(target)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', target)
    window.history.replaceState(null, '', url.toString())
  }

  const habitat = habitats.find((item) => item.key === habitatKey)
  return <>
    <SiteHeader variant="app" />
    <main id="main" className="mx-auto max-w-[1320px] px-4 pb-24 pt-20 sm:px-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">NASA Space Apps 2026 · Research decision support</p>
          <h1 className="display-md mt-2 text-white">Microgravity fire evidence</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">Find relevant experiments, understand what they tell us, and see where evidence is missing.</p>
        </div>
        <button type="button" onClick={() => navigate('methods')} className="rounded-lg border border-line bg-panel px-4 py-2 text-sm font-medium text-slate-100 hover:border-accent focus-visible:outline-accent">Methods &amp; sources</button>
      </header>

      <nav ref={navRef} aria-label="Dashboard sections"
        className="-mx-4 mb-6 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-5">
        {NAV.map((item) => {
          const active = tab === item.id
          const style = NAV_STYLE[item.id]
          return <button type="button" key={item.id} onClick={() => navigate(item.id)} aria-current={active ? 'page' : undefined}
            className={`relative flex w-[200px] shrink-0 snap-start items-start overflow-hidden rounded-xl border px-4 py-3 text-left transition-colors sm:w-auto sm:min-h-[72px] ${active ? style.active : `border-slate-600/60 bg-panel ${style.hover}`}`}>
            <span aria-hidden className={`absolute inset-x-0 top-0 h-[3px] ${style.bar} ${active ? 'opacity-100' : 'opacity-50'}`} />
            <span className="min-w-0">
              <span className="block text-[1rem] font-semibold text-white">{item.name}</span>
              <span className="mt-1 block text-xs text-slate-300">{item.subtitle}</span>
            </span>
          </button>
        })}
      </nav>

      {tab === 'methods' ? <div className="mb-5"><button type="button" onClick={() => navigate('evidence')} className="text-sm font-semibold text-orange-300 hover:underline">← Back to evidence</button></div> : null}
      {apiError && tab !== 'data' && <div className="mb-5"><Notice tone="warn">The server is unavailable ({apiError}). Investigation data cannot be loaded. You can still explore a local file under “Data for modeling”.</Notice></div>}
      {habitat?.assumption && tab === 'ranking' && <div className="mb-5"><Notice tone="warn">{habitat.note || 'The selected habitat atmosphere is an assumption, not a measured Mars atmosphere.'}</Notice></div>}
      {/* The safety-goal filter changes ranking scores; the evidence catalog shows each card's safety steps instead. */}
      <section aria-label={NAV.find((item) => item.id === tab)?.name ?? 'Methods and sources'}>
        {tab === 'evidence' && <EvidenceExplorer />}
        {tab === 'ranking' && <MissionRanking />}
        {tab === 'scenario' && <ScenarioLab />}
        {tab === 'data' && <ExperimentalDataLab />}
        {tab === 'systems' && <SafetySystems />}
        {tab === 'methods' && <MethodsData />}
      </section>
    </main>
  </>
}
