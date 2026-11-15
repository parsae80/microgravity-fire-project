'use client'

import { useEffect, useRef, type MutableRefObject } from 'react'

export interface SequenceManifest {
  frameCount: number
  pattern: string // e.g. "/sequences/droplet/frame_%04d.webp" (frames numbered from 1)
  width: number
  height: number
  poster?: string
  caption: string
  credit: string
  source_url: string
  license: string
}

const MAX_CONCURRENT = 4
const MAX_DECODED = 60

export function frameUrl(pattern: string, index: number): string {
  return pattern.replace(/%0(\d+)d/, (_, digits: string) => String(index + 1).padStart(Number(digits), '0'))
}

/**
 * Scroll-scrubbed frame sequence on a 2D canvas.
 * Loads frames nearest the current position first, keeps a bounded number decoded,
 * and always draws the nearest available frame instead of a blank.
 */
export default function ImageSequenceCanvas({
  manifest,
  progress,
  fit = 'contain',
  className = '',
}: {
  manifest: SequenceManifest
  progress: MutableRefObject<number>
  fit?: 'contain' | 'cover'
  className?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const n = manifest.frameCount
    const frames: (HTMLImageElement | null)[] = new Array(n).fill(null)
    const pending = new Set<number>(Array.from({ length: n }, (_, i) => i))
    let active = 0
    let disposed = false
    let visible = true
    let raf = 0
    let lastDrawn = -1
    let dirty = true
    let poster: HTMLImageElement | null = null

    const target = () => Math.round(Math.min(Math.max(progress.current, 0), 1) * (n - 1))

    if (manifest.poster) {
      poster = new Image()
      poster.onload = () => {
        dirty = true
      }
      poster.src = manifest.poster
    }

    const evict = (t: number) => {
      const loaded: number[] = []
      frames.forEach((f, i) => f && loaded.push(i))
      if (loaded.length <= MAX_DECODED) return
      loaded.sort((a, b) => Math.abs(b - t) - Math.abs(a - t))
      for (const i of loaded.slice(0, loaded.length - MAX_DECODED)) {
        frames[i] = null
        pending.add(i)
      }
    }

    const pump = () => {
      const t = target()
      while (active < MAX_CONCURRENT) {
        let best = -1
        let bestD = Infinity
        pending.forEach((i) => {
          const d = Math.abs(i - t)
          if (d < bestD) {
            bestD = d
            best = i
          }
        })
        if (best < 0 || bestD > MAX_DECODED / 2) return
        pending.delete(best)
        active++
        const idx = best
        const img = new Image()
        img.decoding = 'async'
        img.src = frameUrl(manifest.pattern, idx)
        img
          .decode()
          .then(() => {
            if (disposed) return
            frames[idx] = img
            dirty = true
            evict(target())
          })
          .catch(() => {
            /* missing frame: stays empty; the nearest loaded frame is drawn instead */
          })
          .finally(() => {
            active--
          })
      }
    }

    const nearestLoaded = (t: number): HTMLImageElement | null => {
      for (let d = 0; d < n; d++) {
        const before = frames[t - d]
        if (before) return before
        const after = frames[t + d]
        if (after) return after
      }
      return poster && poster.complete ? poster : null
    }

    const draw = (img: HTMLImageElement) => {
      const cw = canvas.width
      const ch = canvas.height
      const iw = img.naturalWidth || manifest.width
      const ih = img.naturalHeight || manifest.height
      const scale = fit === 'cover' ? Math.max(cw / iw, ch / ih) : Math.min(cw / iw, ch / ih)
      const dw = iw * scale
      const dh = ih * scale
      ctx.clearRect(0, 0, cw, ch)
      ctx.drawImage(img, (cw - dw) / 2, (ch - dh) / 2, dw, dh)
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
      dirty = true
    }

    const tick = () => {
      if (disposed) return
      if (visible) {
        const t = target()
        if (t !== lastDrawn || dirty) {
          const img = nearestLoaded(t)
          if (img) {
            draw(img)
            lastDrawn = t
            dirty = false
          }
        }
        pump()
      }
      raf = requestAnimationFrame(tick)
    }

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
    }, { rootMargin: '300px' })
    io.observe(canvas)
    resize()
    raf = requestAnimationFrame(tick)

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      frames.fill(null)
    }
  }, [manifest, progress, fit])

  return <canvas ref={canvasRef} className={`block h-full w-full ${className}`} />
}
