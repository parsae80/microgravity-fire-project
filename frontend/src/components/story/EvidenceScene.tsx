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

  const count = (key: string) => {
    if (offline || !counts) return null
    return counts[key] ?? 0
  }
  const status = offline ? 'API offline' : !counts ? 'Loading…' : null

  // Bento layout on wide screens: the droplet family (the footage above) leads.
  const SPAN: Record<string, string> = {
    droplet: 'md:col-span-2 lg:col-span-3 lg:row-span-2',
    flow_duct: 'lg:col-span-3',
    gaseous: 'lg:col-span-3',
    spacecraft_scale: 'lg:col-span-3',
    detection: 'md:col-span-2 lg:col-span-3',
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

        <div className="family-grid mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-6">
          {FAMILIES.map((f) => {
            const featured = f.key === 'droplet'
            const n = count(f.key)
            return (
              <article
                key={f.key}
                className={`family-card glass-card flex flex-col rounded-2xl p-6 sm:p-7 ${SPAN[f.key] ?? ''}`}
              >
                {featured && (
                  // A still from the NASA droplet footage, fading into the card.
                  // eslint-disable-next-line @next/next/no-img-element -- decorative static still
                  <img
                    src="/sequences/droplet/poster.webp"
                    alt=""
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 right-0 h-full w-3/4 object-cover opacity-40 [mask-image:linear-gradient(to_left,black_20%,transparent)]"
                  />
                )}
                <div className="relative z-10 flex h-full flex-col">
                  <p className="text-xs uppercase tracking-wider text-muted">{f.hardware}</p>
                  <h3 className={`mt-2 font-display font-semibold ${featured ? 'text-3xl sm:text-4xl' : 'text-xl'}`}>
                    {f.title}
                  </h3>
                  <p className={`mt-3 leading-relaxed text-ink/85 ${featured ? 'max-w-sm text-[1rem]' : 'text-sm'}`}>
                    {f.role}
                  </p>

                  <div className="mt-auto flex flex-wrap items-end justify-between gap-4 pt-8">
                    <div>
                      <p
                        className={`font-display font-semibold leading-none tracking-tight text-accent tabular-nums ${
                          featured ? 'text-7xl sm:text-8xl' : 'text-5xl'
                        }`}
                      >
                        {n === null ? '—' : n}
                      </p>
                      <p className="mt-2 text-xs uppercase tracking-wider text-muted">
                        {status ?? (n ? 'tests loaded' : 'awaiting PSI tables')}
                      </p>
                    </div>
                    <ul className="flex flex-wrap justify-end gap-1.5" aria-label="Investigations">
                      {f.investigations.map((inv) => (
                        <li key={inv} className="rounded-full border border-accent/25 bg-accent/10 px-2.5 py-1 text-xs text-accent">
                          {inv}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
