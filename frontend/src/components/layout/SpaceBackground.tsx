'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'

/**
 * Site-wide animated sky drawn on one fixed 2D canvas behind every page:
 * a parallax star field, a slowly turning spiral galaxy (after Andromeda), the
 * Aquila and Sagitta constellations (the eagle and arrow of the Prometheus myth)
 * that light up near the pointer, faint orbit
 * rings, and shooting stars (random, or wherever the reader clicks empty space).
 * Draws a single still frame when the reader prefers reduced motion.
 * Pages other than the story (the dashboard) get only the star field.
 */

type Star = { x: number; y: number; z: number; r: number; a: number; tw: number; ph: number; c: string }
type RGB = [number, number, number]
type Meteor = { x: number; y: number; vx: number; vy: number; age: number; life: number }

// Aquila (the eagle Zeus sent to torment Prometheus) and Sagitta (the arrow
// Hercules shot to free him). Real positions: right ascension (h), declination
// (deg), brightness 0..1, colour, and the label shown on hover ('' = none).
type Sky = { ra: number; dec: number; mag: number; color: string; label: string }
const CONSTELLATION: Sky[] = [
  { ra: 19.846, dec: 8.87, mag: 1, color: '235,240,255', label: 'Altair' }, // 0 α Aql
  { ra: 19.771, dec: 10.61, mag: 0.7, color: '255,190,140', label: 'Tarazed' }, // 1 γ Aql
  { ra: 19.922, dec: 6.41, mag: 0.5, color: '255,236,205', label: 'Alshain' }, // 2 β Aql
  { ra: 19.425, dec: 3.11, mag: 0.5, color: '225,232,255', label: '' }, // 3 δ Aql
  { ra: 19.09, dec: 13.86, mag: 0.6, color: '225,232,255', label: 'Okab' }, // 4 ζ Aql
  { ra: 18.994, dec: 15.07, mag: 0.4, color: '255,225,195', label: '' }, // 5 ε Aql
  { ra: 19.104, dec: -4.88, mag: 0.5, color: '220,230,255', label: '' }, // 6 λ Aql
  { ra: 19.874, dec: 1.0, mag: 0.5, color: '255,236,205', label: '' }, // 7 η Aql
  { ra: 20.188, dec: -0.82, mag: 0.45, color: '225,232,255', label: '' }, // 8 θ Aql
  { ra: 19.979, dec: 19.49, mag: 0.45, color: '255,200,150', label: '' }, // 9 γ Sge
  { ra: 19.79, dec: 18.53, mag: 0.35, color: '255,220,190', label: '' }, // 10 δ Sge
  { ra: 19.668, dec: 18.01, mag: 0.3, color: '255,236,205', label: '' }, // 11 α Sge
  { ra: 19.684, dec: 17.48, mag: 0.3, color: '255,236,205', label: '' }, // 12 β Sge
]
const CONSTELLATION_LINES = [
  [1, 0], [0, 2], [0, 3], [3, 4], [4, 5], [3, 6], [0, 7], [7, 8], // Aquila
  [9, 10], [10, 11], [10, 12], // Sagitta
]
const SKY_CENTRE = { ra: 19.6, dec: 7.3 }

const STAR_TINTS = ['255,255,255', '210,225,255', '255,236,214', '190,210,255']
// A small Solar System around the Sun on the bottom edge: Earth (with
// the Moon), Mars, then the asteroid belt. Kept true where it can be without hiding
// anything: orbit spacing (Mars 1.52 AU, main belt about 2.2–3.3 AU from the Sun), Mars
// about half Earth's size, Mars moving at 0.53 of Earth's angular speed, the Moon going
// round about 13 times per Earth year, everything anticlockwise seen from above.
// Body sizes, the Sun's size and the Moon's distance are exaggerated so they can be seen.
// Orbits are circles seen at a low angle, so each appears as a flattened oval (ry/rx).
const ORBIT_TILT = -0.1
const AU = 0.42
// Earth's angular speed (radians per second); everything else follows its real ratio.
const YEAR = 0.025
const VIEW = 0.17
const EARTH = { rx: AU, ry: AU * VIEW, speed: YEAR }
const MARS = { rx: AU * 1.52, ry: AU * 1.52 * VIEW, speed: YEAR / 1.88 }
const BELT = { rx: AU * 2.7, ry: AU * 2.7 * VIEW, speed: YEAR / 4.4 }
// The Sun sits on the bottom edge, half risen, clear of the chat button and scroll hint.
const sunCentre = (vw: number, vh: number) => [vw < 768 ? vw * 0.66 : vw * 0.88, vh] as const
const SUN_R = (vw: number) => (vw < 768 ? 34 : 52)

const CONTROLS = 'a,button,input,textarea,select,label,summary,[role="button"],[role="tab"]'
const INTERACTIVE = `${CONTROLS},canvas:not([data-space-bg])`

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const wrap = (v: number, m: number) => ((v % m) + m) % m
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())

function blob(g: CanvasRenderingContext2D, x: number, y: number, r: number, [cr, cg, cb]: RGB, a: number) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`)
  grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
  g.fillStyle = grad
  g.fillRect(x - r, y - r, r * 2, r * 2)
}

/**
 * A spiral galaxy painted face-on into an offscreen canvas, once: smooth disk
 * light, a bright core, blue-white arms, dark dust lanes, a few pink
 * star-forming regions and fine star dust. Each frame only tilts and turns it.
 */
function buildGalaxy(S: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const C = S / 2
  const R = S * 0.47
  const k = S / 1024

  const disk = g.createRadialGradient(C, C, 0, C, C, R)
  disk.addColorStop(0, 'rgba(255,250,240,1)')
  disk.addColorStop(0.04, 'rgba(255,238,212,0.85)')
  disk.addColorStop(0.14, 'rgba(240,218,195,0.48)')
  disk.addColorStop(0.32, 'rgba(210,210,228,0.26)')
  disk.addColorStop(0.55, 'rgba(175,190,235,0.12)')
  disk.addColorStop(0.8, 'rgba(150,170,235,0.04)')
  disk.addColorStop(1, 'rgba(140,165,235,0)')
  g.fillStyle = disk
  g.fillRect(0, 0, S, S)

  // A point on one of two tightly wound logarithmic arms.
  const arm = (offset: number, shrink = 1) => {
    // Fewer points far out, so the arms fade away instead of ending as rings.
    const a = Math.pow(Math.random(), 1.35) * Math.PI * 2.4
    const r = R * 0.15 * Math.exp(0.24 * a) * shrink
    const th = a + offset + gauss() * 0.1
    return [C + Math.cos(th) * r + gauss() * 12 * k, C + Math.sin(th) * r + gauss() * 12 * k, r / R] as const
  }

  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 1600; i++) {
    const [x, y, f] = arm((i % 2) * Math.PI)
    blob(g, x, y, (16 + Math.random() * 26) * k, f > 0.45 ? [195, 212, 255] : [255, 236, 214], 0.04 * (1.1 - f * 0.6))
  }

  // Dust lanes hug the inner edge of each arm.
  g.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 1700; i++) {
    const [x, y, f] = arm((i % 2) * Math.PI - 0.3, 0.95)
    if (f < 0.12) continue
    blob(g, x, y, (4 + Math.random() * 11) * k, [28, 20, 18], 0.1 + Math.random() * 0.16)
  }

  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 90; i++) {
    const [x, y, f] = arm((i % 2) * Math.PI + 0.08)
    if (f < 0.4) continue
    blob(g, x, y, (2 + Math.random() * 3) * k, [255, 130, 170], 0.25 + Math.random() * 0.2)
  }

  // Fine star dust, densest towards the centre.
  const img = g.getImageData(0, 0, S, S)
  const d = img.data
  const n = Math.round(16000 * k * k)
  for (let i = 0; i < n; i++) {
    const r = Math.abs(gauss()) * R * 0.36
    const th = Math.random() * Math.PI * 2
    const x = (C + Math.cos(th) * r) | 0
    const y = (C + Math.sin(th) * r) | 0
    const j = (y * S + x) * 4
    const a = 0.08 + Math.random() * 0.35
    d[j] = Math.min(255, d[j] + 255 * a)
    d[j + 1] = Math.min(255, d[j + 1] + 248 * a)
    d[j + 2] = Math.min(255, d[j + 2] + 240 * a)
    d[j + 3] = Math.min(255, d[j + 3] + 255 * a)
  }
  g.putImageData(img, 0, 0)

  blob(g, C, C, 46 * k, [255, 250, 242], 0.85)
  return c
}

export default function SpaceBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The story page gets the full sky; working pages keep only the quiet star field.
  const onlyStars = useRef(false)
  const redraw = useRef<() => void>(() => {})
  const pathname = usePathname()
  useEffect(() => {
    onlyStars.current = pathname !== '/'
    redraw.current()
  }, [pathname])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const font = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif'
    // Paint the galaxy at about the size it is shown (times the pixel ratio), so dust
    // lanes and star dust stay crisp instead of blurring away when scaled down.
    const galaxyPx = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const r = vw < 768 ? vw * 0.34 : Math.min(vw, vh) * 0.2
      const px = ((r * 2) / 0.94) * Math.min(window.devicePixelRatio || 1, 2)
      return Math.round(Math.min(1024, Math.max(384, px)))
    }
    let galaxy = buildGalaxy(galaxyPx())

    let w = 0
    let h = 0
    let stars: Star[] = []
    const meteors: Meteor[] = []
    const pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, px: -9999, py: -9999 }
    let skyGlow = 0
    let galaxyFade = 0
    let skyFade = 0
    // Only part of each orbit crosses the screen. Each planet travels along that stretch
    // (towards smaller angles), fades out at its end and fades back in at its start.
    const visibleArc = (o: { rx: number; ry: number }) => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const base = Math.max(vw, vh)
      const [cx, cy] = sunCentre(vw, vh)
      const N = 720
      const seen = (i: number) => {
        const a = (i / N) * Math.PI * 2
        const ex = Math.cos(a) * o.rx * base
        const ey = Math.sin(a) * o.ry * base
        const x = cx + ex * Math.cos(ORBIT_TILT) - ey * Math.sin(ORBIT_TILT)
        const y = cy + ex * Math.sin(ORBIT_TILT) + ey * Math.cos(ORBIT_TILT)
        // Inside the screen, away from its edges and the chat button corner.
        return x > 40 && x < vw - 40 && y > 80 && y < vh - 40 && !(x > vw - 140 && y > vh - 140)
      }
      let best = 0
      let bestEnd = Math.PI
      let run = 0
      for (let i = 0; i < N * 2; i++) {
        run = seen(i % N) ? run + 1 : 0
        if (run > best && run <= N) {
          best = run
          bestEnd = ((i % N) / N) * Math.PI * 2
        }
      }
      return { start: bestEnd, len: (best / N) * Math.PI * 2 }
    }
    let earthArc = visibleArc(EARTH)
    let marsArc = visibleArc(MARS)
    // Position along the arc (0..1) and an opacity that fades in and out at its ends.
    const travel = (arc: { start: number; len: number }, speed: number, t: number) => {
      const period = arc.len / speed
      // Start a little way in, so the planets are fully visible as soon as the page opens.
      const f = (((t + period * 0.12) % period) + period) % period / period
      const fade = Math.min(1, f / 0.08, (1 - f) / 0.08)
      return { a: arc.start - f * arc.len, fade }
    }
    const asteroids = Array.from({ length: 900 }, () => ({
      a: Math.random() * Math.PI * 2,
      d: (2.2 + Math.pow(Math.random(), 0.8) * 1.1) / 2.7, // 2.2–3.3 AU
      s: 0.5 + Math.random() * 0.9,
      o: 0.15 + Math.random() * 0.35,
    }))
    // Touch screens cannot hover: a tap on the constellation pins its labels open.
    let pinnedUntil = 0
    const skyHit = { x: -9999, y: -9999, r: 0 }
    let nextMeteor = performance.now() + rand(4000, 9000)

    const build = () => {
      earthArc = visibleArc(EARTH)
      marsArc = visibleArc(MARS)
      // Repaint the galaxy if the window size changed a lot.
      const want = galaxyPx()
      if (Math.abs(want - galaxy.width) / galaxy.width > 0.25) galaxy = buildGalaxy(want)
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const area = w * h
      const count = Math.min(900, Math.round(area / 2200))
      stars = Array.from({ length: count }, () => {
        const z = Math.random() < 0.6 ? 0.25 : Math.random() < 0.75 ? 0.55 : 1
        return {
          x: Math.random(),
          y: Math.random(),
          z,
          r: z === 1 ? rand(0.8, 1.5) : z === 0.55 ? rand(0.55, 1) : rand(0.35, 0.7),
          a: z === 1 ? rand(0.55, 0.95) : rand(0.25, 0.6),
          tw: rand(0.4, 1.8),
          ph: rand(0, Math.PI * 2),
          c: STAR_TINTS[Math.floor(Math.random() * STAR_TINTS.length)],
        }
      })
    }

    const layout = () => {
      const narrow = w < 768
      return {
        gx: narrow ? w * 0.4 : Math.max(w * 0.12, 175),
        gy: narrow ? h * 0.85 : h * 0.87,
        gR: narrow ? w * 0.34 : Math.min(w, h) * 0.2,
        // Phones: the empty strip under the header; wider screens: lower right.
        narrow,
        ox: narrow ? w * 0.8 : w * 0.85,
        oy: narrow ? h * 0.17 : h * 0.5,
        oScale: (narrow ? h * 0.15 : h * 0.4) / 26,
      }
    }

    const draw = (now: number) => {
      const t = reduced ? 0 : now / 1000
      pointer.x += (pointer.tx - pointer.x) * 0.04
      pointer.y += (pointer.ty - pointer.y) * 0.04
      const scroll = reduced ? 0 : window.scrollY
      const L = layout()

      ctx.clearRect(0, 0, w, h)

      // Star field with depth parallax, twinkle and a soft pointer glow.
      for (const s of stars) {
        const x = wrap(s.x * w - (pointer.x - 0.5) * 36 * s.z, w)
        const y = wrap(s.y * h - (pointer.y - 0.5) * 36 * s.z - scroll * 0.06 * s.z, h)
        let a = s.a * (reduced ? 0.85 : 0.65 + 0.35 * Math.sin(t * s.tw + s.ph))
        let r = s.r
        const d = Math.hypot(x - pointer.px, y - pointer.py)
        if (d < 140) {
          const k = 1 - d / 140
          a = Math.min(1, a + k * 0.6)
          r *= 1 + k * 0.8
        }
        ctx.globalAlpha = a
        ctx.fillStyle = `rgb(${s.c})`
        if (r < 0.9) ctx.fillRect(x - r, y - r, r * 2, r * 2)
        else {
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      if (onlyStars.current) return

      ctx.globalCompositeOperation = 'lighter'

      // Galaxy, tilted like Andromeda and turning slowly; the pointer tips it a little.
      // It only appears at the end of the story, fading in as the closing section arrives.
      const remaining = document.documentElement.scrollHeight - (window.scrollY + h)
      galaxyFade += ((remaining < h * 0.9 ? 1 : 0) - galaxyFade) * (reduced ? 1 : 0.05)
      if (galaxyFade > 0.01) {
        const gx = L.gx - (pointer.x - 0.5) * 14
        const gy = L.gy - (pointer.y - 0.5) * 14
        const size = (L.gR * 2) / 0.94
        ctx.save()
        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha = galaxyFade
        ctx.imageSmoothingQuality = 'high'
        ctx.translate(gx, gy)
        ctx.rotate(-0.55 + (pointer.x - 0.5) * 0.06)
        ctx.scale(1, 0.34 + (pointer.y - 0.5) * 0.06)
        ctx.rotate(t * 0.012)
        ctx.drawImage(galaxy, -size / 2, -size / 2, size, size)
        // A second, additive pass lifts its glow; at this size it would otherwise read too dim.
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = 0.45 * galaxyFade
        ctx.drawImage(galaxy, -size / 2, -size / 2, size, size)
        ctx.restore()
      }
      ctx.globalCompositeOperation = 'lighter'

      // Solar System around the Sun on the bottom edge.
      const [scx, scy] = sunCentre(w, h)
      const cx = scx - (pointer.x - 0.5) * 8
      const cy = scy - (pointer.y - 0.5) * 8
      const base = Math.max(w, h)
      const cosO = Math.cos(ORBIT_TILT)
      const sinO = Math.sin(ORBIT_TILT)
      const onOrbit = (rx: number, ry: number, a: number) => {
        const ex = Math.cos(a) * rx
        const ey = Math.sin(a) * ry
        return [cx + ex * cosO - ey * sinO, cy + ex * sinO + ey * cosO] as const
      }
      const visible = (x: number, y: number) => x > -30 && x < w + 30 && y > -30 && y < h + 30

      // The Sun: a wide warm glow, then a bright disk half above the bottom edge.
      const sr = SUN_R(w)
      const glowR = sr * 7
      const sun = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
      sun.addColorStop(0, 'rgba(255,214,150,0.45)')
      sun.addColorStop(0.18, 'rgba(255,170,90,0.18)')
      sun.addColorStop(0.5, 'rgba(255,130,60,0.05)')
      sun.addColorStop(1, 'rgba(255,122,61,0)')
      ctx.fillStyle = sun
      ctx.fillRect(cx - glowR, cy - glowR, glowR * 2, glowR * 2)
      ctx.save()
      ctx.globalCompositeOperation = 'source-over'
      const disk = ctx.createRadialGradient(cx, cy, 0, cx, cy, sr)
      disk.addColorStop(0, 'rgb(255,250,225)')
      disk.addColorStop(0.55, 'rgb(255,215,130)')
      disk.addColorStop(0.9, 'rgb(255,160,70)')
      disk.addColorStop(1, 'rgba(255,140,60,0.6)')
      ctx.fillStyle = disk
      ctx.shadowColor = 'rgba(255,170,80,0.8)'
      ctx.shadowBlur = sr * 0.8
      ctx.beginPath()
      ctx.arc(cx, cy, sr, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      ctx.lineWidth = 1.5
      ctx.strokeStyle = 'rgba(255,122,61,0.18)'
      for (const o of [EARTH, MARS]) {
        ctx.beginPath()
        ctx.ellipse(cx, cy, o.rx * base, o.ry * base, ORBIT_TILT, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Asteroid belt: a faint ring of specks drifting slowly.
      for (const r of asteroids) {
        const [x, y] = onOrbit(BELT.rx * base * r.d, BELT.ry * base * r.d, r.a - t * BELT.speed)
        if (!visible(x, y)) continue
        ctx.globalAlpha = r.o
        ctx.fillStyle = 'rgb(190,182,170)'
        ctx.fillRect(x, y, r.s, r.s)
      }
      ctx.globalAlpha = 1

      const planet = (x: number, y: number, r: number, lit: string, dark: string, glow: string) => {
        const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 4)
        halo.addColorStop(0, glow)
        halo.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = halo
        ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8)
        ctx.save()
        ctx.globalCompositeOperation = 'source-over'
        // Lit from the Sun's side (lower right).
        const dx = cx - x
        const dy = cy - y
        const len = Math.hypot(dx, dy) || 1
        const body = ctx.createRadialGradient(x + (dx / len) * r * 0.5, y + (dy / len) * r * 0.5, 0, x, y, r)
        body.addColorStop(0, lit)
        body.addColorStop(1, dark)
        ctx.fillStyle = body
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      // Earth and the Moon.
      const big = w < 768 ? 0.8 : 1
      const earth = travel(earthArc, EARTH.speed, t)
      const [ex, ey] = onOrbit(EARTH.rx * base, EARTH.ry * base, earth.a)
      if (visible(ex, ey)) {
        ctx.globalAlpha = earth.fade
        planet(ex, ey, 10 * big, 'rgb(150,200,255)', 'rgb(25,60,130)', 'rgba(90,150,255,0.35)')
        const ma = -t * EARTH.speed * 13.4
        const mx = ex + Math.cos(ma) * 28 * big
        const my = ey + Math.sin(ma) * 28 * big * 0.55
        planet(mx, my, 3.3 * big, 'rgb(225,225,225)', 'rgb(110,110,115)', 'rgba(220,220,220,0.18)')
        ctx.globalAlpha = 1
      }

      // Mars.
      const mars = travel(marsArc, MARS.speed, t)
      const [rx, ry] = onOrbit(MARS.rx * base, MARS.ry * base, mars.a)
      if (visible(rx, ry)) {
        ctx.globalAlpha = mars.fade
        planet(rx, ry, 5.3 * big, 'rgb(240,140,90)', 'rgb(120,40,20)', 'rgba(230,110,60,0.3)')
        ctx.globalAlpha = 1
      }

      // Aquila and Sagitta: brighter, with names and their story, near the pointer.
      // Hidden on the hero; appears with "Why it matters" (the incidents and their dates).
      const incidents = document.getElementById('incidents')
      const reached = incidents ? incidents.getBoundingClientRect().top < h * 0.5 : true
      skyFade += ((reached ? 1 : 0) - skyFade) * (reduced ? 1 : 0.05)
      skyHit.r = 0
      if (skyFade > 0.01) {
        ctx.save()
        ctx.globalAlpha = skyFade
        const ox = L.ox - (pointer.x - 0.5) * 20
        const oy = L.oy - (pointer.y - 0.5) * 20
        const pts = CONSTELLATION.map(({ ra, dec }) => {
          const xDeg = -(ra - SKY_CENTRE.ra) * 15 * Math.cos((dec * Math.PI) / 180)
          return [ox + xDeg * L.oScale, oy - (dec - SKY_CENTRE.dec) * L.oScale] as const
        })
        skyHit.x = ox
        skyHit.y = oy
        skyHit.r = 18 * L.oScale
        const hovered = Math.hypot(pointer.px - ox, pointer.py - oy) < 15 * L.oScale
        const near = skyFade > 0.5 && (hovered || now < pinnedUntil) ? 1 : 0
        skyGlow += (near - skyGlow) * (reduced ? 1 : 0.06)
        ctx.strokeStyle = `rgba(170,195,255,${0.08 + skyGlow * 0.35})`
        ctx.lineWidth = 1
        ctx.beginPath()
        for (const [a, b] of CONSTELLATION_LINES) {
          ctx.moveTo(pts[a][0], pts[a][1])
          ctx.lineTo(pts[b][0], pts[b][1])
        }
        ctx.stroke()
        CONSTELLATION.forEach(({ mag, color, label }, i) => {
          const [x, y] = pts[i]
          const pulse = reduced ? 1 : 0.85 + 0.15 * Math.sin(t * 1.3 + i)
          const R = (1.6 + mag * 3.8) * (1 + skyGlow * 0.3)
          const g = ctx.createRadialGradient(x, y, 0, x, y, R * 3)
          g.addColorStop(0, `rgba(${color},${(0.55 + mag * 0.4) * pulse})`)
          g.addColorStop(0.25, `rgba(${color},${0.25 * pulse})`)
          g.addColorStop(1, `rgba(${color},0)`)
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(x, y, R * 3, 0, Math.PI * 2)
          ctx.fill()
          if (label && skyGlow > 0.02) {
            ctx.globalCompositeOperation = 'source-over'
            ctx.fillStyle = `rgba(200,210,235,${skyGlow * 0.7})`
            ctx.font = `11px ${font}`
            // Tarazed sits just above Altair, and labels near the screen edge would be
            // cut off: put those names on the left of their star.
            const flip = i === 1 || x + R + 10 + ctx.measureText(label).width > w - 6
            ctx.textAlign = flip ? 'right' : 'start'
            ctx.fillText(label, flip ? x - R - 10 : x + R + 10, y + 4)
            ctx.textAlign = 'start'
            ctx.globalCompositeOperation = 'lighter'
          }
        })
        if (skyGlow > 0.02) {
          ctx.globalCompositeOperation = 'source-over'
          ctx.textAlign = 'center'
          // Sagitta's name beside the arrow.
          ctx.font = `11px ${font}`
          ctx.fillStyle = `rgba(200,210,235,${skyGlow * 0.7})`
          ctx.fillText('Sagitta', pts[10][0], pts[10][1] - 14)
          // Caption: under the eagle, or on phones to its left; kept inside the screen.
          const lines = ['AQUILA · THE EAGLE', 'Zeus sent it to Prometheus.', 'Sagitta is the arrow that freed him.']
          ctx.font = `11px ${font}`
          const half = Math.max(...lines.map((l) => ctx.measureText(l).width)) / 2 + 12
          const left = Math.min(...pts.map((p) => p[0]))
          const cx2 = L.narrow ? Math.max(half, left - 14 - half) : Math.min(Math.max(ox, half), w - half)
          const top = L.narrow ? oy - 14 : pts[6][1] + 30
          ctx.font = `600 12px ${font}`
          ctx.fillStyle = `rgba(255,170,120,${skyGlow * 0.9})`
          ctx.fillText(lines[0], cx2, top)
          ctx.font = `11px ${font}`
          ctx.fillStyle = `rgba(200,210,235,${skyGlow * 0.7})`
          ctx.fillText(lines[1], cx2, top + 17)
          ctx.fillText(lines[2], cx2, top + 32)
          ctx.textAlign = 'start'
          ctx.globalCompositeOperation = 'lighter'
        }
        ctx.restore()
      }

      // Shooting stars.
      if (!reduced && now > nextMeteor) {
        spawnMeteor(rand(w * 0.2, w), rand(-h * 0.1, h * 0.4))
        nextMeteor = now + rand(7000, 15000)
      }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i]
        m.age += 16
        m.x += m.vx
        m.y += m.vy
        const k = 1 - m.age / m.life
        if (k <= 0) {
          meteors.splice(i, 1)
          continue
        }
        const tail = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 14, m.y - m.vy * 14)
        tail.addColorStop(0, `rgba(255,235,210,${0.9 * k})`)
        tail.addColorStop(1, 'rgba(255,160,100,0)')
        ctx.strokeStyle = tail
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(m.x, m.y)
        ctx.lineTo(m.x - m.vx * 14, m.y - m.vy * 14)
        ctx.stroke()
      }

      ctx.globalCompositeOperation = 'source-over'
    }

    const spawnMeteor = (x: number, y: number) => {
      const angle = rand(2.4, 2.75) // heading down and to the left
      const speed = rand(9, 14)
      meteors.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life: rand(700, 1100) })
    }

    build()

    if (reduced) {
      draw(0)
      redraw.current = () => draw(0)
      const onResize = () => {
        build()
        draw(0)
      }
      // Still sky, but the end-of-page galaxy still has to show up when scrolled to.
      const onScroll = () => draw(0)
      window.addEventListener('resize', onResize)
      window.addEventListener('scroll', onScroll, { passive: true })
      return () => {
        window.removeEventListener('resize', onResize)
        window.removeEventListener('scroll', onScroll)
      }
    }

    let raf = 0
    const loop = (now: number) => {
      draw(now)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)

    const onMove = (e: PointerEvent) => {
      pointer.tx = e.clientX / w
      pointer.ty = e.clientY / h
      pointer.px = e.clientX
      pointer.py = e.clientY
    }
    const onLeave = () => {
      pointer.px = pointer.py = -9999
    }
    const onDown = (e: PointerEvent) => {
      if (onlyStars.current) return
      const target = e.target as Element | null
      if (e.pointerType !== 'mouse' && !target?.closest?.(CONTROLS)) {
        // Tap on the constellation (even over the hero's flame canvas): show its
        // names and story for a few seconds. Any other tap closes them.
        if (Math.hypot(e.clientX - skyHit.x, e.clientY - skyHit.y) < skyHit.r) {
          pinnedUntil = performance.now() + 6000
          return
        }
        pinnedUntil = 0
      }
      if (target?.closest?.(INTERACTIVE)) return
      if (window.getSelection()?.toString()) return
      spawnMeteor(e.clientX + 120, e.clientY - 80)
    }
    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden) raf = requestAnimationFrame(loop)
    }

    window.addEventListener('resize', build)
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('pointerdown', onDown, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', build)
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('pointerdown', onDown)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      data-space-bg
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 h-full w-full"
    />
  )
}
