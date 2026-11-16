'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { HABITATS_STATIC } from '@/lib/storyContent'
import type { Habitat } from '@/lib/types'
import { PSI_TO_KPA, fmt, kpaToPsi } from '@/lib/units'

const po2Psi = (h: Habitat) => ((h.x_o2 ?? 0) * (h.pressure_kpa ?? 0)) / PSI_TO_KPA

function Bar({ value, marker, label }: { value: number; marker: number; label: string }) {
  return (
    <div>
      <div className="relative h-2 rounded-full bg-line">
        <div
          className="h-2 origin-left rounded-full bg-accent"
          style={{
            transform: `scaleX(${Math.min(Math.max(value, 0), 1)})`,
            transition: 'transform 700ms var(--ease-out)',
          }}
        />
        <div className="absolute -top-1 h-4 w-px bg-ink/70" style={{ left: `${marker * 100}%` }} aria-hidden />
      </div>
      <p className="mt-1 text-xs text-muted">{label}</p>
    </div>
  )
}

export default function HabitatScene() {
  const [habitats, setHabitats] = useState<Habitat[]>(HABITATS_STATIC)
  const [key, setKey] = useState('moon_base')

  useEffect(() => {
    api
      .habitats()
      .then((h) => {
        if (h.length) setHabitats(h)
      })
      .catch(() => {})
  }, [])

  const list = habitats.filter((h) => h.x_o2 != null && h.pressure_kpa != null)
  const selected = list.find((h) => h.key === key) ?? list[0]
  const earth = list.find((h) => h.key === 'iss') ?? HABITATS_STATIC[0]
  const maxPo2 = Math.max(...list.map(po2Psi))
  const ratio = (selected.x_o2 ?? 0) / (earth.x_o2 ?? 1)
  const partialGravity = selected.gravity_g != null && selected.gravity_g > 0.05 && selected.gravity_g < 0.95

  const insight =
    selected.key === 'iss'
      ? 'The reference point: sea-level air.'
      : selected.key === 'spacesuit'
        ? 'Pure oxygen at low pressure keeps suits flexible, and makes oxygen concentration the highest a crew member ever lives in.'
        : `Oxygen partial pressure is ${fmt(po2Psi(selected))} psi, almost the same as Earth’s ${fmt(po2Psi(earth))} psi. But the oxygen fraction is ${ratio.toFixed(2)}× Earth’s, and flammability depends strongly on oxygen concentration.`

  return (
    <section aria-labelledby="habitat-title" className="border-y border-line/60 bg-surface py-32">
      <div className="section-shell grid gap-12 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="eyebrow">The habitats</p>
          <h2 id="habitat-title" className="display-lg mt-3">
            Same pressure. More oxygen.
          </h2>
          <p className="lede mt-6">
            To shorten spacewalk preparation, lunar bases and rovers will likely run richer oxygen at lower pressure
            than Earth. Pick a habitat to see what that means.
          </p>
          <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label="Choose a habitat">
            {list.map((h) => (
              <button
                key={h.key}
                type="button"
                aria-pressed={h.key === selected.key}
                onClick={() => setKey(h.key)}
                className={`rounded-full px-4 py-2 text-sm transition-colors duration-200 ${
                  h.key === selected.key ? 'bg-accent text-black' : 'bg-ink/5 text-muted hover:text-ink'
                }`}
              >
                {h.label}
                {h.assumption ? '*' : ''}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-line bg-panel p-8" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h3 className="font-display text-2xl font-semibold">{selected.label}</h3>
            {selected.assumption && (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs text-amber-300">
                Assumed atmosphere
              </span>
            )}
          </div>

          <dl className="mt-6 grid grid-cols-3 gap-4">
            <div>
              <dt className="text-xs text-muted">Oxygen</dt>
              <dd className="font-display text-4xl font-semibold tabular-nums">{fmt((selected.x_o2 ?? 0) * 100, 0)}%</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Pressure</dt>
              <dd className="font-display text-4xl font-semibold tabular-nums">
                {fmt(kpaToPsi(selected.pressure_kpa ?? 0), 1)}
                <span className="ml-1 text-base text-muted">psi</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">O₂ pressure</dt>
              <dd className="font-display text-4xl font-semibold tabular-nums">
                {fmt(po2Psi(selected), 1)}
                <span className="ml-1 text-base text-muted">psi</span>
              </dd>
            </div>
          </dl>

          <div className="mt-8 space-y-5">
            <Bar value={selected.x_o2 ?? 0} marker={earth.x_o2 ?? 0} label="Oxygen fraction · line marks Earth" />
            <Bar
              value={po2Psi(selected) / maxPo2}
              marker={po2Psi(earth) / maxPo2}
              label="Oxygen partial pressure · line marks Earth"
            />
          </div>

          <p className="mt-8 text-sm leading-relaxed text-ink/90">{insight}</p>
          <p className="mt-3 text-xs text-muted">
            Gravity: {selected.gravity_g == null ? 'not applicable' : `${selected.gravity_g} g`}
            {partialGravity && ' · no combustion data exists at this gravity level'}
          </p>
          {selected.assumption && <p className="mt-1 text-xs text-muted">{selected.note}</p>}

          <Link href={`/dashboard?tab=explore&habitat=${selected.key}`} className="btn-ghost mt-8">
            See the evidence for this habitat →
          </Link>
        </div>
      </div>
    </section>
  )
}
