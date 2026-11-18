'use client'

import { useRef } from 'react'
import type { FlameState } from '@/components/three/FlameBillboard'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { gsap, useGSAP } from '@/lib/animation/gsap'
import { segment, smoothstep } from '@/lib/animation/progress'
import { GRAVITY_STEPS } from '@/lib/storyContent'
import { FlameFallback } from './FlameFallback'
import FlameStage from './FlameStage'

export default function GravityScene() {
  const root = useRef<HTMLElement>(null)
  const flame = useRef<FlameState>({ b: 1 })
  const stateLabel = useRef<HTMLSpanElement>(null)
  const reduced = usePrefersReducedMotion()

  useGSAP(
    () => {
      if (reduced) return
      const steps = gsap.utils.toArray<HTMLElement>('.g-step')
      gsap.set(steps.slice(1), { autoAlpha: 0 })

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: root.current,
          start: 'top top',
          end: '+=2600',
          scrub: 0.6,
          pin: true,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            // 0.00-0.20 Earth flame · 0.20-0.75 gravity removed · 0.75-1.00 microgravity + "no data" note
            const b = 1 - smoothstep(segment(self.progress, 0.2, 0.75))
            flame.current.b = b
            if (stateLabel.current) {
              stateLabel.current.textContent =
                b > 0.98 ? 'Earth · 1 g' : b < 0.02 ? 'Microgravity' : 'Transition · illustrative'
            }
          },
        },
      })

      steps.forEach((el, i) => {
        const at = i * 0.25
        if (i > 0) tl.fromTo(el, { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.08 }, at)
        if (i < steps.length - 1) tl.to(el, { autoAlpha: 0, y: -30, duration: 0.08 }, at + 0.2)
      })
      tl.fromTo('.g-gauge', { scaleX: 1 }, { scaleX: 0, ease: 'none', duration: 0.55 }, 0.2)
      tl.set({}, {}, 1)
    },
    { scope: root, dependencies: [reduced], revertOnUpdate: true },
  )

  if (reduced) {
    return (
      <section aria-labelledby="gravity-title" className="py-32">
        <div className="section-shell">
          <p className="eyebrow">The physics</p>
          <h2 id="gravity-title" className="display-md mt-3">
            How gravity shapes a flame
          </h2>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <figure className="h-72 rounded-2xl border border-line bg-surface">
              <FlameFallback b={1} />
              <figcaption className="sr-only">Earth gravity: buoyant teardrop flame</figcaption>
            </figure>
            <figure className="h-72 rounded-2xl border border-line bg-surface">
              <FlameFallback b={0} />
              <figcaption className="sr-only">Microgravity: spherical blue flame</figcaption>
            </figure>
          </div>
          <div className="mt-12 space-y-10">
            {GRAVITY_STEPS.map((s) => (
              <div key={s.title}>
                <h3 className="font-display text-2xl font-semibold">{s.title}</h3>
                <p className="lede mt-2">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section ref={root} aria-labelledby="gravity-title" className="relative h-[100svh] overflow-hidden">
      <div className="section-shell grid h-full items-center gap-8 pt-14 md:grid-cols-2">
        <div className="relative h-[42svh] md:h-[70svh]">
          <FlameStage
            state={flame}
            size={1.4}
            label="Illustrative flame changing from Earth gravity to microgravity"
            className="h-full w-full"
          />
          <div className="absolute inset-x-0 bottom-0">
            <div className="flex justify-between text-xs text-muted">
              <span>Gravity</span>
              <span ref={stateLabel} aria-live="polite">
                Earth · 1 g
              </span>
            </div>
            <div className="mt-2 h-1 rounded bg-line" aria-hidden>
              <div className="g-gauge h-1 origin-left rounded bg-accent" />
            </div>
          </div>
        </div>

        <div>
          <p className="eyebrow">The physics</p>
          <h2 id="gravity-title" className="sr-only">
            How gravity shapes a flame
          </h2>
          <div className="mt-6 grid">
            {GRAVITY_STEPS.map((s) => (
              <div key={s.title} className="g-step [grid-area:1/1]">
                <h3 className="display-md">{s.title}</h3>
                <p className="lede mt-4">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
