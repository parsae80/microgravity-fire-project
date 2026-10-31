'use client'

import Link from 'next/link'
import { useRef } from 'react'
import type { FlameState } from '@/components/three/FlameBillboard'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { gsap, useGSAP } from '@/lib/animation/gsap'
import FlameStage from './FlameStage'

export default function StoryHero() {
  const root = useRef<HTMLElement>(null)
  const flame = useRef<FlameState>({ b: 1 })
  const reduced = usePrefersReducedMotion()

  useGSAP(
    () => {
      if (reduced) return
      gsap.from('.hero-line > span', { yPercent: 110, duration: 1.1, ease: 'expo.out', stagger: 0.08, delay: 0.15 })
      gsap.from('.hero-fade', { autoAlpha: 0, y: 12, duration: 0.8, ease: 'power2.out', stagger: 0.1, delay: 0.7 })
      gsap
        .timeline({ scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom top', scrub: true } })
        .to('.hero-copy', { yPercent: -18, autoAlpha: 0, ease: 'none' }, 0)
        .to('.hero-flame', { scale: 0.85, yPercent: 6, ease: 'none' }, 0)
    },
    { scope: root, dependencies: [reduced] },
  )

  return (
    <section ref={root} aria-labelledby="hero-title" className="relative flex min-h-[100svh] items-center overflow-hidden">
      <div className="hero-flame absolute inset-y-0 right-0 w-full md:w-[60%]">
        <FlameStage state={flame} size={1.4} label="Illustrative flame burning under Earth gravity" className="h-full w-full" />
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'linear-gradient(90deg, rgb(var(--color-base)) 25%, rgb(var(--color-base) / 0.6) 55%, transparent 85%)' }}
      />

      <div className="hero-copy section-shell relative pt-14">
        <p className="hero-fade eyebrow">NASA Space Apps 2026 · Flame in Freefall</p>
        <h1 id="hero-title" className="display-xl mt-5">
          <span className="hero-line block overflow-hidden pb-[0.06em]">
            <span className="block">Fire doesn’t</span>
          </span>
          <span className="hero-line block overflow-hidden pb-[0.06em]">
            <span className="block text-accent">rise in space.</span>
          </span>
        </h1>
        <p className="hero-fade lede mt-6">
          Decades of NASA microgravity combustion experiments, ranked and interpreted for the habitats we are about to
          build on the Moon and Mars.
        </p>
        <div className="hero-fade mt-8 flex flex-wrap gap-3">
          <a href="#incidents" className="btn-primary">
            Begin the story
          </a>
          <Link href="/dashboard" className="btn-ghost">
            Open the dashboard
          </Link>
        </div>
      </div>

      <a href="#incidents" className="hero-fade absolute bottom-8 left-1/2 -translate-x-1/2 text-xs text-muted">
        Scroll ↓
      </a>
    </section>
  )
}
