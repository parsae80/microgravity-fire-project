'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import FireSandbox from '@/components/FireSandbox'
import InvestigationRanker from '@/components/InvestigationRanker'
import ModelCard from '@/components/ModelCard'
import { Notice } from '@/components/ui'
import { api } from '@/lib/api'
import { useAppStore, type Tab } from '@/store/useAppStore'

const loading = () => <p className="p-6 text-sm text-muted">Loading…</p>
const HabitatEnvelope = dynamic(() => import('@/components/HabitatEnvelope'), { ssr: false, loading })
const FlameScene3D = dynamic(() => import('@/components/FlameScene3D'), { ssr: false, loading })
const AgentBrief = dynamic(() => import('@/components/AgentBrief'), { ssr: false, loading })

const TABS: { id: Tab; label: string }[] = [
  { id: 'explore', label: 'Investigations & ranking' },
  { id: 'envelope', label: 'Fire envelope' },
  { id: 'sandbox', label: 'Prediction sandbox' },
  { id: 'agent', label: 'AI engineering brief' },
  { id: 'visualizer', label: 'Flame visualizer' },
  { id: 'models', label: 'Model card' },
]

export default function Home() {
  const { tab, setTab, habitats, setHabitats, habitatKey, setHabitatKey, audience, setAudience } = useAppStore()
  const [apiError, setApiError] = useState('')

  useEffect(() => {
    api.habitats()
      .then(setHabitats)
      .catch((e) => setApiError(`Backend unreachable: ${(e as Error).message}`))
  }, [setHabitats])

  const habitat = habitats.find((h) => h.key === habitatKey)

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-6">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">🔥 Flame in Freefall</h1>
          <p className="text-muted">
            Fire-safety insights from NASA microgravity combustion investigations · research decision support
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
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
          <div className="flex rounded-lg border border-line p-0.5 text-sm">
            {(['engineer', 'student'] as const).map((a) => (
              <button
                key={a}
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

      <nav className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-2 text-sm ${
              tab === t.id ? 'bg-ink text-base' : 'bg-white/5 text-muted hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'explore' && <InvestigationRanker />}
      {tab === 'envelope' && <HabitatEnvelope />}
      {tab === 'sandbox' && <FireSandbox />}
      {tab === 'agent' && <AgentBrief />}
      {tab === 'visualizer' && <FlameScene3D />}
      {tab === 'models' && <ModelCard />}

      <footer className="mt-10 text-xs text-muted">
        Data: NASA Physical Sciences Informatics (PSI) and NASA Technical Reports Server (NTRS). No partial-gravity
        combustion data exists in PSI; Moon and Mars are shown only as bounds. Not a certified safety rating.
      </footer>
    </main>
  )
}
