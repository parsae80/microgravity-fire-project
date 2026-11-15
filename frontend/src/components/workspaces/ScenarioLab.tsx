'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import { Notice } from '@/components/ui'

const HabitatEnvelope = dynamic(() => import('@/components/HabitatEnvelope'), { ssr: false, loading: () => <p className="p-4 text-sm text-slate-300">Loading experimental evidence…</p> })
const FireSandbox = dynamic(() => import('@/components/FireSandbox'), { ssr: false, loading: () => <p className="p-4 text-sm text-slate-300">Loading model inputs…</p> })

type View = 'evidence' | 'prediction'

export default function ScenarioLab() {
  const [view, setView] = useState<View>('evidence')
  return <div className="space-y-5">
    <header>
      <h2 className="font-display text-2xl font-semibold text-white">Understand fire conditions</h2>
      <p className="mt-1 text-sm text-slate-300">Start with the experimental evidence. Explore model calculations separately, where a trained model is available.</p>
    </header>
    <div role="group" aria-label="Scenario views" className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setView('evidence')} aria-pressed={view === 'evidence'}
        className={`rounded-lg border px-4 py-2 text-sm font-semibold ${view === 'evidence' ? 'border-orange-400 bg-orange-500/15 text-white' : 'border-slate-600 text-slate-200 hover:border-slate-300'}`}>
        Recorded experiments
      </button>
      <button type="button" onClick={() => setView('prediction')} aria-pressed={view === 'prediction'}
        className={`rounded-lg border px-4 py-2 text-sm font-semibold ${view === 'prediction' ? 'border-orange-400 bg-orange-500/15 text-white' : 'border-slate-600 text-slate-200 hover:border-slate-300'}`}>
        Predictive modeling (when trained)
      </button>
    </div>
    {view === 'evidence' ? <HabitatEnvelope /> : <>
      <Notice tone="info">The controls below are user-selected scenarios, not NASA measurements. Predictions require trained models and evaluated coverage. CO₂ and helium dilution must not be described as validated extinguishment thresholds.</Notice>
      <FireSandbox />
    </>}
  </div>
}
