'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import SiteHeader from '@/components/layout/SiteHeader'
import SafetyFocusFilter from '@/components/workspaces/SafetyFocusFilter'
import { Notice } from '@/components/ui'
import { api } from '@/lib/api'
import { useAppStore, type Tab } from '@/store/useAppStore'

const Loading = () => <p className="rounded-xl border border-line p-6 text-sm text-slate-300" role="status">Loading…</p>
const EvidenceExplorer = dynamic(() => import('@/components/workspaces/EvidenceExplorer'), { loading: Loading })
const MissionRanking = dynamic(() => import('@/components/workspaces/MissionRanking'), { loading: Loading })
const ScenarioLab = dynamic(() => import('@/components/workspaces/ScenarioLab'), { loading: Loading })
const ExperimentalDataLab = dynamic(() => import('@/components/workspaces/ExperimentalDataLab'), { loading: Loading })
const SafetySystems = dynamic(() => import('@/components/workspaces/SafetySystems'), { loading: Loading })
const MethodsData = dynamic(() => import('@/components/workspaces/MethodsData'), { loading: Loading })

const NAV: { id: Tab; name: string; subtitle: string }[] = [
  { id: 'evidence', name: 'Explore evidence', subtitle: 'What did NASA investigate?' },
  { id: 'ranking', name: 'Rank for a mission', subtitle: 'Which studies are relevant?' },
  { id: 'scenario', name: 'Explore fire scenarios', subtitle: 'What is measured or predicted?' },
  { id: 'data', name: 'Analyze data', subtitle: 'NASA PSI tables or your own file' },
  { id: 'systems', name: 'Safety systems', subtitle: 'What informs next-gen equipment?' },
]
const LEGACY: Record<string, Tab> = {
  explore: 'evidence', envelope: 'scenario', sandbox: 'scenario',
  telemetry: 'data', visualizer: 'scenario', models: 'methods',
}
const HABITAT_KEYS = ['iss', 'moon_base', 'rover', 'mars_base', 'spacesuit']

export default function DashboardPage() {
  const { tab, setTab, habitats, setHabitats, habitatKey, setHabitatKey, openChat } = useAppStore()
  const [apiError, setApiError] = useState('')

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

  useEffect(() => {
    api.habitats().then((value) => { setHabitats(value); setApiError('') }).catch((error) => setApiError((error as Error).message))
  }, [setHabitats])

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

      <nav aria-label="Dashboard sections" className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {NAV.map((item, index) => {
          const active = tab === item.id
          return <button type="button" key={item.id} onClick={() => navigate(item.id)} aria-current={active ? 'page' : undefined}
            className={`min-h-[88px] rounded-xl border px-4 py-3 text-left transition-colors ${active ? 'border-orange-400 bg-orange-500/15' : 'border-slate-600/60 bg-panel hover:border-slate-400'}`}>
            <span className="block text-xs font-bold text-orange-300">0{index + 1}</span>
            <span className="mt-1 block text-base font-semibold text-white">{item.name}</span>
            <span className="mt-1 block text-xs text-slate-300">{item.subtitle}</span>
          </button>
        })}
      </nav>

      {tab === 'methods' ? <div className="mb-5"><button type="button" onClick={() => navigate('evidence')} className="text-sm font-semibold text-orange-300 hover:underline">← Back to evidence</button></div> : null}
      {apiError && tab !== 'data' && <div className="mb-5"><Notice tone="warn">The server is unavailable ({apiError}). Investigation data cannot be loaded. You can still explore a local file under “Analyze data”.</Notice></div>}
      {habitat?.assumption && tab === 'ranking' && <div className="mb-5"><Notice tone="warn">{habitat.note || 'The selected habitat atmosphere is an assumption, not a measured Mars atmosphere.'}</Notice></div>}
      {/* The safety-goal filter changes ranking scores; the evidence catalog shows each card's safety steps instead. */}
      {tab === 'ranking' && <SafetyFocusFilter />}

      <section aria-label={NAV.find((item) => item.id === tab)?.name ?? 'Methods and sources'}>
        {tab === 'evidence' && <EvidenceExplorer />}
        {tab === 'ranking' && <MissionRanking />}
        {tab === 'scenario' && <ScenarioLab />}
        {tab === 'data' && <ExperimentalDataLab />}
        {tab === 'systems' && <SafetySystems />}
        {tab === 'methods' && <MethodsData />}
      </section>
      <footer className="mt-12 border-t border-line/70 pt-6 text-xs leading-relaxed text-slate-400">
        Research decision support, not a certified fire-safety rating. PSI does not provide direct lunar/Martian partial-gravity combustion evidence. Catalog metadata, experimental measurements, model estimates and illustrations must not be conflated.
      </footer>
    </main>
  </>
}
