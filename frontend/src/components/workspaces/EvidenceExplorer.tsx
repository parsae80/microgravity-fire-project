'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import type { Family, InvestigationSummary, Range } from '@/lib/types'
import { kpaToPsi } from '@/lib/units'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice } from '@/components/ui'

const FAMILIES: { value: Family; name: string }[] = [
  { value: 'droplet', name: 'Droplet flames' },
  { value: 'flow_duct', name: 'Solid-fuel / duct experiments' },
  { value: 'gaseous', name: 'Gas flames' },
  { value: 'spacecraft_scale', name: 'Spacecraft-scale fires' },
  { value: 'detection', name: 'Smoke and aerosol detection' },
]
function supplied(value: unknown): string {
  if (value == null || value === '') return 'Not reported'
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'Not reported'
  return String(value)
}
function formatRange(value: Range | undefined, convert = (n: number) => n, unit = ''): string {
  return value && value.length === 2 && value.every(Number.isFinite)
    ? `${convert(value[0]).toFixed(2)}–${convert(value[1]).toFixed(2)} ${unit}`.trim()
    : 'Not reported'
}

export default function EvidenceExplorer() {
  const { functions, evidenceQuery, setEvidenceQuery } = useAppStore()
  const [entries, setEntries] = useState<InvestigationSummary[]>([])
  const [error, setError] = useState('')
  const [family, setFamily] = useState('all')
  const [fuel, setFuel] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [firstCompare, setFirstCompare] = useState('')
  const [secondCompare, setSecondCompare] = useState('')
  const [compareOpen, setCompareOpen] = useState(false)
  const [limit, setLimit] = useState(8)

  useEffect(() => {
    api.investigations().then((value) => { setEntries(value); setError('') })
      .catch((reason) => setError((reason as Error).message))
  }, [])

  const matches = useMemo(() => entries.filter((entry) => {
    if (!entry.safety_functions.some((goal) => functions.includes(goal))) return false
    if (family !== 'all' && entry.family !== family) return false
    const query = evidenceQuery.trim().toLowerCase()
    if (query && ![entry.investigation_id, entry.title, entry.objective, entry.hardware, entry.notes, ...entry.fuels, ...(entry.sensors ?? [])]
      .filter(Boolean).join(' ').toLowerCase().includes(query)) return false
    if (fuel && !entry.fuels.some((name) => name.toLowerCase().includes(fuel.toLowerCase()))) return false
    return true
  }), [entries, functions, family, evidenceQuery, fuel])

  const a = entries.find((entry) => entry.investigation_id === firstCompare)
  const b = entries.find((entry) => entry.investigation_id === secondCompare)
  return <div className="space-y-5">
    <header>
      <h2 className="font-display text-2xl font-semibold text-white">Explore NASA investigations</h2>
      <p className="mt-1 text-sm text-slate-300">Search experiment families, read investigation summaries and find data relevant to fire safety.</p>
    </header>
    <div className="grid gap-3 rounded-xl border border-line bg-panel p-4 sm:grid-cols-[minmax(0,1fr)_240px]">
      <label className="text-sm font-medium text-slate-100">Search investigations
        <input className="lab-input mt-2" value={evidenceQuery} onChange={(event) => { setEvidenceQuery(event.target.value); setLimit(8) }} placeholder="Name, hardware, objective or keyword" />
      </label>
      <label className="text-sm font-medium text-slate-100">Experiment type
        <select className="lab-input mt-2" value={family} onChange={(event) => { setFamily(event.target.value); setLimit(8) }}>
          <option value="all">All experiment types</option>
          {FAMILIES.map((item) => <option key={item.value} value={item.value}>{item.name}</option>)}
        </select>
      </label>
      <div className="sm:col-span-2">
        <button type="button" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced} className="text-sm font-semibold text-orange-300 hover:underline">{advanced ? 'Hide' : 'More'} filters</button>
        {advanced && <label className="mt-3 block max-w-sm text-sm font-medium text-slate-100">Recorded fuel or material
          <input className="lab-input mt-2" value={fuel} onChange={(event) => setFuel(event.target.value)} placeholder="e.g. methanol; only matches sourced data" />
          <span className="mt-1 block text-xs font-normal text-slate-300">Fuel filters match supplied metadata, not guessed investigation characteristics.</span>
        </label>}
      </div>
    </div>

    {error && <Notice tone="error">Could not load the investigation catalog: {error}</Notice>}
    {!error && <p className="text-sm text-slate-300">{matches.length} of {entries.length} investigation entries. <span className="text-amber-200">NASA PSI has no direct Moon/Mars partial-gravity combustion data.</span></p>}
    {!error && matches.length === 0 && <Notice tone="info">No matching catalog entries. Try broadening the search or choosing all safety goals.</Notice>}
    <div className="grid gap-3 lg:grid-cols-2">
      {matches.slice(0, limit).map((entry) => <Card key={entry.investigation_id}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">{entry.investigation_id}</h3>
            {entry.title && <p className="text-sm text-slate-200">{entry.title}</p>}
            <p className="mt-1 text-xs text-slate-300">{supplied(entry.hardware)} · {entry.family.replace('_', ' ')}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {entry.status && entry.status !== 'archived' && <span className="rounded-full bg-amber-900/40 px-2 py-1 text-xs font-medium text-amber-200">
              {entry.status === 'current' ? 'Current NASA project' : 'Future experiment'}
            </span>}
            <span className={`rounded-full px-2 py-1 text-xs font-medium ${entry.n_tests > 0 ? 'bg-emerald-900/50 text-emerald-200' : 'bg-slate-700/50 text-slate-200'}`}>
              {entry.n_tests > 0 ? `${entry.n_tests} loaded test(s)` : entry.n_summary_records ? `${entry.n_summary_records} ${(entry.summary_record_types ?? [])[0]?.replace('_', '-') ?? 'summary'} records` : 'Catalog only'}
            </span>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-100">{entry.objective || 'Scientific objective not yet verified in the local catalog.'}</p>
        <p className="mt-2 text-xs text-slate-300">Safety relevance: {entry.safety_functions.join(' · ')}</p>
        <details className="mt-4 border-t border-line pt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-orange-300">Experimental details &amp; sources</summary>
          <dl className="mt-3 grid grid-cols-[125px_1fr] gap-x-3 gap-y-2 text-xs leading-relaxed">
            <dt className="text-slate-300">Fuel / material</dt><dd className="text-slate-100">{supplied(entry.fuels)}</dd>
            <dt className="text-slate-300">Samples</dt><dd className="text-slate-100">{supplied(entry.sample_shape)}{entry.sample_size_mm != null && ` (${entry.sample_size_mm} mm)`}</dd>
            <dt className="text-slate-300">Planned conditions</dt><dd className="text-slate-100">{supplied(entry.design_conditions)}</dd>
            <dt className="text-slate-300">Ambient oxygen</dt><dd className="text-slate-100">{entry.oxygen_location === 'ambient' ? formatRange(entry.ranges?.x_o2, (v) => v * 100, '%') : 'Not ambient / not verified'}</dd>
            <dt className="text-slate-300">Pressure</dt><dd className="text-slate-100">{formatRange(entry.ranges?.pressure_kpa, kpaToPsi, 'psi')}</dd>
            <dt className="text-slate-300">Airflow</dt><dd className="text-slate-100">{formatRange(entry.ranges?.flow_cm_s, undefined, 'cm/s')}</dd>
            <dt className="text-slate-300">Sensors</dt><dd className="text-slate-100">{supplied(entry.sensors)}</dd>
            <dt className="text-slate-300">Measured</dt><dd className="text-slate-100">{supplied(entry.measurement_types)}</dd>
            <dt className="text-slate-300">Changed / fixed</dt><dd className="text-slate-100">{supplied(entry.varied_vars)} / {supplied(entry.fixed_vars)}</dd>
            <dt className="text-slate-300">O₂ source</dt><dd className="text-slate-100">{supplied(entry.oxygen_location)}</dd>
            <dt className="text-slate-300">Sources</dt><dd className="break-words text-slate-100">{entry.source_refs.length ? entry.source_refs.map((ref, i) => <span key={ref}>{i > 0 && ', '}{ref.startsWith('http') ? <a href={ref} target="_blank" rel="noopener noreferrer" className="text-orange-300 underline underline-offset-2">{ref.includes('/wp-content/') ? 'NASA fact sheet (PDF)' : 'NASA page'}</a> : ref}</span>) : 'Not reported'}</dd>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-slate-300">{entry.notes || 'No additional source note is available.'}</p>
          {entry.psi_page && <div className="mt-3 space-y-2 border-t border-line/60 pt-3 text-xs leading-relaxed">
            {entry.psi_page.approach && <p className="text-slate-300"><span className="font-semibold text-slate-100">PSI approach: </span>{entry.psi_page.approach}</p>}
            {entry.psi_page.publications.length > 0 && <details>
              <summary className="cursor-pointer font-semibold text-orange-300">Publications ({entry.psi_page.publications.length})</summary>
              <ul className="mt-2 list-disc space-y-1 pl-4">{entry.psi_page.publications.map((pub) => <li key={pub.title} className="text-slate-200">
                {pub.url ? <a href={pub.url} target="_blank" rel="noopener noreferrer" className="underline decoration-slate-500 underline-offset-2 hover:text-orange-200">{pub.title}</a> : pub.title}
              </li>)}</ul>
            </details>}
          </div>}
        </details>
      </Card>)}
    </div>
    {matches.length > limit && <button type="button" onClick={() => setLimit((old) => old + 8)} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-white hover:border-orange-400">Show more investigations</button>}
    <Card>
      <button type="button" onClick={() => setCompareOpen(!compareOpen)} aria-expanded={compareOpen} className="text-sm font-semibold text-orange-300 hover:underline">{compareOpen ? 'Hide' : 'Compare'} two investigations</button>
      {compareOpen && <div className="mt-4 space-y-3">
        <p className="text-xs text-slate-300">Descriptive comparison only. Different investigations are not necessarily controlled experiments.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {([firstCompare, secondCompare] as const).map((value, index) => <label key={index} className="text-sm text-slate-200">Investigation {index === 0 ? 'A' : 'B'}
            <select className="lab-input mt-1" value={value} onChange={(event) => (index === 0 ? setFirstCompare : setSecondCompare)(event.target.value)}>
              <option value="">Choose investigation</option>{entries.map((entry) => <option key={entry.investigation_id} value={entry.investigation_id}>{entry.investigation_id}</option>)}
            </select>
          </label>)}
        </div>
        {a && b && a.investigation_id !== b.investigation_id && <div className="overflow-x-auto"><table className="w-full min-w-[450px] text-left text-sm">
          <thead><tr className="border-b border-line text-slate-200"><th className="p-2">Evidence</th><th className="p-2">{a.investigation_id}</th><th className="p-2">{b.investigation_id}</th></tr></thead>
          <tbody>{([
            ['Hardware', a.hardware, b.hardware], ['Fuel', supplied(a.fuels), supplied(b.fuels)],
            ['Changed between tests', supplied(a.varied_vars), supplied(b.varied_vars)],
            ['Planned conditions', supplied(a.design_conditions), supplied(b.design_conditions)],
            ['Sample shape', supplied(a.sample_shape), supplied(b.sample_shape)],
            ['Ambient O₂', a.oxygen_location === 'ambient' ? formatRange(a.ranges?.x_o2, (v) => v * 100, '%') : 'Not ambient', b.oxygen_location === 'ambient' ? formatRange(b.ranges?.x_o2, (v) => v * 100, '%') : 'Not ambient'],
            ['Sensors', supplied(a.sensors), supplied(b.sensors)], ['Tests loaded', String(a.n_tests), String(b.n_tests)],
          ] as string[][]).map((cells) => <tr key={cells[0]} className="border-b border-line/60">{cells.map((cell, i) => i === 0 ? <th key={i} className="p-2 font-medium text-slate-300">{cell}</th> : <td key={i} className="p-2 text-slate-100">{cell}</td>)}</tr>)}</tbody>
        </table></div>}
      </div>}
    </Card>
  </div>
}
