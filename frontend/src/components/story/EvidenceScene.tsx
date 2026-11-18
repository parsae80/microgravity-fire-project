'use client'

import { useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { api, DASHBOARD_DATA, preload } from '@/lib/api'
import { gsap, useGSAP } from '@/lib/animation/gsap'
import { FAMILIES } from '@/lib/storyContent'

export default function EvidenceScene() {
  const root = useRef<HTMLElement>(null)
  const reduced = usePrefersReducedMotion()
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    api
      .investigations()
      .then((rows) => {
        const c: Record<string, number> = {}
        rows.forEach((r) => {
          c[r.family] = (c[r.family] ?? 0) + r.n_tests
        })
        setCounts(c)
      })
      .catch(() => setOffline(true))
    // Readers usually continue to the dashboard; fetch its data while the browser is idle.
    const warm = () => preload(...DASHBOARD_DATA)
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 4000 })
      return () => window.cancelIdleCallback(id)
    }
    const t = window.setTimeout(warm, 2000)
    return () => window.clearTimeout(t)
  }, [])

  useGSAP(
    () => {
      if (reduced) return
      gsap.fromTo(
        '.family-card',
        { clipPath: 'inset(100% 0% 0% 0%)', y: 40 },
        {
          clipPath: 'inset(0% 0% 0% 0%)',
          y: 0,
          duration: 1,
          ease: 'expo.out',
          stagger: 0.12,
          scrollTrigger: { trigger: '.family-grid', start: 'top 75%' },
        },
      )
    },
    { scope: root, dependencies: [reduced], revertOnUpdate: true },
  )

  const countText = (key: string) => {
    if (offline) return 'API offline'
    if (!counts) return 'Loading…'
    const n = counts[key] ?? 0
    return n > 0 ? `${n} tests loaded` : 'Awaiting PSI tables'
  }

  return (
    <section ref={root} aria-labelledby="evidence-title" className="py-32">
      <div className="section-shell">
        <p className="eyebrow">The evidence</p>
        <h2 id="evidence-title" className="display-lg mt-3 max-w-5xl">
          Five kinds of experiment. One question: will it burn?
        </h2>
        <p className="lede mt-6 max-w-3xl">
          NASA’s Physical Sciences Informatics database holds the results. The dashboard groups them by the hardware
          that produced them, so like is only ever compared with like.
        </p>

        <div className="family-grid mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {FAMILIES.map((f) => (
            <article key={f.key} className="family-card rounded-2xl border border-line bg-panel p-6">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-xl font-semibold">{f.title}</h3>
                <span className="whitespace-nowrap rounded-full bg-ink/5 px-2.5 py-1 text-xs text-muted">
                  {countText(f.key)}
                </span>
              </div>
              <p className="mt-2 text-xs uppercase tracking-wider text-muted">{f.hardware}</p>
              <p className="mt-4 text-sm leading-relaxed text-ink/90">{f.role}</p>
              <ul className="mt-5 flex flex-wrap gap-1.5" aria-label="Investigations">
                {f.investigations.map((inv) => (
                  <li key={inv} className="rounded-full bg-accent/10 px-2.5 py-1 text-xs text-accent">
                    {inv}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
