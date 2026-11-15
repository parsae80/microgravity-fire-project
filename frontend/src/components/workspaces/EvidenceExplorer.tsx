'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import type { CompareResponse, Family, InvestigationSummary, Range } from '@/lib/types'
import { kpaToPsi } from '@/lib/units'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice, Pill } from '@/components/ui'

const FAMILIES: Family[] = ['droplet', 'flow_duct', 'gaseous', 'spacecraft_scale', 'detection']
const show = (v: unknown): string => v == null || v === '' ? 'Not supplied' : Array.isArray(v) ? (v.length ? v.join(', ') : 'Not supplied') : String(v)
const range = (v: Range | undefined, transform: (n: number) => number = (n) => n, unit = '') =>
  v && v.length === 2 && v.every(Number.isFinite) ? `${transform(v[0]).toFixed(2)}–${transform(v[1]).toFixed(2)}${unit}` : 'No range available'
const overlaps = (r: Range | undefined, min: string, max: string) => {
  if (!min && !max) return true
  if (!r || !r.every(Number.isFinite)) return false
  return (!min || r[1] >= Number(min)) && (!max || r[0] <= Number(max))
}

export default function EvidenceExplorer() {
  const { functions, evidenceQuery, setEvidenceQuery } = useAppStore()
  const [rows, setRows] = useState<InvestigationSummary[]>([])
  const [error, setError] = useState('')
  const [family, setFamily] = useState('all')
  const [fuel, setFuel] = useState('')
  const [shape, setShape] = useState('')
  const [sizeMin, setSizeMin] = useState('')
  const [oxygenMin, setOxygenMin] = useState('')
  const [oxygenMax, setOxygenMax] = useState('')
  const [flowMin, setFlowMin] = useState('')
  const [flowMax, setFlowMax] = useState('')
  const [sensor, setSensor] = useState('')
  const [measurement, setMeasurement] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [testA, setTestA] = useState('')
  const [testB, setTestB] = useState('')
  const [comparison, setComparison] = useState<CompareResponse | null>(null)
  const [compareError, setCompareError] = useState('')

  useEffect(() => {
    api.investigations().then((data) => { setRows(data); setError('') }).catch((e) => setError((e as Error).message))
  }, [])

  const visible = useMemo(() => rows.filter((r) => {
    if (!functions.some((f) => r.safety_functions.includes(f))) return false
    if (family !== 'all' && r.family !== family) return false
    const q = evidenceQuery.trim().toLowerCase()
    if (q && ![r.investigation_id, r.objective, r.hardware, r.notes, ...r.fuels, ...r.varied_vars].join(' ').toLowerCase().includes(q)) return false
    if (fuel && !r.fuels.some((f) => f.toLowerCase().includes(fuel.toLowerCase()))) return false
    if (shape && !(r.sample_shape ?? '').toLowerCase().includes(shape.toLowerCase())) return false
    if (sizeMin && (r.sample_size_mm == null || r.sample_size_mm < Number(sizeMin))) return false
    if ((oxygenMin || oxygenMax) && r.oxygen_location !== 'ambient') return false
    if (!overlaps(r.ranges?.x_o2, oxygenMin ? String(Number(oxygenMin) / 100) : '', oxygenMax ? String(Number(oxygenMax) / 100) : '')) return false
    if (!overlaps(r.ranges?.flow_cm_s, flowMin, flowMax)) return false
    if (sensor && !(r.sensors ?? []).some((s) => s.toLowerCase().includes(sensor.toLowerCase()))) return false
    if (measurement && !(r.measurement_types ?? []).some((s) => s.toLowerCase().includes(measurement.toLowerCase()))) return false
    return true
  }), [rows, functions, family, evidenceQuery, fuel, shape, sizeMin, oxygenMin, oxygenMax, flowMin, flowMax, sensor, measurement])

  const compared = selected.map((id) => rows.find((r) => r.investigation_id === id)).filter((r): r is InvestigationSummary => !!r)
  function toggleSelected(id: string) {
    setSelected((old) => old.includes(id) ? old.filter((item) => item !== id) : [...old.slice(-1), id])
  }
  async function compareTests() {
    setCompareError(''); setComparison(null)
    try { setComparison(await api.compare(testA.trim(), testB.trim())) }
    catch (err) { setCompareError((err as Error).message) }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[310px_minmax(0,1fr)]">
      <aside className="space-y-4">
        <Card title="Search and filter evidence">
          <div className="space-y-3 text-sm">
            <Field label="Investigation, objective or keyword"><input value={evidenceQuery} onChange={(e) => setEvidenceQuery(e.target.value)} placeholder="Search recorded evidence" className="lab-input" /></Field>
            <Field label="Hardware / experiment family"><select value={family} onChange={(e) => setFamily(e.target.value)} className="lab-input"><option value="all">All families</option>{FAMILIES.map((f) => <option key={f} value={f}>{f.replace('_',' ')}</option>)}</select></Field>
            <Field label="Fuel or material"><input className="lab-input" value={fuel} onChange={(e) => setFuel(e.target.value)} placeholder="e.g. methanol" /></Field>
            <Field label="Sample shape"><input className="lab-input" value={shape} onChange={(e) => setShape(e.target.value)} placeholder="Only when sourced" /></Field>
            <Field label="Min. sample size (mm)"><input className="lab-input" type="number" min="0" value={sizeMin} onChange={(e) => setSizeMin(e.target.value)} placeholder="Optional" /></Field>
            <fieldset><legend className="mb-1 text-xs text-muted">Ambient oxygen range (%)</legend><div className="flex gap-2"><input className="lab-input" type="number" min="0" max="100" placeholder="Min" value={oxygenMin} onChange={(e) => setOxygenMin(e.target.value)} /><input className="lab-input" type="number" min="0" max="100" placeholder="Max" value={oxygenMax} onChange={(e) => setOxygenMax(e.target.value)} /></div></fieldset>
            <fieldset><legend className="mb-1 text-xs text-muted">Airflow (cm/s)</legend><div className="flex gap-2"><input className="lab-input" type="number" placeholder="Min" value={flowMin} onChange={(e) => setFlowMin(e.target.value)} /><input className="lab-input" type="number" placeholder="Max" value={flowMax} onChange={(e) => setFlowMax(e.target.value)} /></div></fieldset>
            <Field label="Sensor"><input className="lab-input" value={sensor} onChange={(e) => setSensor(e.target.value)} placeholder="e.g. thermocouple" /></Field>
            <Field label="Measurement type"><input className="lab-input" value={measurement} onChange={(e) => setMeasurement(e.target.value)} placeholder="e.g. temperature" /></Field>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">Filters use verified investigation metadata only. Missing sample/sensor fields never become assumed matches. Numeric ranges summarize tests; they do not prove that every combination was tested.</p>
        </Card>
        <Card title="Controlled test comparison">
          <p className="mb-3 text-xs text-muted">Compare real test IDs using the backend&apos;s control/confounding check.</p>
          <input className="lab-input mb-2" placeholder="Test A ID" value={testA} onChange={(e) => setTestA(e.target.value)} />
          <input className="lab-input mb-2" placeholder="Test B ID" value={testB} onChange={(e) => setTestB(e.target.value)} />
          <button type="button" className="btn-primary" disabled={!testA.trim() || !testB.trim()} onClick={compareTests}>Compare tests</button>
          {compareError && <p className="mt-2 text-xs text-red-300">{compareError}</p>}
          {comparison && <div className="mt-3 text-sm"><Pill tone={comparison.status === 'controlled' ? 'accent' : 'warn'}>{comparison.status}</Pill><p className="mt-2">{comparison.message}</p><p className="text-xs text-muted">Differing: {comparison.differing.join(', ') || 'none reported'}</p></div>}
        </Card>
      </aside>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-display text-xl font-semibold">Investigation evidence</h2><p className="text-xs text-muted">{visible.length} matches from {rows.length} catalog entries · comparison is descriptive unless test-level controls are verified</p></div>
          <Pill tone="warn">Partial gravity: no direct PSI data</Pill>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {!error && visible.length === 0 && <Notice tone="info">No investigations match the selected filters, or no records are currently loaded. Missing values are not inferred.</Notice>}
        {compared.length === 2 && (
          <Card title="Side-by-side investigation comparison" actions={<button className="text-xs text-accent" onClick={() => setSelected([])}>Clear</button>}>
            <div className="grid gap-3 md:grid-cols-2">{compared.map((r) => <div key={r.investigation_id} className="space-y-1 rounded-lg border border-line p-3 text-sm"><h3 className="font-semibold">{r.investigation_id}</h3><p>Hardware: {show(r.hardware)}</p><p>Fuel: {show(r.fuels)}</p><p>Shape: {show(r.sample_shape)}</p><p>Size: {r.sample_size_mm == null ? 'Not supplied' : `${r.sample_size_mm} mm`}</p><p>Ambient O₂: {r.oxygen_location === 'ambient' ? range(r.ranges?.x_o2, (n)=> n*100, '%') : 'Not ambient / not verified'}</p><p>Airflow: {range(r.ranges?.flow_cm_s, (n)=>n,' cm/s')}</p><p>Sensors: {show(r.sensors)}</p><p>Measurements: {show(r.measurement_types)}</p></div>)}</div>
            <p className="mt-3 text-xs text-muted">Investigations may use different hardware and conditions. This comparison is descriptive, not a controlled causal comparison.</p>
          </Card>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((r) => <Card key={r.investigation_id}>
            <div className="flex items-start justify-between gap-2"><div><h3 className="font-display text-lg font-semibold">{r.investigation_id}</h3><p className="text-xs text-muted">{r.hardware} · {r.family.replace('_',' ')}</p></div><label className="text-xs text-muted"><input type="checkbox" checked={selected.includes(r.investigation_id)} onChange={() => toggleSelected(r.investigation_id)} className="mr-1" />Compare</label></div>
            <p className="mt-3 text-sm leading-relaxed">{r.objective || 'Objective not yet attached to this investigation record.'}</p>
            <div className="my-3 flex flex-wrap gap-1">{r.safety_functions.map((f) => <Pill key={f} tone="accent">{f}</Pill>)}</div>
            <dl className="grid grid-cols-[125px_1fr] gap-x-2 gap-y-1.5 text-xs"><dt className="text-muted">Fuels / samples</dt><dd>{show(r.fuels)}</dd><dt className="text-muted">Shape / size</dt><dd>{show(r.sample_shape)} / {r.sample_size_mm == null ? 'Not supplied' : `${r.sample_size_mm} mm`}</dd><dt className="text-muted">Ambient O₂</dt><dd>{r.oxygen_location === 'ambient' ? range(r.ranges?.x_o2, (v)=>v*100, '%') : 'Not ambient / not verified'}</dd><dt className="text-muted">Pressure</dt><dd>{range(r.ranges?.pressure_kpa, kpaToPsi, ' psi')}</dd><dt className="text-muted">Flow</dt><dd>{range(r.ranges?.flow_cm_s, (n)=>n, ' cm/s')}</dd><dt className="text-muted">Sensors</dt><dd>{show(r.sensors)}</dd><dt className="text-muted">Measurements</dt><dd>{show(r.measurement_types)}</dd><dt className="text-muted">Varied / fixed</dt><dd>{show(r.varied_vars)} / {show(r.fixed_vars)}</dd><dt className="text-muted">Tests loaded</dt><dd>{r.n_tests}</dd><dt className="text-muted">O₂ location</dt><dd>{show(r.oxygen_location)}</dd></dl>
            <details className="mt-3 border-t border-line pt-3 text-xs"><summary className="cursor-pointer text-accent">Provenance and limitations</summary><p className="mt-2 text-muted">{r.notes || 'No additional notes provided.'}</p><p className="mt-2 text-muted">Sources: {show(r.source_refs)}</p></details>
          </Card>)}
        </div>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-xs text-muted">{label}</span>{children}</label>
}
