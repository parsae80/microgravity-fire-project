'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import FireSandbox from '@/components/FireSandbox'
import { Notice } from '@/components/ui'
import { useAppStore } from '@/store/useAppStore'

const HabitatEnvelope = dynamic(() => import('@/components/HabitatEnvelope'), { ssr: false, loading: () => <p className="p-4 text-sm text-muted">Loading evidence map…</p> })
const FlameScene3D = dynamic(() => import('@/components/FlameScene3D'), { ssr: false, loading: () => <p className="p-4 text-sm text-muted">Loading illustrative scene…</p> })
type View = 'conditions' | 'envelope' | 'flame'
const VIEWS: { id: View; label: string; detail: string }[] = [
  { id: 'conditions', label: 'Conditions & interventions', detail: 'Predictive coverage, CO₂ and helium what-if scenarios' },
  { id: 'envelope', label: 'Experimental envelope', detail: 'Recorded conditions and evidence gaps' },
  { id: 'flame', label: 'Flame behavior', detail: 'Illustrative buoyancy and fuel geometry' },
]

export default function ScenarioLab() {
  const [view, setView] = useState<View>('conditions')
  const { family, inputs, habitatKey } = useAppStore()
  const values = inputs[family]
  const o2 = typeof values.x_o2 === 'number' ? values.x_o2 : null
  const pressure = typeof values.pressure_kpa === 'number' ? values.pressure_kpa : null
  const co2 = typeof values.x_co2 === 'number' ? values.x_co2 : null
  const he = typeof values.x_he === 'number' ? values.x_he : null
  const compositionInvalid = [o2,co2,he].some((v)=>v!=null && (v<0||v>1)) || (o2??0)+(co2??0)+(he??0)>1.000001
  return <div className="space-y-5">
    <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-xl font-semibold">Scenario Lab</h2><p className="mt-1 text-sm text-muted">One shared set of scientific conditions across predictions, evidence, and flame illustration.</p></div><span className="rounded-full bg-accent/10 px-3 py-1 text-xs text-accent">{family.replace('_',' ')} · {habitatKey.replace('_',' ')}</span></div>
      <p className="mt-3 text-xs text-muted">Current input: ambient O₂ {typeof values.x_o2 === 'number' ? `${(values.x_o2*100).toFixed(1)}%` : 'unknown'} · pressure {typeof values.pressure_kpa === 'number' ? `${values.pressure_kpa.toFixed(2)} kPa` : 'unknown'}. These are user-selected conditions, not observed outcomes.</p>
      <div role="group" aria-label="Scenario Lab views" className="mt-4 flex flex-wrap gap-2">{VIEWS.map((item) => <button key={item.id} type="button" onClick={() => setView(item.id)} aria-pressed={view === item.id} title={item.detail} className={`rounded-lg border px-3 py-2 text-sm ${view === item.id ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}>{item.label}</button>)}</div>
      <p className="mt-2 text-xs text-muted">{VIEWS.find((item)=>item.id===view)?.detail}</p>
    </div>
    <Notice tone="info">Evidence-map points are measured records when loaded; predictions require a trained model and valid coverage. Flame renderings are illustrative, not numerical combustion simulations. Moon/Mars gravity has no direct PSI validation.</Notice>
    <div className="rounded-2xl border border-line bg-surface/70 p-4 text-sm">
      <h3 className="mb-2 font-semibold">What these conditions imply · deterministic interpretation</h3>
      {compositionInvalid ? <p className="text-amber-200">Gas fractions are inconsistent (negative, greater than one, or sum above 100%). Correct inputs before interpreting the atmosphere.</p> : <>
        <p className="text-muted">{o2!=null && pressure!=null && pressure>=0 ? `O₂ partial pressure = ${(o2*pressure).toFixed(2)} kPa (oxygen fraction × total pressure).` : 'O₂ partial pressure unavailable: oxygen fraction or pressure is missing.'} This calculation is not a flammability prediction.</p>
        {co2!=null || he!=null ? <p className="mt-2 text-muted">User-selected diluents: CO₂ {co2==null?'not specified':`${(co2*100).toFixed(1)}%`} · He {he==null?'not specified':`${(he*100).toFixed(1)}%`}. Dilution can alter mixture properties and combustion behavior, but this visualizer does not model an experimentally validated suppression threshold.</p> : null}
        <p className="mt-2 text-muted">The flame view reflects selected fuel geometry and illustrative gravity bounds. It does not physically solve the flame&apos;s response to oxygen, CO₂, or helium; those require verified experimental data and validated models.</p>
      </>}
    </div>
    {view === 'conditions' && <FireSandbox />}
    {view === 'envelope' && <HabitatEnvelope />}
    {view === 'flame' && <FlameScene3D />}
    <p className="text-xs text-muted">CO₂/He what-if controls in the prediction view modify gas composition and are research hypotheses; they are not certified suppression advice. Oxygen supplied by a burner must never be treated as ambient habitat oxygen.</p>
  </div>
}
