'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { FlameState } from '@/components/three/FlameBillboard'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { gsap, useGSAP } from '@/lib/animation/gsap'
import FlameStage from './FlameStage'

/**
 * Each counted stroke must be deliberate, not a tiny mouse-direction jitter.
 * Extinguishing requires at least five substantial, fast alternating passes:
 * four completed strokes, plus movement in the final reverse direction.
 */
const STRONG_SWIPE_PX_PER_SEC = 600
const MIN_STROKE_TRAVEL_PX = 100
const REQUIRED_COMPLETED_STROKES = 4
const MIN_TOTAL_TRAVEL_PX = 480
const MAX_GAP_BETWEEN_FAST_MOVES_MS = 450
const MAX_COMBO_DURATION_MS = 4600
const MIN_GESTURE_INFLUENCE = 0.24

export default function StoryHero() {
  const root = useRef<HTMLElement>(null)
  const flame = useRef<FlameState>({
    b: 1,
    windX: 0,
    windY: 0,
    turbulence: 0,
    strain: 0,
    ignition: 1,
  })
  const reduced = usePrefersReducedMotion()
  // Drives the small hint under the flame: how to blow it out, then how to relight it.
  const [flameOut, setFlameOut] = useState(false)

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
    { scope: root, dependencies: [reduced], revertOnUpdate: true },
  )

  useEffect(() => {
    // The reduced-motion / non-WebGL fallback is intentionally static.
    if (reduced) return

    const hero = root.current
    if (!hero) return
    const flameArea = hero.querySelector<HTMLElement>('.hero-flame')
    if (!flameArea) return

    type PointerSample = { x: number; y: number; at: number }
    type Axis = 'x' | 'y'

    let lastPointer: PointerSample | null = null
    let axis: Axis | null = null
    let directionSign = 0
    let strokeTravel = 0
    let completedStrokes = 0
    let totalCompletedTravel = 0
    let lastFastMoveAt = 0
    let comboStartedAt = 0
    let scrolledAway = false

    const resetSwipeCombo = () => {
      axis = null
      directionSign = 0
      strokeTravel = 0
      completedStrokes = 0
      totalCompletedTravel = 0
      lastFastMoveAt = 0
      comboStartedAt = 0
    }

    const resetGesture = () => {
      lastPointer = null
      resetSwipeCombo()
    }

    const influenceAt = (x: number, y: number) => {
      const bounds = flameArea.getBoundingClientRect()
      const centerX = bounds.left + bounds.width * 0.5
      const centerY = bounds.top + bounds.height * 0.45
      const rx = Math.max(120, Math.min(bounds.width * 0.47, bounds.height * 0.36))
      const ry = Math.max(150, bounds.height * 0.50)
      const radius = Math.hypot((x - centerX) / rx, (y - centerY) / ry)
      const t = Math.max(0, Math.min(1, (1.45 - radius) / 1.2))
      return t * t * (3 - 2 * t)
    }

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return
      // Keep reading cursor airflow after extinction, so the smoke also responds.

      const bounds = hero.getBoundingClientRect()
      if (
        event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom
      ) {
        resetGesture()
        return
      }

      const now = performance.now()
      const point: PointerSample = { x: event.clientX, y: event.clientY, at: now }
      const previous = lastPointer
      if (!previous) {
        lastPointer = point
        return
      }

      const elapsed = now - previous.at
      // Coalesce very high-frequency mouse events into a single usable sample.
      if (elapsed < 5) return
      lastPointer = point
      // No gusts from window-enter jumps or old cursor positions.
      if (elapsed > 170) {
        resetSwipeCombo()
        return
      }

      const dx = point.x - previous.x
      const dy = point.y - previous.y
      const travel = Math.hypot(dx, dy)
      if (travel < 1) return
      const speed = (travel / elapsed) * 1000

      // Midpoint sampling makes rapid crossings count, even if the browser
      // only delivers a few pointermove events during the pass.
      const influence = Math.max(
        influenceAt(point.x, point.y),
        influenceAt(previous.x, previous.y),
        influenceAt((point.x + previous.x) * 0.5, (point.y + previous.y) * 0.5),
      )
      if (influence < 0.025) {
        if (now - lastFastMoveAt > MAX_GAP_BETWEEN_FAST_MOVES_MS) resetSwipeCombo()
        return
      }

      const directionX = dx / travel
      const directionY = dy / travel
      const gust = Math.min(1, speed / 1300) * influence

      // Cursor +Y points down, shader +Y points up.
      flame.current.windX = directionX * gust
      flame.current.windY = -directionY * gust
      flame.current.turbulence = gust
      flame.current.gustAtMs = now

      // The flame stays out until the scroll-return reset. Mouse air currents
      // can still bend the residual smoke, but cannot trigger new combustion.
      if (flame.current.ignition === 0) return

      // Slow swipes still bend the flame, but cannot blow it out.
      if (speed < STRONG_SWIPE_PX_PER_SEC || influence < MIN_GESTURE_INFLUENCE) {
        if (now - lastFastMoveAt > MAX_GAP_BETWEEN_FAST_MOVES_MS) resetSwipeCombo()
        return
      }

      const dominantAxis: Axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'
      const component = dominantAxis === 'x' ? dx : dy
      const componentSpeed = (Math.abs(component) / elapsed) * 1000
      if (componentSpeed < STRONG_SWIPE_PX_PER_SEC) return
      const sign = Math.sign(component)

      // A pause or axis change starts a new swipe sequence. This prevents
      // tiny zigzags from being registered as several legitimate strokes.
      if (
        axis !== dominantAxis ||
        now - lastFastMoveAt > MAX_GAP_BETWEEN_FAST_MOVES_MS ||
        (comboStartedAt > 0 && now - comboStartedAt > MAX_COMBO_DURATION_MS)
      ) {
        resetSwipeCombo()
        axis = dominantAxis
        directionSign = sign
        comboStartedAt = now
      }

      lastFastMoveAt = now
      if (sign === directionSign) {
        strokeTravel += Math.abs(component)
      } else {
        // Count the PREVIOUS full stroke only after it had enough travel.
        if (strokeTravel >= MIN_STROKE_TRAVEL_PX) {
          completedStrokes += 1
          totalCompletedTravel += strokeTravel
        } else {
          // Reverse before completing a full stroke: do not award progress.
          completedStrokes = 0
          totalCompletedTravel = 0
          comboStartedAt = now
        }
        strokeTravel = Math.abs(component)
        directionSign = sign
      }

      // Progressively increase visible stress rather than instantly removing
      // the flame after the first left-right swipe.
      const currentStrokeProgress = Math.min(1, strokeTravel / MIN_STROKE_TRAVEL_PX)
      flame.current.strain = Math.min(
        1,
        (completedStrokes + currentStrokeProgress) / (REQUIRED_COMPLETED_STROKES + 1),
      )

      const fullyAlternated = completedStrokes >= REQUIRED_COMPLETED_STROKES
      const substantialTravel = totalCompletedTravel >= MIN_TOTAL_TRAVEL_PX
      const finalPassIsSubstantial = strokeTravel >= MIN_STROKE_TRAVEL_PX * 0.75
      if (fullyAlternated && substantialTravel && finalPassIsSubstantial) {
        flame.current.ignition = 0
        flame.current.extinguishedAtMs = now
        flame.current.extinctionWindX = flame.current.windX
        flame.current.extinctionWindY = flame.current.windY
        flame.current.strain = 1
        flame.current.turbulence = 1
        setFlameOut(true)
        resetGesture()
      }
    }

    const onScroll = () => {
      const bounds = hero.getBoundingClientRect()
      const viewportHeight = window.innerHeight

      // Only a real visit away from the hero can reignite the flame.
      if (bounds.bottom < viewportHeight * 0.28) scrolledAway = true
      if (scrolledAway && bounds.bottom > viewportHeight * 0.82) {
        flame.current.ignition = 1
        flame.current.windX = 0
        flame.current.windY = 0
        flame.current.turbulence = 0
        flame.current.strain = 0
        flame.current.gustAtMs = undefined
        flame.current.extinguishedAtMs = undefined
        flame.current.extinctionWindX = undefined
        flame.current.extinctionWindY = undefined
        scrolledAway = false
        setFlameOut(false)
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
          label="Illustrative Earth-gravity flame responding to mouse airflow; when extinguished, residual smoke rises and disperses"
          className="h-full w-full"
        />
      </div>
      {!reduced && (
        // Only mouse and pen can blow the flame out, so the hint is hidden on touch screens.
        <div className="hero-fade pointer-events-none absolute right-0 top-[64%] z-10 hidden w-[60%] justify-center md:flex [@media(hover:none)]:hidden">
          <p
            aria-live="polite"
            className="flex items-center gap-2 rounded-full border border-line/60 bg-base/50 px-3.5 py-1.5 text-xs text-muted backdrop-blur-sm"
          >
            <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5 text-accent" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              {flameOut ? (
                <path d="M8 2.5v6M5 5.5l3 3 3-3M3 13h10" />
              ) : (
                <path d="M2 5.5h7.5a2 2 0 1 0-2-2M2 8.5h10.5a2 2 0 1 1-2 2M2 11.5h5" />
              )}
            </svg>
            {flameOut ? 'Flame out · scroll down and back to relight' : 'Swipe fast across the flame to blow it out'}
          </p>
        </div>
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'linear-gradient(90deg, rgb(var(--color-base) / 0.35) 20%, rgb(var(--color-base) / 0.2) 55%, transparent 85%)' }}
      />

      <div className="hero-copy section-shell relative pt-14">
        <div className="hero-fade flex flex-wrap items-center gap-x-6 gap-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- static logo; no optimization needed */}
          <img
            src="/images/prometheus-emblem.webp"
            alt="Prometheus"
            width={405}
            height={300}
            className="h-24 w-auto shrink-0 sm:h-28"
          />
          <a href="https://www.spaceappschallenge.org/" target="_blank" rel="noopener noreferrer" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- static logo; no optimization needed */}
            <img
              src="/images/space-apps-logo.png"
              alt="NASA International Space Apps Challenge"
              width={440}
              height={172}
              className="h-12 w-auto sm:h-14"
            />
          </a>
        </div>
        <h1 id="hero-title" className="display-xl mt-8 sm:mt-10">
          <span className="hero-line block overflow-hidden pb-[0.06em]">
            <span className="block">Fire doesn’t</span>
          </span>
          <span className="hero-line block overflow-hidden pb-[0.06em]">
            <span className="block text-accent">rise in space.</span>
          </span>
        </h1>
        <p className="hero-fade lede mt-6 md:max-w-sm lg:max-w-md xl:max-w-[38rem]">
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
