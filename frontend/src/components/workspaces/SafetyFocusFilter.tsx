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
  const allSelected = ALL.every((goal) => functions.includes(goal))
  return <div className="rounded-xl border border-line bg-panel p-4">
    <h3 className="text-sm font-semibold text-white">Fire-safety focus</h3>
    <p className="mt-1 text-xs text-slate-400">Filters the investigation list and mission ranking.</p>
    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Fire-safety focus">
      <button type="button" aria-pressed={allSelected} onClick={() => setFunctions(ALL)}
        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${allSelected ? 'border-orange-400 bg-orange-500 text-slate-950' : 'border-line bg-white/5 text-slate-200 hover:border-orange-300 hover:text-white'}`}>
        All three safety goals
      </button>
      {ALL.map((key) => <button type="button" key={key} aria-pressed={functions.length === 1 && functions[0] === key}
        onClick={() => setFunctions([key])}
        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${functions.length === 1 && functions[0] === key ? 'border-orange-400 bg-orange-500 text-slate-950' : 'border-line bg-white/5 text-slate-200 hover:border-orange-300 hover:text-white'}`}>
        {TEXT[key]}
      </button>)}
    </div>
  </div>
}
