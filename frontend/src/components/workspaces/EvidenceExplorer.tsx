'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api'
import type { InvestigationSummary, Range, SafetyFunction } from '@/lib/types'
import { kpaToPsi } from '@/lib/units'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice } from '@/components/ui'

/**
 * Investigations grouped by the hardware they flew on, as the Space Apps challenge describes them. Each card shows the
 * attributes the challenge asks for: objective, fuels and samples, test conditions, what varied between tests, and
 * sensors. Any two cards can be compared side by side, with same/different marked per attribute.
 */
const HARDWARE_GROUPS: { id: string; name: string; blurb: string; signature: string; match: (e: InvestigationSummary) => boolean }[] = [
  { id: 'mdca', name: 'Droplet flames · MDCA in the Combustion Integrated Rack', match: (e) => e.hardware.startsWith('MDCA'),
    blurb: 'FLEX, FLEX-2 and CFI burned droplets of liquid fuel with the Multi-user Droplet Combustion Apparatus.', signature: 'Liquid droplets · flame spread and extinction' },
  { id: 'duct', name: 'Solid and gas-jet flames · SPICE flow duct in the Microgravity Science Glovebox', match: (e) => e.hardware.startsWith('SPICE flow duct'),
    blurb: 'BASS, BASS-II, SPICE and SLICE used the modular fan-driven flow duct built for SPICE, with solid and gaseous fuels.', signature: 'Forced airflow · solid samples and gas jets' },
  { id: 'acme', name: 'Gas flames · ACME in the Combustion Integrated Rack', match: (e) => e.hardware.startsWith('ACME'),
    blurb: 'The six ACME experiments burned gaseous fuels with the same modular hardware. BRE emulated burning materials; E-FIELD mimicked partial gravity.', signature: 'Gaseous fuels · burner and electric-field studies' },
  { id: 'saffire', name: 'Spacecraft-scale fires · Saffire on the Cygnus vehicle', match: (e) => e.platform === 'Cygnus',
    blurb: 'Large samples burned in a departed Cygnus cargo vehicle, the only spacecraft-scale fire tests.', signature: 'Large-scale material burning · inside an uncrewed vehicle' },
  { id: 'detection', name: 'Smoke and dust detection', match: (e) => e.family === 'detection',
    blurb: 'SAME and SAME-R measured smoke from heated spacecraft materials; DAFT tested the particle counter with dust.', signature: 'Fire cues and particles · sensors rather than flame behavior' },
  { id: 'future', name: 'Current and future experiments · no PSI data yet', match: () => true,
    blurb: 'FM2 and LUCI will add the first partial-gravity data; SoFIE and FLARE are active NASA/JAXA projects.', signature: 'Planned or active work · no PSI test records loaded' },
]
const groupOf = (e: InvestigationSummary) => HARDWARE_GROUPS.find((g) => g.match(e))?.id ?? 'future'

type DataStatus = 'tests' | 'summary' | 'catalog'
const dataStatus = (e: InvestigationSummary): DataStatus => (e.n_tests > 0 ? 'tests' : e.n_summary_records ? 'summary' : 'catalog')
const STATUS_LABEL: Record<DataStatus, string> = { tests: 'Has test data', summary: 'Summary records only', catalog: 'Catalog only' }
const SORTS = { tests: 'Most tests', az: 'Name A–Z', psi: 'PSI ID' } as const
const STEPS: SafetyFunction[] = ['prevention', 'detection', 'suppression']
type MatrixColumnId = 'investigation' | 'role' | 'objective' | 'hardware' | 'fuel' | 'oxygen' | 'pressure' | 'airflow' | 'changed' | 'sensors' | 'records'
const MATRIX_COLUMNS: { id: MatrixColumnId; label: string }[] = [
  { id: 'investigation', label: 'Investigation' }, { id: 'role', label: 'Fire-safety role' }, { id: 'objective', label: 'Objective' },
  { id: 'hardware', label: 'Hardware / platform' }, { id: 'fuel', label: 'Fuel / sample' }, { id: 'oxygen', label: 'Ambient O₂' },
  { id: 'pressure', label: 'Pressure' }, { id: 'airflow', label: 'Airflow' }, { id: 'changed', label: 'Changed between tests' },
  { id: 'sensors', label: 'Sensors / measurements' }, { id: 'records', label: 'Available data' },
]

const list = (values: (string | null | undefined)[] | undefined) => (values ?? []).filter(Boolean).join(', ')
const shorten = (value: string, limit = 88) => {
  const compact = value.replace(/\s+/g, ' ').trim()
  return compact.length > limit ? `${compact.slice(0, limit - 1).trimEnd()}…` : compact
}
function matrixSortValue(e: InvestigationSummary, key: MatrixColumnId): string | number | null {
  switch (key) {
    case 'investigation': return e.investigation_id
    case 'role': return e.safety_functions.join(', ')
    case 'objective': return e.objective || e.psi_page?.objective || null
    case 'hardware': return `${e.hardware} ${e.platform ?? ''}`
    case 'fuel': return `${list(e.fuels)} ${e.sample_shape ?? ''}`
    case 'oxygen': return e.ranges?.x_o2?.[0] ?? null
    case 'pressure': return e.ranges?.pressure_kpa?.[0] ?? null
    case 'airflow': return e.ranges?.flow_cm_s?.[0] ?? null
    case 'changed': return list(e.varied_vars) || list(e.measured_variation?.varied) || null
    case 'sensors': return `${list(e.sensors)} ${list(e.measurement_types)}`.trim() || null
    case 'records': return e.n_tests
  }
}
const span = (r: Range | undefined, f: (n: number) => number, digits: number) => {
  if (!r || r.length !== 2 || !r.every(Number.isFinite)) return null
  const [a, b] = [f(r[0]).toFixed(digits), f(r[1]).toFixed(digits)]
  return a === b ? a : `${a}–${b}`
}
const pct = (v: number) => v * 100

function conditions(e: InvestigationSummary): string | null {
  const r = e.ranges ?? {}
  const parts = [
    span(r.x_o2, pct, 0) && `O₂ ${span(r.x_o2, pct, 0)}%`,
    span(r.burner_x_o2, pct, 0) && `burner O₂ ${span(r.burner_x_o2, pct, 0)}%`,
    span(r.pressure_kpa, kpaToPsi, 1) && `${span(r.pressure_kpa, kpaToPsi, 1)} psi`,
    span(r.flow_cm_s, (v) => v, 0) && `airflow ${span(r.flow_cm_s, (v) => v, 0)} cm/s`,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

function documentedAtmosphere(e: InvestigationSummary): string | null {
  const d = e.documented_atmosphere
  if (!d || e.ranges?.x_o2) return null
  const [lo, hi] = d.x_o2
  return `O₂ ${hi != null ? `${Math.round(lo * 100)}–${Math.round(hi * 100)}%` : `≥${Math.round(lo * 100)}%`} at ${d.pressure}`
}

function DataBadge({ e }: { e: InvestigationSummary }) {
  const future = e.status && e.status !== 'archived'
  const [label, cls] = e.n_tests > 0 ? [`${e.n_tests.toLocaleString()} tests`, 'bg-emerald-500/15 text-emerald-200']
    : e.n_summary_records ? [`${e.n_summary_records} ${(e.summary_record_types ?? [])[0]?.replace('_', '-') ?? 'summary'} records`, 'bg-sky-500/15 text-sky-200']
    : future ? [e.status === 'current' ? 'Current project' : 'Future experiment', 'bg-amber-500/15 text-amber-200']
    : ['Catalog only', 'bg-slate-500/20 text-slate-300']
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${cls}`}>{label}</span>
}

function Attribute({ label, value, measured }: { label: string; value: string | null | undefined; measured?: boolean }) {
  return <div className="min-w-0">
    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}{measured && <span className="ml-1 normal-case tracking-normal text-emerald-300">· measured</span>}</dt>
    <dd className={`mt-0.5 text-sm leading-snug ${value ? 'text-slate-100' : 'text-slate-500'}`}>{value || 'Not documented yet'}</dd>
  </div>
}

function InvestigationCard({ e, selected, onCompare, compareDisabled }: {
  e: InvestigationSummary; selected: boolean; onCompare: () => void; compareDisabled: boolean
}) {
  const { openChat } = useAppStore()
  const objective = e.objective || e.psi_page?.objective
  const measured = conditions(e)
  const documented = documentedAtmosphere(e)
  const [open, setOpen] = useState(false)
  return <Card className={selected ? 'ring-2 ring-orange-400/70' : ''}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h4 className="font-display text-lg font-semibold text-white">{e.investigation_id}</h4>
        {e.title && <p className="text-sm text-slate-200">{e.title}</p>}
        <p className="mt-0.5 text-xs text-slate-400">
          {e.psi_id ? (e.doi ? <a href={`https://doi.org/${e.doi}`} target="_blank" rel="noopener noreferrer" className="text-orange-300 hover:underline">{e.psi_id} ↗</a> : e.psi_id) : 'Not in PSI'}
        </p>
      </div>
      <DataBadge e={e} />
    </div>

    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {STEPS.filter((s) => e.safety_functions.includes(s)).map((s) => <span key={s} className="rounded-full bg-orange-500/15 px-2 py-0.5 text-xs capitalize text-orange-200">{s}</span>)}
    </div>

    {open && <>
    <p className={`mt-3 text-sm leading-relaxed ${objective ? 'text-slate-200' : 'text-slate-500'}`}>{objective || 'Objective not yet documented; see the PSI page when available.'}</p>

    <dl className="mt-3 grid gap-x-4 gap-y-2.5 rounded-xl border border-line/70 bg-black/10 p-3 sm:grid-cols-2">
      <Attribute label="Fuels & samples" value={[list(e.fuels), e.sample_shape].filter(Boolean).join(' — ')} />
      <div className="min-w-0">
        <Attribute label="Conditions" value={measured ?? (documented ? null : e.design_conditions)} measured={!!measured} />
        {documented && <p className="mt-1 text-sm leading-snug text-slate-100">{documented}<span className="ml-1 text-[11px] text-sky-300">· from mission documents</span></p>}
      </div>
      <Attribute label="Changed between tests" value={list(e.varied_vars) || list(e.measured_variation?.varied)}
        measured={!list(e.varied_vars) && !!list(e.measured_variation?.varied)} />
      <Attribute label="Sensors & measurements" value={list(e.sensors) || list(e.measurement_types)} />
      {e.earth_use && <div className="min-w-0 sm:col-span-2">
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">On Earth <span className="normal-case tracking-normal text-slate-400">· from the PSI page</span></dt>
        <dd className="mt-0.5 text-sm leading-snug text-slate-100">{e.earth_use}</dd>
      </div>}
    </dl>

    <details className="mt-3 border-t border-line/60 pt-3 text-sm">
      <summary className="cursor-pointer font-semibold text-orange-300">More details & sources</summary>
      <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
        {e.notes && <p>{e.notes}</p>}
        {e.documented_atmosphere && <p><span className="font-semibold text-slate-100">Documented atmosphere: </span>{e.documented_atmosphere.note} <span className="text-slate-400">({e.documented_atmosphere.sources.join('; ')})</span></p>}
        {e.design_conditions && measured && <p><span className="font-semibold text-slate-100">Planned conditions: </span>{e.design_conditions}</p>}
        {list(e.fixed_vars) && <p><span className="font-semibold text-slate-100">Kept the same: </span>{list(e.fixed_vars)}</p>}
        {e.measured_variation && (e.measured_variation.varied.length > 0 || e.measured_variation.fixed.length > 0) && <p>
          <span className="font-semibold text-slate-100">From the loaded tests: </span>
          {e.measured_variation.varied.length > 0 && <>varied {list(e.measured_variation.varied)}</>}
          {e.measured_variation.varied.length > 0 && e.measured_variation.fixed.length > 0 && '; '}
          {e.measured_variation.fixed.length > 0 && <>constant {list(e.measured_variation.fixed)}</>}.
        </p>}
        {list(e.measurement_types) && list(e.sensors) && <p><span className="font-semibold text-slate-100">Measured: </span>{list(e.measurement_types)}</p>}
        {e.psi_page?.approach && <p><span className="font-semibold text-slate-100">PSI approach: </span>{e.psi_page.approach}</p>}
        {e.psi_page && e.psi_page.publications.length > 0 && <details>
          <summary className="cursor-pointer font-semibold text-orange-300">Publications ({e.psi_page.publications.length})</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4">{e.psi_page.publications.map((pub) => <li key={pub.title} className="text-slate-200">
            {pub.url ? <a href={pub.url} target="_blank" rel="noopener noreferrer" className="underline decoration-slate-500 underline-offset-2 hover:text-orange-200">{pub.title}</a> : pub.title}
          </li>)}</ul>
        </details>}
        {e.source_refs.length > 0 && <p><span className="font-semibold text-slate-100">Sources: </span>{e.source_refs.map((ref, i) => <span key={ref}>{i > 0 && ', '}{ref.startsWith('http') ? <a href={ref} target="_blank" rel="noopener noreferrer" className="text-orange-300 underline underline-offset-2">{ref.includes('spaceappschallenge.org') ? 'Space Apps challenge' : ref.includes('/wp-content/') ? 'NASA fact sheet' : 'NASA page'}</a> : ref}</span>)}</p>}
      </div>
    </details>
    </>}

    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="mr-auto text-xs font-semibold text-orange-300 hover:underline">{open ? 'Hide details ▴' : 'Show details ▾'}</button>
      <button type="button" onClick={onCompare} aria-pressed={selected}
        className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${selected ? 'border-orange-400 bg-orange-500 text-black' : 'border-line text-slate-200 hover:border-orange-400'}`}>
        {selected ? '✓ Selected' : compareDisabled ? '+ Add second study' : '+ Compare'}
      </button>
      <button type="button" onClick={() => openChat(`Summarize ${e.investigation_id}: its objective, fuels, test conditions, what varied between tests, and what it found for fire safety.`)}
        className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/50 px-3 py-1 text-xs font-semibold text-orange-200 hover:bg-orange-500/10">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-orange-400" />Ask Prometheus AI
      </button>
    </div>
  </Card>
}

/** Side-by-side comparison with each attribute marked same / different (the challenge's "similarities and differences"). */
function Comparison({ a, b, onClose }: { a: InvestigationSummary; b: InvestigationSummary; onClose: () => void }) {
  const overlap = (key: 'x_o2' | 'pressure_kpa' | 'flow_cm_s', f: (n: number) => number, digits: number, unit: string) => {
    const ra = a.ranges?.[key], rb = b.ranges?.[key]
    if (!ra || !rb) return null
    const lo = Math.max(ra[0], rb[0]), hi = Math.min(ra[1], rb[1])
    return lo <= hi ? `overlap ${span([lo, hi], f, digits)}${unit}` : 'no overlap'
  }
  const rows: [string, string, string, string | null][] = [
    ['Hardware', a.hardware, b.hardware, null],
    ['Platform', a.platform ?? '—', b.platform ?? '—', null],
    ['Fuel phase', a.fuel_phase ?? '—', b.fuel_phase ?? '—', null],
    ['Fuels', list(a.fuels) || '—', list(b.fuels) || '—', null],
    ['Samples', a.sample_shape ?? '—', b.sample_shape ?? '—', null],
    ['Ambient O₂', span(a.ranges?.x_o2, pct, 0) ? `${span(a.ranges?.x_o2, pct, 0)}%` : '—', span(b.ranges?.x_o2, pct, 0) ? `${span(b.ranges?.x_o2, pct, 0)}%` : '—', overlap('x_o2', pct, 0, '%')],
    ['Pressure', span(a.ranges?.pressure_kpa, kpaToPsi, 1) ? `${span(a.ranges?.pressure_kpa, kpaToPsi, 1)} psi` : '—', span(b.ranges?.pressure_kpa, kpaToPsi, 1) ? `${span(b.ranges?.pressure_kpa, kpaToPsi, 1)} psi` : '—', overlap('pressure_kpa', kpaToPsi, 1, ' psi')],
    ['Airflow', span(a.ranges?.flow_cm_s, (v) => v, 0) ? `${span(a.ranges?.flow_cm_s, (v) => v, 0)} cm/s` : '—', span(b.ranges?.flow_cm_s, (v) => v, 0) ? `${span(b.ranges?.flow_cm_s, (v) => v, 0)} cm/s` : '—', overlap('flow_cm_s', (v) => v, 0, ' cm/s')],
    ['Changed between tests', list(a.varied_vars) || list(a.measured_variation?.varied) || '—', list(b.varied_vars) || list(b.measured_variation?.varied) || '—', null],
    ['Constant in the data', list(a.measured_variation?.fixed) || '—', list(b.measured_variation?.fixed) || '—', null],
    ['Sensors', list(a.sensors) || '—', list(b.sensors) || '—', null],
    ['Safety steps', list(a.safety_functions), list(b.safety_functions), null],
    ['Loaded tests', String(a.n_tests), String(b.n_tests), null],
  ]
  const visibleRows = rows.filter(([, va, vb]) => [va, vb].some((value) => value.trim() && value !== '—'))
  return <Card>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-xs font-semibold uppercase tracking-widest text-orange-300">Comparing {a.investigation_id} and {b.investigation_id}</h3>
      <button type="button" onClick={onClose} className="text-sm font-semibold text-orange-300 hover:underline">Clear comparison</button>
    </div>
    <p className="mt-1 text-xs text-slate-400">Descriptive comparison only; different investigations are not controlled experiments. Ranges are from loaded NASA PSI tests.</p>
    {/* Phones: one block per attribute, both investigations stacked, so nothing needs sideways scrolling. */}
    <dl className="mt-3 divide-y divide-line/60 text-sm sm:hidden">{visibleRows.map(([label, va, vb, note]) => <div key={label} className="py-2.5">
      <dt className="flex items-center justify-between gap-2 font-medium text-slate-300">{label}<span className="text-xs font-normal">{verdict(va, vb, note)}</span></dt>
      <dd className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <span className="text-xs font-semibold text-orange-300">{a.investigation_id}</span><span className="break-words text-slate-100">{va}</span>
        <span className="text-xs font-semibold text-orange-300">{b.investigation_id}</span><span className="break-words text-slate-100">{vb}</span>
      </dd>
    </div>)}</dl>
    <div className="mt-3 hidden overflow-x-auto sm:block"><table className="w-full min-w-[620px] text-left text-sm">
      <thead><tr className="border-b border-line text-slate-300"><th className="p-2">Attribute</th><th className="p-2">{a.investigation_id}</th><th className="p-2">{b.investigation_id}</th><th className="p-2">Same?</th></tr></thead>
      <tbody>{visibleRows.map(([label, va, vb, note]) => <tr key={label} className="border-b border-line/60 align-top">
        <th className="p-2 font-medium text-slate-300">{label}</th>
        <td className="p-2 text-slate-100">{va}</td><td className="p-2 text-slate-100">{vb}</td>
        <td className="whitespace-nowrap p-2 text-xs">{verdict(va, vb, note)}</td>
      </tr>)}</tbody>
    </table></div>
  </Card>
}

function verdict(va: string, vb: string, note: string | null) {
  if (note) return note
  if (va === '—' || vb === '—') return <span className="text-slate-500">—</span>
  return va === vb ? <span className="text-emerald-300">Same</span> : <span className="text-amber-200">Different</span>
}

export default function EvidenceExplorer() {
  const { evidenceQuery, setEvidenceQuery, functions } = useAppStore()
  const [entries, setEntries] = useState<InvestigationSummary[]>([])
  const [error, setError] = useState('')
  const [group, setGroup] = useState('all')
  const [status, setStatus] = useState<DataStatus | 'all'>('all')
  const [sort, setSort] = useState<keyof typeof SORTS>('tests')
  const [matrixSort, setMatrixSort] = useState<{ key: MatrixColumnId; direction: 'asc' | 'desc' }>({ key: 'investigation', direction: 'asc' })
  const [compare, setCompare] = useState<string[]>([])
  const comparisonRef = useRef<HTMLDivElement>(null)
  const matrixRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (compare.length === 2) comparisonRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [compare])

  useEffect(() => {
    api.investigations().then((value) => { setEntries(value); setError('') })
      .catch((reason) => setError((reason as Error).message))
  }, [])

  const query = evidenceQuery.trim().toLowerCase()
  const searched = useMemo(() => entries.filter((e) => !query || [e.investigation_id, e.title, e.objective, e.psi_page?.objective, e.hardware,
    e.notes, e.psi_id, ...e.fuels, ...(e.sensors ?? []), ...(e.varied_vars ?? [])].filter(Boolean).join(' ').toLowerCase().includes(query)), [entries, query])
  const focused = useMemo(() => searched.filter((e) => e.safety_functions.some((goal) => functions.includes(goal))), [searched, functions])
  const matches = useMemo(() => focused
    .filter((e) => (group === 'all' || groupOf(e) === group) && (status === 'all' || dataStatus(e) === status))
    .sort((x, y) => sort === 'tests' ? (y.n_tests - x.n_tests) || ((y.n_summary_records ?? 0) - (x.n_summary_records ?? 0))
      : sort === 'az' ? x.investigation_id.localeCompare(y.investigation_id)
      : (Number(x.psi_id?.split('-')[1] ?? 1e9) - Number(y.psi_id?.split('-')[1] ?? 1e9))), [focused, group, status, sort])
  const matrixEntries = useMemo(() => [...entries].sort((a, b) => {
    const av = matrixSortValue(a, matrixSort.key)
    const bv = matrixSortValue(b, matrixSort.key)
    if (av == null && bv == null) return a.investigation_id.localeCompare(b.investigation_id)
    if (av == null) return 1
    if (bv == null) return -1
    const order = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' })
    return (matrixSort.direction === 'asc' ? order : -order) || a.investigation_id.localeCompare(b.investigation_id)
  }), [entries, matrixSort])

  const totals = useMemo(() => ({
    investigations: entries.length,
    withTests: entries.filter((e) => e.n_tests > 0).length,
    tests: entries.reduce((sum, e) => sum + e.n_tests, 0),
    notInPsi: entries.filter((e) => !e.psi_id).length,
  }), [entries])
  const toggleCompare = (id: string) => setCompare((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-2))
  const [ca, cb] = compare.map((id) => entries.find((e) => e.investigation_id === id))

  const chip = (active: boolean) => `rounded-full border px-3 py-1 text-xs font-medium transition-colors ${active ? 'border-orange-400 bg-orange-500/15 text-orange-100' : 'border-line text-slate-300 hover:border-slate-400'}`

  return <div className="space-y-5">
    <header>
      <h2 className="font-display text-2xl font-semibold text-white">Explore NASA investigations</h2>
      <p className="mt-1 max-w-3xl text-sm text-slate-300">Every combustion investigation relevant to spacecraft fire safety, grouped by the hardware it flew on. Each card shows its objective, fuels and samples, test conditions, what changed between tests, and its sensors.</p>
      <button type="button" onClick={() => matrixRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        className="mt-3 inline-flex items-center gap-2 rounded-lg border border-orange-400/50 bg-orange-500/10 px-3 py-2 text-sm font-semibold text-orange-200 hover:border-orange-300 hover:bg-orange-500/15">
        View all-investigations comparison matrix <span aria-hidden>↓</span>
      </button>
    </header>

    {entries.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {([
        [totals.investigations, 'investigations'], [totals.withTests, 'with NASA PSI test data'],
        [totals.tests.toLocaleString(), 'tests loaded'], [totals.notInPsi, 'not in PSI (future or other sources)'],
      ] as const).map(([value, label]) => <div key={label} className="rounded-xl border border-line bg-panel px-4 py-3">
        <p className="font-display text-2xl font-semibold text-white">{value}</p>
        <p className="text-xs text-slate-400">{label}</p>
      </div>)}
    </div>}

    <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1 text-sm font-medium text-slate-100">Search
          <input className="lab-input mt-1.5" value={evidenceQuery} onChange={(event) => setEvidenceQuery(event.target.value)} placeholder="Name, fuel, sensor, variable or PSI ID (e.g. heptane, P-Trak, airflow, PSI-25)" />
        </label>
        <label className="text-sm font-medium text-slate-100">Sort by
          <select className="lab-input mt-1.5" value={sort} onChange={(event) => setSort(event.target.value as keyof typeof SORTS)}>
            {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by hardware">
        <button type="button" className={chip(group === 'all')} onClick={() => setGroup('all')}>All hardware ({focused.length})</button>
        {HARDWARE_GROUPS.map((g) => {
          const count = focused.filter((e) => groupOf(e) === g.id).length
          return count > 0 && <button key={g.id} type="button" className={chip(group === g.id)} onClick={() => setGroup(g.id)}>{g.name.split(' · ')[0]} ({count})</button>
        })}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by data">
        <button type="button" className={chip(status === 'all')} onClick={() => setStatus('all')}>Any data</button>
        {(Object.keys(STATUS_LABEL) as DataStatus[]).map((s) => <button key={s} type="button" className={chip(status === s)} onClick={() => setStatus(s)}>
          {STATUS_LABEL[s]} ({focused.filter((e) => dataStatus(e) === s).length})
        </button>)}
      </div>
    </div>

    {error && <Notice tone="error">Could not load the investigation catalog: {error}</Notice>}
    {ca && cb && <div ref={comparisonRef} className="scroll-mt-4"><Comparison a={ca} b={cb} onClose={() => setCompare([])} /></div>}
    {compare.length === 1 && <Notice tone="info">{compare[0]} is selected. Choose another investigation and press “Add second study” to compare them.</Notice>}
    {!error && entries.length > 0 && <p className="text-sm text-slate-300">{matches.length} of {entries.length} investigations.</p>}
    {!error && entries.length > 0 && matches.length === 0 && <Notice tone="info">No investigations match. Try another search or clear the filters.</Notice>}

    {HARDWARE_GROUPS.filter((g) => matches.some((e) => groupOf(e) === g.id)).map((g) => {
      const items = matches.filter((e) => groupOf(e) === g.id)
      return <section key={g.id} aria-labelledby={`group-${g.id}`} className="space-y-3">
        <div aria-hidden className="mb-6 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
        <div>
          <h3 id={`group-${g.id}`} className="font-display text-lg font-semibold text-white">{g.name}</h3>
          <p className="text-sm text-slate-400">{g.blurb}</p>
          <p className="mt-1 inline-flex rounded-full border border-orange-400/25 bg-orange-500/10 px-2.5 py-1 text-xs font-medium text-orange-200">Key difference: {g.signature}</p>
        </div>
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {items.map((e) => <InvestigationCard key={e.investigation_id} e={e} selected={compare.includes(e.investigation_id)}
            onCompare={() => toggleCompare(e.investigation_id)} compareDisabled={compare.length === 1 && !compare.includes(e.investigation_id)} />)}
        </div>
      </section>
    })}

    <section ref={matrixRef} id="all-investigations-matrix" aria-labelledby="all-investigations-heading" className="scroll-mt-5 space-y-3">
      <div>
        <h3 id="all-investigations-heading" className="font-display text-xl font-semibold text-white">All-investigations comparison matrix</h3>
        <p className="mt-1 text-sm text-slate-400">A compact view of the full catalog, independent of the search and filters above. Scroll horizontally to compare all fields.</p>
      </div>
      <div className="max-h-[75vh] overflow-auto rounded-xl border border-line bg-panel">
        <table className="w-full min-w-[1500px] border-collapse text-left text-xs">
          <caption className="sr-only">Comparison of all NASA combustion investigations by purpose, apparatus, fuel, conditions, and data availability.</caption>
          <thead className="sticky top-0 z-10 bg-slate-900 text-slate-200">
            <tr className="border-b border-line">
              {MATRIX_COLUMNS.map(({ id, label }) => <th key={id} scope="col" aria-sort={matrixSort.key === id ? (matrixSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'} className="min-w-28 px-3 py-3 font-semibold">
                <button type="button" onClick={() => setMatrixSort((current) => current.key === id ? { key: id, direction: current.direction === 'asc' ? 'desc' : 'asc' } : { key: id, direction: 'asc' })}
                  className="inline-flex items-center gap-1.5 text-left hover:text-orange-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-300">
                  {label}<span aria-hidden className="text-orange-300">{matrixSort.key === id ? (matrixSort.direction === 'asc' ? '↑' : '↓') : '↕'}</span>
                </button>
              </th>)}
            </tr>
          </thead>
          <tbody>{matrixEntries.map((e) => {
            const objective = e.objective || e.psi_page?.objective
            const sourceUrl = e.doi ? `https://doi.org/${e.doi}` : e.source_refs.find((ref) => ref.startsWith('http') && !ref.includes('spaceappschallenge.org'))
            const oxygen = span(e.ranges?.x_o2, pct, 0)
            const pressure = span(e.ranges?.pressure_kpa, kpaToPsi, 1)
            const airflow = span(e.ranges?.flow_cm_s, (value) => value, 0)
            const fuelSample = [list(e.fuels), e.sample_shape].filter(Boolean).join(' · ')
            const changed = list(e.varied_vars) || list(e.measured_variation?.varied)
            const sensors = [list(e.sensors), list(e.measurement_types)].filter(Boolean).join(' · ')
            const rows = [
              e.n_tests ? `${e.n_tests.toLocaleString()} tests` : 'No test rows',
              e.n_summary_records ? `${e.n_summary_records} summary records` : '',
            ].filter(Boolean).join(' · ')
            return <tr key={e.investigation_id} className="border-b border-line/60 align-top text-slate-200 odd:bg-black/10 hover:bg-orange-500/5">
              <th scope="row" className="whitespace-nowrap px-3 py-3 font-semibold text-white">
                {sourceUrl ? <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="text-orange-200 underline decoration-orange-400/40 underline-offset-2 hover:decoration-orange-200">{e.investigation_id} ↗</a> : e.investigation_id}
                {e.title && <span className="mt-1 block max-w-48 whitespace-normal font-normal text-slate-400">{e.title}</span>}
              </th>
              <td className="px-3 py-3 capitalize">{e.safety_functions.join(', ') || '—'}</td>
              <td title={objective || undefined} className="max-w-64 whitespace-normal px-3 py-3 leading-relaxed">{shorten(objective || 'Not documented', 110)}</td>
              <td title={`${e.hardware}${e.platform ? ` · ${e.platform}` : ''}`} className="max-w-48 whitespace-normal px-3 py-3">{shorten(`${e.hardware}${e.platform ? ` · ${e.platform}` : ''}`, 72)}</td>
              <td title={fuelSample || undefined} className="max-w-52 whitespace-normal px-3 py-3">{fuelSample ? shorten(fuelSample, 82) : '—'}</td>
              <td className="whitespace-nowrap px-3 py-3">{oxygen ? `${oxygen}%` : '—'}</td>
              <td className="whitespace-nowrap px-3 py-3">{pressure ? `${pressure} psi` : '—'}</td>
              <td className="whitespace-nowrap px-3 py-3">{airflow ? `${airflow} cm/s` : '—'}</td>
              <td title={changed || undefined} className="max-w-48 whitespace-normal px-3 py-3">{changed ? shorten(changed, 76) : '—'}</td>
              <td title={sensors || undefined} className="max-w-52 whitespace-normal px-3 py-3">{sensors ? shorten(sensors, 82) : '—'}</td>
              <td className="whitespace-nowrap px-3 py-3">{rows || (e.status && e.status !== 'archived' ? e.status : 'Catalog only')}</td>
            </tr>
          })}</tbody>
        </table>
      </div>
    </section>
  </div>
}
