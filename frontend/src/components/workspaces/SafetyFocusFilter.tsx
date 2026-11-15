'use client'

import type { SafetyFunction } from '@/lib/types'
import { useAppStore } from '@/store/useAppStore'

const DETAILS: Record<SafetyFunction, string> = {
  prevention: 'Ignition and material selection',
  detection: 'Smoke, aerosols and sensors',
  suppression: 'Extinction and inert dilution',
}
const ALL: SafetyFunction[] = ['prevention', 'detection', 'suppression']

/** One shared safety-function filter for both evidence and mission ranking. */
export default function SafetyFocusFilter() {
  const { functions, toggleFunction } = useAppStore()
  return (
    <fieldset className="mb-5 rounded-2xl border border-line bg-surface/60 p-4">
      <legend className="px-2 text-xs font-semibold uppercase tracking-widest text-muted">Fire-safety priorities · applies to both workspaces</legend>
      <div className="flex flex-wrap gap-2">
        {ALL.map((item) => (
          <label key={item} title={DETAILS[item]} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${functions.includes(item) ? 'border-accent/60 bg-accent/10 text-ink' : 'border-line text-muted'}`}>
            <input type="checkbox" className="mr-2 accent-orange-500" checked={functions.includes(item)} onChange={() => toggleFunction(item)} />
            <span className="capitalize">{item}</span>
            <span className="ml-2 hidden text-xs text-muted lg:inline">{DETAILS[item]}</span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Selecting zero priorities hides all matches rather than silently showing every investigation.</p>
    </fieldset>
  )
}
