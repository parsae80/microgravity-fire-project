import type { GravityBounds } from '@/lib/types'
import { Notice } from './ui'

export function GravityBand({ bounds }: { bounds: GravityBounds }) {
  const pos = Math.min(Math.max(bounds.gravity_g, 0), 1) * 100

  return (
    <Notice tone="warn">
      <p className="font-semibold">
        {bounds.habitat_label} · {bounds.gravity_g} g · no direct combustion data
      </p>
      <p className="mt-1">{bounds.note}</p>

      <div className="relative mt-4 h-3 rounded bg-gradient-to-r from-sky-500/50 to-orange-500/50">
        <div className="absolute -top-1 h-5 w-0.5 bg-white" style={{ left: `${pos}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-xs">
        <span>0 g · microgravity bound (predictions below)</span>
        <span>1 g · Earth gravity (not modeled)</span>
      </div>

      <div className="mt-3 text-xs">
        {bounds.normal_gravity_reference.length === 0 ? (
          <p>{bounds.one_g_evidence ?? 'No 1 g tests loaded for this hardware family.'}</p>
        ) : (
          <ul className="space-y-1">
            {bounds.normal_gravity_reference.map((r) => (
              <li key={`${r.investigation_id}/${r.test_id}`}>
                1 g test {r.investigation_id}/{r.test_id} · source {r.source_ref}
              </li>
            ))}
          </ul>
        )}
        {bounds.emulation_reference && <p className="mt-2 italic">{bounds.emulation_reference}</p>}
      </div>
    </Notice>
  )
}
