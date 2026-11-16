export const clamp = (v: number, min = 0, max = 1) => Math.min(Math.max(v, min), max)

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Maps progress inside [start, end] to 0..1. */
export const segment = (p: number, start: number, end: number) => clamp((p - start) / (end - start))

export const smoothstep = (t: number) => {
  const x = clamp(t)
  return x * x * (3 - 2 * x)
}
