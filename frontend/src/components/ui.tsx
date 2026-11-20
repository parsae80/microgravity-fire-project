import type { ReactNode } from 'react'
import type { CoverageFlag } from '@/lib/types'

export function Card({
  title,
  actions,
  children,
  className = '',
}: {
  title?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-2xl border border-line bg-panel p-5 ${className}`}>
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-xs font-semibold uppercase tracking-widest text-muted">{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}

const COVERAGE: Record<CoverageFlag, { label: string; cls: string }> = {
  inside: { label: 'Inside tested range', cls: 'bg-emerald-500/15 text-emerald-300' },
  // Backend flag for inputs inside the training ranges and close to a real training test.
  inside_box: { label: 'Inside tested range', cls: 'bg-emerald-500/15 text-emerald-300' },
  extrapolation: { label: 'Extrapolation: use with caution', cls: 'bg-amber-500/15 text-amber-300' },
  no_data: { label: 'No data', cls: 'bg-slate-500/20 text-slate-300' },
}

export function CoverageBadge({ flag }: { flag: CoverageFlag }) {
  const c = COVERAGE[flag] ?? COVERAGE.no_data
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${c.cls}`}>{c.label}</span>
}

export function Pill({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'accent' | 'warn' }) {
  const cls = {
    default: 'bg-white/5 text-muted',
    accent: 'bg-accent/15 text-accent',
    warn: 'bg-amber-500/15 text-amber-300',
  }[tone]
  return <span className={`rounded-full px-2 py-0.5 text-xs ${cls}`}>{children}</span>
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  const cls = {
    info: 'border-sky-500/30 bg-sky-500/10 text-sky-200',
    warn: 'border-amber-500/30 bg-amber-500/10 text-amber-100',
    error: 'border-red-500/30 bg-red-500/10 text-red-200',
  }[tone]
  return <div className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>{children}</div>
}

export function ScoreBar({ label, value, weight }: { label: string; value: number; weight?: number }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-14 shrink-0 text-muted">{label}</span>
      <div className="h-1.5 flex-1 rounded bg-white/5">
        <div className="h-1.5 rounded bg-accent" style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <span className="w-20 shrink-0 text-right tabular-nums text-muted">
        {value.toFixed(2)}
        {weight != null && ` × ${weight.toFixed(2)}`}
      </span>
    </div>
  )
}
