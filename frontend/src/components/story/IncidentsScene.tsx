'use client'

import { useRef } from 'react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { gsap, useGSAP } from '@/lib/animation/gsap'
import { INCIDENTS } from '@/lib/storyContent'

export default function IncidentsScene() {
  const root = useRef<HTMLElement>(null)
  const reduced = usePrefersReducedMotion()

  useGSAP(
    () => {
      if (reduced) {
        // The first render runs before the reduced-motion preference is known; make sure the
        // hidden incidents from that pass are shown again in the static list.
        gsap.set('.incident', { clearProps: 'all' })
        return
      }
      const items = gsap.utils.toArray<HTMLElement>('.incident')
      gsap.set(items.slice(1), { autoAlpha: 0 })

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: root.current,
          start: 'top top',
          end: () => `+=${items.length * window.innerHeight * 0.8}`,
          scrub: 0.5,
          pin: true,
          invalidateOnRefresh: true,
        },
      })

      items.forEach((el, i) => {
        if (i > 0) tl.fromTo(el, { autoAlpha: 0, yPercent: 15 }, { autoAlpha: 1, yPercent: 0, duration: 0.35 }, i)
        if (i < items.length - 1) tl.to(el, { autoAlpha: 0, yPercent: -15, duration: 0.35 }, i + 0.65)
      })
      tl.fromTo('.incident-progress', { scaleX: 0 }, { scaleX: 1, ease: 'none', duration: items.length }, 0)
    },
    { scope: root, dependencies: [reduced], revertOnUpdate: true },
  )

  return (
    <section
      id="incidents"
      ref={root}
      aria-labelledby="incidents-title"
      className={reduced ? 'py-32' : 'relative flex h-[100svh] items-center'}
    >
      <div className="section-shell">
        <p className="eyebrow">Why it matters</p>
        <h2 id="incidents-title" className="display-md mt-3 max-w-2xl">
          Fire is the emergency a crew cannot walk away from.
        </h2>

        <div className={reduced ? 'mt-12 space-y-16' : 'mt-12 grid'}>
          {INCIDENTS.map((it) => (
            <article key={it.title} className={`incident ${reduced ? '' : '[grid-area:1/1]'}`}>
              <p className="display-xl tabular-nums text-accent">{it.year}</p>
              <h3 className="mt-4 font-display text-2xl font-semibold">{it.title}</h3>
              <p className="lede mt-3">{it.text}</p>
            </article>
          ))}
        </div>

        {!reduced && (
          <div className="mt-12 h-px w-full max-w-md bg-line" aria-hidden>
            <div className="incident-progress h-px origin-left bg-accent" />
          </div>
        )}
      </div>
    </section>
  )
}
