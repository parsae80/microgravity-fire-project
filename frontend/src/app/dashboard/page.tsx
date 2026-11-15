'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import SiteHeader from '@/components/layout/SiteHeader'
import SafetyFocusFilter from '@/components/workspaces/SafetyFocusFilter'
import { Notice } from '@/components/ui'
import { api } from '@/lib/api'
import { useAppStore, type Tab } from '@/store/useAppStore'

const loading = () => <p className="rounded-xl border border-line p-8 text-sm text-muted" role="status">Loading workspace…</p>
const EvidenceExplorer = dynamic(() => import('@/components/workspaces/EvidenceExplorer'), { loading })
const MissionRanking = dynamic(() => import('@/components/workspaces/MissionRanking'), { loading })
const ScenarioLab = dynamic(() => import('@/components/workspaces/ScenarioLab'), { loading })
const ExperimentalDataLab = dynamic(() => import('@/components/workspaces/ExperimentalDataLab'), { loading })
const MethodsData = dynamic(() => import('@/components/workspaces/MethodsData'), { loading })

const WORKSPACES: { id: Tab; number: string; title: string; description: string }[] = [
  { id: 'evidence', number: '01', title: 'Evidence Explorer', description: 'Search, compare, and identify missing experimental evidence.' },
  { id: 'ranking', number: '02', title: 'Mission Ranking', description: 'Prioritize investigations for a specific mission and safety function.' },
  { id: 'scenario', number: '03', title: 'Scenario Lab', description: 'Explore documented fire envelopes, model coverage, and illustrative flame behavior.' },
  { id: 'data', number: '04', title: 'Experimental Data Lab', description: 'Upload and inspect your own experiment records and telemetry.' },
]

const LEGACY: Record<string, Tab> = {
  explore: 'evidence', envelope: 'scenario', sandbox: 'scenario',
  telemetry: 'data', visualizer: 'scenario', models: 'methods',
}
const HABITAT_KEYS = ['iss', 'moon_base', 'rover', 'mars_base', 'spacesuit']

export default function DashboardPage() {
  const { tab, setTab, habitats, setHabitats, habitatKey, setHabitatKey, audience, setAudience, openChat } = useAppStore()
  const [apiError, setApiError] = useState('')

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const requested = query.get('tab')
    if (requested === 'agent') openChat()
    else if (requested) {
      const next = LEGACY[requested] ?? requested
      if ([...WORKSPACES.map((workspace) => workspace.id), 'methods'].includes(next)) setTab(next as Tab)
    }
    const h = query.get('habitat')
    if (h && HABITAT_KEYS.includes(h)) setHabitatKey(h)
  }, [openChat, setHabitatKey, setTab])

  useEffect(() => {
    api.habitats().then((h) => { setHabitats(h); setApiError('') }).catch((err) => setApiError((err as Error).message))
  }, [setHabitats])

  // Keep deep links useful without forcing a full client-side route transition.
  function navigate(target: Tab) {
    setTab(target)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', target)
    window.history.replaceState(null, '', url.toString())
  }

  const active = WORKSPACES.find((item) => item.id === tab)
  const habitat = habitats.find((item) => item.key === habitatKey)

  return (
    <>
      <SiteHeader variant="app" />
      <main id="main" className="mx-auto max-w-[1480px] px-4 pb-24 pt-20 sm:px-6">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">NASA Space Apps 2026 · Scientific evidence system</p>
            <h1 className="display-md mt-2">Flame in Freefall</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">From microgravity combustion evidence to mission-specific research decisions.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="mission-habitat" className="text-xs text-muted">Mission environment</label>
            <select id="mission-habitat" value={habitatKey} onChange={(event) => setHabitatKey(event.target.value)}
              className="max-w-[220px] rounded-lg border border-line bg-panel px-3 py-2 text-sm">
              {(habitats.length ? habitats : [{ key: habitatKey, label: `${habitatKey.replace('_', ' ')} (not loaded)`, assumption: false }]).map((item) => (
                <option key={item.key} value={item.key}>{item.label}{item.assumption ? ' · assumed' : ''}</option>
              ))}
            </select>
            <div className="ml-1 flex rounded-lg border border-line p-0.5 text-sm" aria-label="Audience" role="group">
              {(['engineer', 'student'] as const).map((item) => (
                <button type="button" key={item} aria-pressed={audience === item} onClick={() => setAudience(item)}
                  className={`rounded-md px-3 py-1.5 capitalize ${audience === item ? 'bg-accent text-black' : 'text-muted'}`}>{item}</button>
              ))}
            </div>
          </div>
        </header>

        <nav aria-label="Scientific workspaces" className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {WORKSPACES.map((item) => (
            <button type="button" key={item.id} onClick={() => navigate(item.id)} aria-current={tab === item.id ? 'page' : undefined}
              className={`min-h-[104px] rounded-xl border p-4 text-left transition-colors ${tab === item.id ? 'border-accent/70 bg-accent/10 text-ink' : 'border-line bg-panel text-muted hover:border-accent/40 hover:text-ink'}`}>
              <span className="text-xs font-semibold tracking-widest text-accent">{item.number}</span>
              <span className="mt-1 block font-display text-base font-semibold">{item.title}</span>
              <span className="mt-1 block text-xs leading-relaxed text-muted">{item.description}</span>
            </button>
          ))}
        </nav>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-3">
          <span className="text-xs text-muted">{active ? active.description : 'Validation reports, provenance, scientific sources, and limitations.'}</span>
          <button type="button" onClick={() => navigate(tab === 'methods' ? 'evidence' : 'methods')}
            aria-current={tab === 'methods' ? 'page' : undefined}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold ${tab === 'methods' ? 'border-accent text-accent' : 'border-line text-muted hover:text-ink'}`}>
            Methods &amp; Data {tab === 'methods' ? '· Open' : '↗'}
          </button>
        </div>

        {apiError && tab !== 'data' && (
          <div className="mb-4"><Notice tone="warn">Dashboard services are unavailable: {apiError}. The Experimental Data Lab can still analyze uploaded files locally.</Notice></div>
        )}
        {habitat?.assumption && <div className="mb-4"><Notice tone="warn">{habitat.note}</Notice></div>}

        {(tab === 'evidence' || tab === 'ranking') && <SafetyFocusFilter />}
        <section aria-label={active?.title ?? 'Methods and data'}>
          {tab === 'evidence' && <EvidenceExplorer />}
          {tab === 'ranking' && <MissionRanking />}
          {tab === 'scenario' && <ScenarioLab />}
          {tab === 'data' && <ExperimentalDataLab />}
          {tab === 'methods' && <MethodsData />}
        </section>
        <footer className="mt-12 border-t border-line/60 pt-6 text-xs leading-relaxed text-muted">
          Research decision support only; not a certified fire-safety rating. NASA PSI does not supply direct lunar or Martian partial-gravity combustion measurements. Reported measurements, predictions, assumptions, and illustrative visuals are distinct evidence types.
        </footer>
      </main>
    </>
  )
}
