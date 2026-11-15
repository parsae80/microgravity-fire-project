export const PSI_TO_KPA = 6.894757

export const kpaToPsi = (kpa: number) => kpa / PSI_TO_KPA
export const psiToKpa = (psi: number) => psi * PSI_TO_KPA

export function fmt(v: number | null | undefined, digits = 2): string {
  return v == null || !Number.isFinite(v) ? '—' : v.toFixed(digits)
}

export function pct(v: number | null | undefined, digits = 0): string {
  return v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(digits)}%`
}

export function rangeText(
  r: [number, number] | null,
  map: (v: number) => number,
  digits = 1,
  unit = '',
): string {
  if (!r) return 'no data'
  return `${map(r[0]).toFixed(digits)}–${map(r[1]).toFixed(digits)}${unit}`
}
