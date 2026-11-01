'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import FireSandbox from '@/components/FireSandbox'
import InvestigationRanker from '@/components/InvestigationRanker'
import ModelCard from '@/components/ModelCard'
import SiteHeader from '@/components/layout/SiteHeader'
import { Notice } from '@/components/ui'
import { api } from '@/lib/api'
import { useAppStore, type Tab } from '@/store/useAppStore'

const loading = () => <p className="p-6 text-sm text-muted">Loading…</p>
const HabitatEnvelope = dynamic(() => import('@/components/HabitatEnvelope'), { ssr: false, loading })
const FlameScene3D = dynamic(() => import('@/components/FlameScene3D'), { ssr: false, loading })
const TelemetryAnalyzer = dynamic(() => import('@/components/TelemetryAnalyzer'), { ssr: false, loading })

const TABS: { id: Tab; label: string }[] = [
  { id: 'explore', label: 'Investigations & ranking' },
  { id: 'envelope', label: 'Fire envelope' },
  { id: 'sandbox', label: 'Prediction sandbox' },
  { id: 'telemetry', label: 'Telemetry analysis' },
  { id: 'visualizer', label: 'Flame visualizer' },
  { id: 'models', label: 'Model card' },
]
const TAB_IDS = TABS.map((t) => t.id as string)
const HABITAT_KEYS = ['iss', 'moon_base', 'rover', 'mars_base', 'spacesuit']

export default function DashboardPage() {
  const { tab, setTab, habitats, setHabitats, habitatKey, setHabitatKey, audience, setAudience, openChat } =
    useAppStore()
  const [apiError, setApiError] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const t = params.get('tab')
    if (t === 'agent') openChat()
    else if (t && TAB_IDS.includes(t)) setTab(t as Tab)
    const h = params.get('habitat')
    if (h && HABITAT_KEYS.includes(h)) setHabitatKey(h)
  }, [setTab, setHabitatKey, openChat])

  useEffect(() => {
    api
      .habitats()
      .then(setHabitats)
      .catch((e) => setApiError(`Backend unreachable: ${(e as Error).message}`))
  }, [setHabitats])

  const habitat = habitats.find((h) => h.key === habitatKey)

  return (
    <>
      <SiteHeader variant="app" />
      <main id="main" className="mx-auto max-w-[1440px] px-6 pb-28 pt-20">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Dashboard</p>
            <h1 className="display-md mt-2">Microgravity fire evidence</h1>
            <p className="mt-1 text-sm text-muted">Research decision support · NASA PSI data</p>
          </div>
          <div className="flex items-center gap-3">
            <label className="sr-only" htmlFor="habitat-select">
              Habitat
            </label>
            <select
              id="habitat-select"
              value={habitatKey}
              onChange={(e) => setHabitatKey(e.target.value)}
              className="rounded-lg border border-line bg-panel px-3 py-2 text-sm"
            >
              {habitats.map((h) => (
                <option key={h.key} value={h.key}>
                  {h.label}
                  {h.assumption ? ' (assumed atmosphere)' : ''}
                </option>
              ))}
            </select>
            <div className="flex rounded-lg border border-line p-0.5 text-sm" role="group" aria-label="Audience">
              {(['engineer', 'student'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={audience === a}
                  onClick={() => setAudience(a)}
                  className={`rounded-md px-3 py-1.5 capitalize ${audience === a ? 'bg-accent text-black' : 'text-muted'}`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>
        </header>

        {apiError && (
          <div className="mb-4">
            <Notice tone="error">{apiError}</Notice>
          </div>
        )}
        {habitat?.assumption && (
          <div className="mb-4">
            <Notice tone="warn">{habitat.note}</Notice>
          </div>
        )}

        <nav aria-label="Dashboard sections" className="mb-6 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)}
              className={`rounded-full px-4 py-2 text-sm transition-colors duration-200 ${
                tab === t.id ? 'bg-ink text-base' : 'bg-ink/5 text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {tab === 'explore' && <InvestigationRanker />}
        {tab === 'envelope' && <HabitatEnvelope />}
        {tab === 'sandbox' && <FireSandbox />}
        {tab === 'telemetry' && <TelemetryAnalyzer />}
        {tab === 'visualizer' && <FlameScene3D />}
        {tab === 'models' && <ModelCard />}

        <footer className="mt-12 border-t border-line/60 pt-6 text-xs text-muted">
          Data: NASA Physical Sciences Informatics (PSI) and NASA Technical Reports Server (NTRS). No partial-gravity
          combustion data exists in PSI; Moon and Mars are shown only as bounds. Not a certified safety rating.
        </footer>
      </main>
    </>
  )
}
