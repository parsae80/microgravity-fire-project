'use client'

import { useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { ScrollTrigger } from '@/lib/animation/gsap'

const MANIFEST_URL = '/sequences/droplet/manifest.json'

interface FootageManifest {
  video: { webm?: string; mp4: string }
  width: number
  height: number
  poster?: string
  caption: string
  credit: string
  source_url: string
  license: string
}

const fmtTime = (s: number) => {
  const t = Math.max(0, Math.ceil(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

/** Real NASA footage that loops while in view. Renders nothing until the manifest exists. */
export default function SequenceScene() {
  const [manifest, setManifest] = useState<FootageManifest | null>(null)

  useEffect(() => {
    fetch(MANIFEST_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((m: FootageManifest | null) => {
        if (m?.video?.mp4) setManifest(m)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (manifest) ScrollTrigger.refresh()
  }, [manifest])

  if (!manifest) return null
  return <SequenceInner manifest={manifest} />
}

function SequenceInner({ manifest }: { manifest: FootageManifest }) {
  const root = useRef<HTMLElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const reduced = usePrefersReducedMotion()
  // Paused by the reader (or by default when they prefer reduced motion).
  const [userPaused, setUserPaused] = useState(false)
  const [inView, setInView] = useState(false)
  const [scrubbing, setScrubbing] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    setUserPaused(reduced)
  }, [reduced])

  useEffect(() => {
    const el = root.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Play only while on screen, not paused by the reader, and not being dragged.
  const playing = inView && !userPaused && !scrubbing
  useEffect(() => {
    const v = video.current
    if (!v) return
    if (playing) v.play().catch(() => {})
    else v.pause()
  }, [playing])

  // Smooth timeline while playing (timeupdate only fires a few times a second).
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      if (video.current) setTime(video.current.currentTime)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  const seek = (t: number) => {
    const v = video.current
    if (!v) return
    v.currentTime = t
    setTime(t)
  }

  const pct = duration ? (time / duration) * 100 : 0
  const isPlaying = !userPaused

  return (
    <section ref={root} aria-labelledby="sequence-title" className="py-24 sm:py-32">
      <div className="section-shell grid items-center gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-12">
        {/* Shown close to its native size, so the original footage stays sharp. */}
        <figure className="overflow-hidden rounded-2xl border border-line bg-black shadow-[0_30px_80px_-30px_rgb(0_0_0/0.9)]">
          <div className="relative aspect-video">
            <video
              ref={video}
              muted
              loop
              playsInline
              preload="metadata"
              poster={manifest.poster}
              aria-label="NASA FLEX footage of a fuel droplet burning aboard the International Space Station"
              className="h-full w-full object-contain"
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              onTimeUpdate={(e) => !playing && setTime(e.currentTarget.currentTime)}
            >
              {manifest.video.webm && <source src={manifest.video.webm} type="video/webm" />}
              <source src={manifest.video.mp4} type="video/mp4" />
            </video>
            <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white/80 backdrop-blur-sm">
              FLEX · International Space Station
            </span>
          </div>

          {/* Controls: play/pause, a draggable timeline and the time left. */}
          <figcaption className="flex items-center gap-3 border-t border-line/70 bg-surface/80 px-3 py-2.5">
            <button
              type="button"
              onClick={() => setUserPaused((p) => !p)}
              aria-label={isPlaying ? 'Pause the droplet footage' : 'Play the droplet footage'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 text-white transition-colors hover:border-accent hover:text-accent"
            >
              <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor">
                {isPlaying ? <path d="M4.5 3.5h2.5v9H4.5zM9 3.5h2.5v9H9z" /> : <path d="M5 3.5v9l7.5-4.5z" />}
              </svg>
            </button>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.01}
              value={Math.min(time, duration || 0)}
              aria-label="Position in the droplet footage"
              aria-valuetext={`${fmtTime(time)} of ${fmtTime(duration)}`}
              onPointerDown={() => setScrubbing(true)}
              onPointerUp={() => setScrubbing(false)}
              onPointerCancel={() => setScrubbing(false)}
              onKeyUp={() => setScrubbing(false)}
              onChange={(e) => seek(Number(e.target.value))}
              className="footage-range h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full"
              style={{ background: `linear-gradient(to right, rgb(var(--color-accent)) ${pct}%, rgb(255 255 255 / 0.15) ${pct}%)` }}
            />
            <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted" aria-hidden>
              -{fmtTime(duration - time)}
            </span>
          </figcaption>
        </figure>

        <div>
          <p className="eyebrow">Real NASA footage</p>
          <h2 id="sequence-title" className="display-md mt-3">
            A droplet burning in orbit.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted sm:text-[1rem]">{manifest.caption}</p>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            Credit: {manifest.credit} · {manifest.license} ·{' '}
            <a href={manifest.source_url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
              source
            </a>
          </p>
        </div>
      </div>
    </section>
  )
}
