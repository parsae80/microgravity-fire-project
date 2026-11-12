'use client'

import Link from 'next/link'
import { useEffect, useRef } from 'react'
import type { FlameState } from '@/components/three/FlameBillboard'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { gsap, useGSAP } from '@/lib/animation/gsap'
import FlameStage from './FlameStage'

const STRONG_SWIPE_PX_PER_SEC = 700
const REVERSAL_WINDOW_MS = 1600
const MIN_TRAVEL_BETWEEN_TURNS_PX = 38
const REQUIRED_REVERSALS = 2

export default function StoryHero() {
  const root = useRef<HTMLElement>(null)
  const flame = useRef<FlameState>({
    b: 1,
    windX: 0,
    windY: 0,
    turbulence: 0,
    ignition: 1,
  })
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

  useEffect(() => {
    // The static CSS fallback intentionally has no airflow animation.
    if (reduced) return

    const hero = root.current
    if (!hero) return
    const flameArea = hero.querySelector<HTMLElement>('.hero-flame')
    if (!flameArea) return

    let lastPointer: { x: number; y: number; at: number } | null = null
    let strokeDirection: { x: number; y: number } | null = null
    let lastStrongAt = 0
    let lastReversalAt = 0
    let reversalCount = 0
    let travelSinceTurn = 0
    let scrolledAway = false

    const resetGesture = () => {
      lastPointer = null
      strokeDirection = null
      lastStrongAt = 0
      lastReversalAt = 0
      reversalCount = 0
      travelSinceTurn = 0
    }

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return
      if (flame.current.ignition === 0) return

      const heroRect = hero.getBoundingClientRect()
      if (
        event.clientX < heroRect.left || event.clientX > heroRect.right ||
        event.clientY < heroRect.top || event.clientY > heroRect.bottom
      ) {
        resetGesture()
        return
      }

      const now = performance.now()
      const point = { x: event.clientX, y: event.clientY, at: now }
      const previous = lastPointer
      lastPointer = point
      if (!previous) return

      const elapsed = now - previous.at
      // Ignore jumps after the cursor has stopped or entered the window.
      if (elapsed < 5 || elapsed > 150) return

      const dx = point.x - previous.x
      const dy = point.y - previous.y
      const distance = Math.hypot(dx, dy)
      if (distance < 1) return
      const speed = (distance / elapsed) * 1000

      // The flame sits in the middle of the hero's right-hand WebGL stage.
      // Elliptical falloff allows gestures near the entire visible flame.
      const area = flameArea.getBoundingClientRect()
      const centerX = area.left + area.width * 0.5
      const centerY = area.top + area.height * 0.45
      const rx = Math.max(110, Math.min(area.width * 0.45, area.height * 0.34))
      const ry = Math.max(140, area.height * 0.48)
      const normalizedDistance = Math.hypot((point.x - centerX) / rx, (point.y - centerY) / ry)
      const t = Math.max(0, Math.min(1, (1.35 - normalizedDistance) / 1.1))
      const influence = t * t * (3 - 2 * t)
      if (influence < 0.02) return

      // Screen +y points down, while the shader's +y points up.
      const direction = { x: dx / distance, y: dy / distance }
      const gust = Math.min(speed / 1200, 1) * influence
      flame.current.windX = direction.x * gust
      flame.current.windY = -direction.y * gust
      flame.current.turbulence = Math.min(speed / 1100, 1) * influence
      flame.current.gustAtMs = now

      if (speed < STRONG_SWIPE_PX_PER_SEC || influence < 0.35) return
      travelSinceTurn += distance

      if (!strokeDirection || now - lastStrongAt > 850) {
        strokeDirection = direction
        reversalCount = 0
        travelSinceTurn = 0
      } else {
        const dot = strokeDirection.x * direction.x + strokeDirection.y * direction.y
        const reversed = dot < -0.65
        const enoughTravel = travelSinceTurn >= MIN_TRAVEL_BETWEEN_TURNS_PX
        const separated = now - lastReversalAt > 110

        if (reversed && enoughTravel && separated) {
          reversalCount = now - lastReversalAt <= REVERSAL_WINDOW_MS ? reversalCount + 1 : 1
          lastReversalAt = now
          strokeDirection = direction
          travelSinceTurn = 0

          if (reversalCount >= REQUIRED_REVERSALS) {
            flame.current.ignition = 0
            flame.current.turbulence = 1
            resetGesture()
          }
        }
      }
      lastStrongAt = now
    }

    const onScroll = () => {
      const rect = hero.getBoundingClientRect()
      const viewportHeight = window.innerHeight

      // Require a substantial departure, not a tiny scroll or wheel jitter.
      if (rect.bottom < viewportHeight * 0.28) scrolledAway = true

      if (scrolledAway && rect.bottom > viewportHeight * 0.82) {
        flame.current.ignition = 1
        flame.current.windX = 0
        flame.current.windY = 0
        flame.current.turbulence = 0
        flame.current.gustAtMs = undefined
        scrolledAway = false
        resetGesture()
      }
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('blur', resetGesture)
    onScroll()

    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('blur', resetGesture)
    }
  }, [reduced])

  return (
    <section ref={root} aria-labelledby="hero-title" className="relative flex min-h-[100svh] items-center overflow-hidden">
      <div className="hero-flame pointer-events-none absolute inset-y-0 right-0 w-full md:w-[60%]">
        <FlameStage
          state={flame}
          size={1.4}
          label="Illustrative flame burning under Earth gravity, responsive to mouse-driven airflow"
          className="h-full w-full"
        />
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
