'use client'

import type { SafetyFunction } from '@/lib/types'
import { useAppStore } from '@/store/useAppStore'

const ALL: SafetyFunction[] = ['prevention', 'detection', 'suppression']
const TEXT: Record<SafetyFunction, string> = {
  prevention: 'Prevention — ignition and materials',
  detection: 'Detection — smoke and sensors',
  suppression: 'Suppression — extinguishment and dilution',
}

/** A single predictable filter, shared by search and mission ranking. */
export default function SafetyFocusFilter() {
  const functions = useAppStore((state) => state.functions)
  const setFunctions = useAppStore((state) => state.setFunctions)
  const selected = functions.length === ALL.length ? 'all' : functions.length === 1 ? functions[0] : 'all'
  return <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3">
    <label htmlFor="fire-safety-focus" className="text-sm font-semibold text-white">Fire-safety focus</label>
    <select id="fire-safety-focus" className="lab-input max-w-[355px]" value={selected}
      onChange={(event) => setFunctions(event.target.value === 'all' ? ALL : [event.target.value as SafetyFunction])}>
      <option value="all">All three safety goals</option>
      {ALL.map((key) => <option value={key} key={key}>{TEXT[key]}</option>)}
    </select>
    <p className="text-xs text-slate-300">Filters both investigation search and ranking.</p>
  </div>
}
