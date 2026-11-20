'use client'

import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { CONCEPTS, TARGET_GLOSSARY } from '@/lib/glossary'
import type { InputValue, Inputs, ModelFamily, PredictResponse, TargetPrediction } from '@/lib/types'
import { fmt, kpaToPsi, psiToKpa } from '@/lib/units'
import { useAppStore } from '@/store/useAppStore'
import { GravityBand } from './GravityBand'
import { Card, CoverageBadge, Notice, Pill } from './ui'

type Field = {
  key: string
  label: string
  kind: 'number' | 'select' | 'fuel'
  unit?: string
  step?: number
  options?: string[]
  toDisplay?: (v: number) => number
  fromDisplay?: (v: number) => number
}


const FUEL: Field = { key: 'fuel_name', label: 'Fuel / material', kind: 'fuel' }
const O2: Field = {
  key: 'x_o2', label: 'Ambient O₂', kind: 'number', unit: '%', step: 1,
  toDisplay: (v) => v * 100, fromDisplay: (v) => v / 100,
}
const P: Field = {
  key: 'pressure_kpa', label: 'Pressure', kind: 'number', unit: 'psi', step: 0.1,
  toDisplay: kpaToPsi, fromDisplay: psiToKpa,
}
const CO2: Field = {
  key: 'x_co2', label: 'CO₂ diluent', kind: 'number', unit: '%', step: 1,
  toDisplay: (v) => v * 100, fromDisplay: (v) => v / 100,
}
const HE: Field = {
  key: 'x_he', label: 'He diluent', kind: 'number', unit: '%', step: 1,
  toDisplay: (v) => v * 100, fromDisplay: (v) => v / 100,
}
const FLOW: Field = { key: 'flow_cm_s', label: 'Airflow', kind: 'number', unit: 'cm/s', step: 1 }
// ACME CFI-G burner inputs: fuel mass flow and the fuel's mole fraction in the burner flow (rest nitrogen).
const FUEL_FLOW: Field = { key: 'fuel_flow_mg_s', label: 'Fuel flow from burner', kind: 'number', unit: 'mg/s', step: 0.1 }
const FUEL_FRAC: Field = {
  key: 'fuel_fraction', label: 'Fuel in burner flow', kind: 'number', unit: '%', step: 1,
  toDisplay: (v) => v * 100, fromDisplay: (v) => v / 100,
}
// CFI-G inverse (oxygen-fed) flames: O2 in the burner stream, its mass flow, and the fuel fraction in the chamber.
const BURNER_O2: Field = {
  key: 'burner_x_o2', label: 'O₂ in burner stream', kind: 'number', unit: '%', step: 1,
  toDisplay: (v) => v * 100, fromDisplay: (v) => v / 100,
}
const O2_FLOW: Field = { key: 'o2_flow_mg_s', label: 'O₂ flow from burner', kind: 'number', unit: 'mg/s', step: 0.1 }
const CHAMBER_FUEL: Field = {
  key: 'fuel_fraction', label: 'Fuel in chamber gas', kind: 'number', unit: '%', step: 1,
  toDisplay: (v) => v * 100, fromDisplay: (v) => v / 100,
}
// Flame properties recorded for each CFI-G test (computed by the investigators from the gas compositions).
const T_AD: Field = { key: 'adiabatic_flame_temp_k', label: 'Adiabatic flame temperature', kind: 'number', unit: 'K', step: 10 }
const Z_ST: Field = { key: 'stoichiometric_mixture_fraction', label: 'Stoichiometric mixture fraction', kind: 'number', step: 0.01 }
const DIR: Field = {
  key: 'flow_direction', label: 'Flow direction', kind: 'select', options: ['opposed', 'concurrent', 'none'],
}
const D0: Field = { key: 'd0_mm', label: 'Initial droplet diameter', kind: 'number', unit: 'mm', step: 0.1 }
const THICK: Field = { key: 'thickness_mm', label: 'Sample thickness', kind: 'number', unit: 'mm', step: 0.05 }
const DENS: Field = { key: 'density_kg_m3', label: 'Material density', kind: 'number', unit: 'kg/m³', step: 10 }

const FIELDS: Record<ModelFamily, Field[]> = {
  droplet: [FUEL, O2, P, CO2, HE, D0],
  flow_duct: [FUEL, O2, P, FLOW, DIR, THICK, DENS],
  gaseous: [FUEL, O2, P, FUEL_FLOW, FUEL_FRAC],
  oxygen_fed: [FUEL, BURNER_O2, P, O2_FLOW, CHAMBER_FUEL, T_AD, Z_ST],
  spacecraft_scale: [FUEL, O2, P, FLOW, THICK, DENS],
}

const FAMILY_LABELS: Record<ModelFamily, string> = {
  // Dropdown order: families with only validated models first; solids (includes a few-data model) last.
  droplet: 'Droplet (FLEX, FLEX-2, CFI)',
  gaseous: 'Gas flames (ACME CFI-G)',
  oxygen_fed: 'Oxygen-fed flames (ACME CFI-G inverse)',
  flow_duct: 'Solid materials (BASS-II flow duct)',
  spacecraft_scale: 'Spacecraft-scale (Saffire)',
}

// Fuels each trained model was fitted on (backend/models/specs.py FUEL_FEATURES); other fuels cannot be predicted.
const MODEL_FUELS: Partial<Record<ModelFamily, string[]>> = { droplet: ['heptane', 'methanol'], gaseous: ['butane', 'ethane', 'propane'], flow_duct: ['pmma', 'sibal'], oxygen_fed: ['butane', 'ethane', 'propane'] }

const STATUS_LABEL: Record<string, string> = {
  out_of_scope: 'Outside tested range', withheld: 'Model withheld', not_trained: 'No model',
  missing_inputs: 'Missing inputs', invalid_input: 'Invalid input',
}
const INPUT_LABEL: Record<string, string> = {
  x_o2: 'O₂', pressure_kpa: 'pressure', x_co2: 'CO₂', x_he: 'helium', d0_mm: 'droplet size',
  fuel_flow_mg_s: 'fuel flow', fuel_fraction: 'fuel fraction', flow_cm_s: 'airflow', thickness_mm: 'thickness',
  burner_x_o2: 'burner O₂', o2_flow_mg_s: 'O₂ flow', adiabatic_flame_temp_k: 'adiabatic flame temperature',
  stoichiometric_mixture_fraction: 'mixture fraction',
}

const num = (v: InputValue | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function dilute(i: Inputs, key: 'x_co2' | 'x_he', amount: number): Inputs {
  const keep = 1 - amount
  return {
    ...i,
    x_o2: num(i.x_o2) * keep,
    x_co2: num(i.x_co2) * keep + (key === 'x_co2' ? amount : 0),
    x_he: num(i.x_he) * keep + (key === 'x_he' ? amount : 0),
  }
}

const WHAT_IFS: { id: string; label: string; requires: string; apply: (i: Inputs) => Inputs }[] = [
  { id: 'co2', label: 'Dilute with 10% CO₂', requires: 'x_co2', apply: (i) => dilute(i, 'x_co2', 0.1) },
  { id: 'he', label: 'Dilute with 10% He', requires: 'x_he', apply: (i) => dilute(i, 'x_he', 0.1) },
  { id: 'flow', label: 'Halve airflow', requires: 'flow_cm_s', apply: (i) => ({ ...i, flow_cm_s: num(i.flow_cm_s) * 0.5 }) },
  { id: 'fuel', label: 'Halve fuel flow', requires: 'fuel_flow_mg_s', apply: (i) => ({ ...i, fuel_flow_mg_s: num(i.fuel_flow_mg_s) * 0.5 }) },
  { id: 'o2', label: 'Lower O₂ by 3 points', requires: 'x_o2', apply: (i) => ({ ...i, x_o2: Math.max(0.01, num(i.x_o2) - 0.03) }) },
]

export default function FireSandbox() {
    const {
    family, setFamily, inputs, setInputs, habitats, habitatKey, setHabitatKey, audience, openChat,
  } = useAppStore()
  const current = inputs[family]
  const fields = FIELDS[family]
  const [fuels, setFuels] = useState<string[]>([])
  const [result, setResult] = useState<PredictResponse | null>(null)
  const [scenario, setScenario] = useState<{ label: string; result: PredictResponse } | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  // Only hardware families with at least one validated (served) model are offered; withheld models are hidden.
  const [servedFamilies, setServedFamilies] = useState<ModelFamily[] | null>(null)
  useEffect(() => {
    api.modelData()
      .then((models) => setServedFamilies(Array.from(new Set(models.filter((m) => m.status === 'trained' || m.status === 'low_confidence').map((m) => m.family as ModelFamily)))))
      .catch(() => setServedFamilies(null))
  }, [])
  const familyOptions = (Object.keys(FAMILY_LABELS) as ModelFamily[]).filter((f) => !servedFamilies || servedFamilies.includes(f))
  useEffect(() => {
    if (servedFamilies?.length && !servedFamilies.includes(family)) setFamily(servedFamilies[0])
  }, [servedFamilies, family, setFamily])

  // Keep the atmosphere in step with the selected habitat (it is shared with Mission relevance and can arrive
  // already set), so a habitat's label is never shown over another habitat's O₂ and pressure.
  useEffect(() => {
    const h = habitats.find((item) => item.key === habitatKey)
    if (h && h.x_o2 != null && h.pressure_kpa != null) setInputs(family, { x_o2: h.x_o2, pressure_kpa: h.pressure_kpa })
  }, [habitatKey, family, habitats, setInputs])

  useEffect(() => {
    let alive = true
    api
      .investigations(family)
      .then((rows) => {
        if (!alive) return
        const all = MODEL_FUELS[family] ?? Array.from(new Set(rows.filter((r) => r.family === family).flatMap((r) => r.fuels))).sort()
        setFuels(all)
        if (!useAppStore.getState().inputs[family].fuel_name && all.length) setInputs(family, { fuel_name: all[0] })
      })
      .catch(() => setFuels([]))
    return () => {
      alive = false
    }
  }, [family, setInputs])

  useEffect(() => {
    const id = ++seq.current
    setLoading(true)
    const t = setTimeout(() => {
      api
        .predict({ family, inputs: current, habitat: habitatKey })
        .then((r) => {
          if (id === seq.current) {
            setResult(r)
            setScenario(null)
            setError('')
          }
        })
        .catch((e) => {
          if (id === seq.current) setError((e as Error).message)
        })
        .finally(() => {
          if (id === seq.current) setLoading(false)
        })
    }, 400)
    return () => clearTimeout(t)
  }, [family, current, habitatKey])

  async function runWhatIf(w: (typeof WHAT_IFS)[number]) {
    try {
      const r = await api.predict({ family, inputs: w.apply(current), habitat: habitatKey })
      setScenario({ label: w.label, result: r })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function askAgent() {
    openChat(
      `Assess fire behaviour for my current ${FAMILY_LABELS[family]} conditions in the selected habitat, including suppression options supported by the data.`,
    )
  }

  const keys = new Set(fields.map((f) => f.key))
  // Range covered by every served model of this family (overlap of their training ranges), for the input hints.
  const testedRanges: Record<string, [number, number]> = {}
  for (const p of result?.predictions ?? []) {
    for (const [k, [lo, hi]] of Object.entries(p.ranges ?? {})) {
      const prev = testedRanges[k]
      testedRanges[k] = prev ? [Math.max(prev[0], lo), Math.min(prev[1], hi)] : [lo, hi]
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      <div className="space-y-5">
        <Card title="Hardware family">
          <select
            value={family}
            onChange={(e) => setFamily(e.target.value as ModelFamily)}
            className="w-full rounded-lg border border-line bg-base px-3 py-2 text-sm"
          >
            {familyOptions.map((f) => (
              <option key={f} value={f}>
                {FAMILY_LABELS[f]}
              </option>
            ))}
          </select>
        </Card>

        <Card title="Habitat presets">
          <div className="flex flex-wrap gap-2">
            {habitats
              // Models are trained on microgravity tests, so Earth-gravity presets (ranking only) are not offered here.
              .filter((h) => h.x_o2 != null && h.pressure_kpa != null && (h.gravity_g ?? 0) < 0.95)
              .map((h) => (
                <button
                  key={h.key}
                  onClick={() => {
                    setHabitatKey(h.key)
                    setInputs(family, { x_o2: h.x_o2, pressure_kpa: h.pressure_kpa })
                  }}
                  className={`rounded-full px-3 py-1 text-xs ${
                    habitatKey === h.key ? 'bg-accent text-black' : 'bg-white/5 text-muted hover:text-ink'
                  }`}
                >
                  {h.label}
                  {h.assumption ? '*' : ''}
                </button>
              ))}
          </div>
        </Card>

        <Card title="Initial conditions">
          <div className="space-y-3">
            {fields.map((f) => (
              <FieldInput
                key={f.key}
                field={f}
                value={current[f.key] ?? null}
                fuels={fuels}
                range={testedRanges[f.key]}
                onChange={(v) => setInputs(family, { [f.key]: v })}
              />
            ))}
          </div>
        </Card>

        <Card title="Suppression what-ifs">
          <div className="grid gap-2">
            {WHAT_IFS.filter((w) => keys.has(w.requires)).map((w) => (
              <button
                key={w.id}
                onClick={() => runWhatIf(w)}
                className="rounded-lg border border-line px-3 py-1.5 text-left text-sm hover:border-accent"
              >
                {w.label}
              </button>
            ))}
          </div>
          {scenario && (
            <p className="mt-3 text-xs text-muted">
              Showing “{scenario.label}” next to the baseline.{' '}
              <button className="text-accent" onClick={() => setScenario(null)}>
                Clear
              </button>
            </p>
          )}
          <button
            onClick={askAgent}
            className="mt-3 w-full rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-black"
          >
            Ask the AI agent about these conditions →
          </button>
        </Card>
      </div>

      <div className="space-y-5">
        {error && <Notice tone="error">{error}</Notice>}
        {result?.gravity_bounds?.partial_gravity && <GravityBand bounds={result.gravity_bounds} />}
        {habitatKey === 'mars_base' && (
          <Notice tone="info">
            <strong>Context for further study:</strong> CO₂ is the main component of the Martian atmosphere, and FLEX
            studied CO₂ dilution as a suppressant.
          </Notice>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {(result?.predictions ?? []).filter((p) => p.status !== 'withheld' && p.status !== 'not_trained')
            .sort((a, b) => Number(!!a.low_data) - Number(!!b.low_data)) /* few-data (caution) models last */
            .map((p) => (
            <PredictionCard
              key={p.target}
              p={p}
              student={audience === 'student'}
              scenario={scenario?.result.predictions.find((s) => s.target === p.target)}
            />
          ))}
        </div>
        {loading && <p className="text-sm text-muted">Updating predictions…</p>}

        {/* Oxygen-fed flames: the cabin O₂ partial pressure does not describe the burner's oxygen stream. */}
        {result && family !== 'oxygen_fed' && (() => {
          const kModel = result.predictions.find((p) => p.status === 'ok' && p.kind === 'regression' && p.units === 'mm²/s')?.value ?? null
          return (
          <Card title="Derived quantities">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm md:grid-cols-4">
              <dt className="text-muted">O₂ partial pressure</dt>
              <dd className="tabular-nums">
                {fmt(result.physics.p_o2_kpa != null ? kpaToPsi(result.physics.p_o2_kpa) : null)} psi
              </dd>
              {family === 'droplet' && result.physics.burn_time_pred_s != null && (
                <>
                  <dt className="text-muted" title="d² law: time to burn the whole droplet = d₀² / K, using the model's predicted K; the flame may go out sooner">Full burnout time (d₀²/K)</dt>
                  <dd className="tabular-nums">{fmt(result.physics.burn_time_pred_s, 1)} s</dd>
                </>
              )}
              {family === 'droplet' && result.physics.alpha_film_m2_s != null && (
                <>
                  <dt className="text-muted" title={`Ambient gas k/(ρ·cp) at ${result.physics.film_temperature_k ?? 1000} K; falls as pressure rises`}>Gas thermal diffusivity</dt>
                  <dd className="tabular-nums">{result.physics.alpha_film_m2_s.toExponential(2)} m²/s</dd>
                </>
              )}
              {family === 'droplet' && result.physics.spalding_B != null && (
                <>
                  <dt className="text-muted" title="Transfer number: how strongly the flame drives evaporation">Spalding B</dt>
                  <dd className="tabular-nums">{fmt(result.physics.spalding_B, 2)}</dd>
                  <dt className="text-muted" title="K = 8k/(ρ_l·cp)·ln(1+B), classical d² law">Textbook K</dt>
                  <dd className="tabular-nums">{fmt(result.physics.k_textbook_mm2_s, 2)} mm²/s
                    {kModel != null && <span className="text-muted"> · model {fmt(kModel, 2)}</span>}</dd>
                </>
              )}
              {(family === 'flow_duct' || family === 'spacecraft_scale') && result.physics.area_density_kg_m2 != null && (
                <>
                  <dt className="text-muted">Area density</dt>
                  <dd className="tabular-nums">{fmt(result.physics.area_density_kg_m2, 3)} kg/m²</dd>
                </>
              )}
            </dl>
            {family === 'droplet' && result.physics.spalding_B != null && <p className="mt-3 text-xs text-muted">
              Spalding B, gas diffusivity and textbook K are classical d²-law estimates from typical property values (gas at {result.physics.film_temperature_k ?? 1000} K), not NASA measurements. The textbook formula ignores radiation and soot, so it usually over-predicts the K measured in microgravity; the model K is trained on FLEX data.</p>}
            {audience === 'student' && <p className="mt-3 text-sm text-muted">{CONCEPTS.p_o2}</p>}
          </Card>
          )
        })()}
      </div>
    </div>
  )
}

function FieldInput({
  field,
  value,
  fuels,
  onChange,
  range,
}: {
  field: Field
  value: InputValue
  fuels: string[]
  onChange: (v: InputValue) => void
  range?: [number, number]
}) {
  const label = (
    <span className="text-sm">
      {field.label}
      {field.unit ? ` (${field.unit})` : ''}
    </span>
  )

  if (field.kind === 'fuel' || field.kind === 'select') {
    const options = field.kind === 'fuel' ? fuels : field.options ?? []
    return (
      <label className="block">
        {label}
        <select
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
          className="mt-1 w-full rounded-lg border border-line bg-base px-3 py-1.5 text-sm"
        >
          {field.kind === 'fuel' && options.length === 0 && <option value="">No fuels in loaded data</option>}
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </label>
    )
  }

  const shown: number | '' = typeof value === 'number' ? (field.toDisplay ? field.toDisplay(value) : value) : ''

  return (
    <label className="block">
      {label}
      <input
        type="number"
        step={field.step}
        value={shown === '' ? '' : Number(shown.toFixed(4))}
        onChange={(e) => {
          if (e.target.value === '') return onChange(null)
          const n = Number(e.target.value)
          if (Number.isFinite(n)) onChange(field.fromDisplay ? field.fromDisplay(n) : n)
        }}
        className="mt-1 w-full rounded-lg border border-line bg-base px-3 py-1.5 text-sm tabular-nums"
      />
      {range && (() => {
        const show = (v: number) => Number((field.toDisplay ? field.toDisplay(v) : v).toPrecision(3))
        const outside = typeof value === 'number' && (value < range[0] - 1e-9 || value > range[1] + 1e-9)
        return <span className={`mt-1 block text-xs ${outside ? 'text-amber-300' : 'text-muted'}`}>
          Tested: {show(range[0])}–{show(range[1])}{field.unit ? ` ${field.unit}` : ''}{outside ? ' · outside, use with caution' : ''}
        </span>
      })()}
    </label>
  )
}

function Caution({ p }: { p: TargetPrediction }) {
  const out = p.coverage?.out_of_range ?? []
  return <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
    Outside the tested range{out.length ? ` (${out.map((k) => INPUT_LABEL[k] ?? k).join(', ')})` : ': no training test has this combination of inputs'}.
    Model estimate only; use with caution.
  </p>
}

function PredictionCard({
  p,
  scenario,
  student,
}: {
  p: TargetPrediction
  scenario?: TargetPrediction
  student: boolean
}) {
  const confidence = p.alpha != null ? `${Math.round((1 - p.alpha) * 100)}%` : ''

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">{p.label}</h3>
        {p.coverage && p.coverage.flag !== 'extrapolation' && <CoverageBadge flag={p.coverage.flag} />}
      </div>
      {p.basis === 'microgravity_bound' && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 text-xs font-semibold text-sky-200"
        title={p.bound_note}>Microgravity (0 g) estimate for this atmosphere</p>}
      {p.low_data && p.data_note && <p className="mt-2 inline-flex rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-200">{p.data_note}</p>}
      {student && TARGET_GLOSSARY[p.target] && <p className="mt-1 text-sm text-muted">{TARGET_GLOSSARY[p.target]}</p>}

      {p.status !== 'ok' ? (
        <div className="mt-3 text-sm text-muted">
          <Pill tone="warn">{STATUS_LABEL[p.status] ?? p.status.replace(/_/g, ' ')}</Pill>
          <p className="mt-2">{p.message}</p>
          {p.missing_inputs && <p className="mt-1">Missing: {p.missing_inputs.join(', ')}</p>}
          {(p.coverage?.out_of_range?.length ?? 0) > 0 && <p className="mt-1">Outside the tested range: {p.coverage!.out_of_range.map((k) => INPUT_LABEL[k] ?? k).join(', ')}</p>}
        </div>
      ) : p.kind === 'classification' ? (
        <div className="mt-3">
          <div className="text-4xl font-bold tabular-nums">{fmt((p.probability ?? 0) * 100, 0)}%</div>
          {p.extrapolated ? <Caution p={p} /> : <p className="text-sm text-muted">
            {confidence} conformal set:{' '}
            {p.prediction_set?.length ? `{${p.prediction_set.join(', ')}}` : 'empty (atypical input)'}
          </p>}
          {scenario?.probability != null && (
            <p className="mt-2 text-sm">
              What-if: <span className="font-semibold">{fmt(scenario.probability * 100, 0)}%</span>
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <div className="text-4xl font-bold tabular-nums">
            {fmt(p.value)} <span className="text-[1rem] font-normal text-muted">{p.units}</span>
          </div>
          {p.extrapolated ? <Caution p={p} /> : <p className="text-sm text-muted">
            {confidence} interval: {fmt(p.interval?.[0])}–{fmt(p.interval?.[1])} {p.units}
          </p>}
          {p.physics_baseline != null && (
            <p className="text-sm text-muted">
              Physics baseline (d² law): {fmt(p.physics_baseline, 3)} {p.units}
            </p>
          )}
          {scenario?.value != null && (
            <p className="mt-2 text-sm">
              What-if: <span className="font-semibold">{fmt(scenario.value)} {p.units}</span>
            </p>
          )}
        </div>
      )}

      {student && p.coverage && (
        <p className="mt-3 text-xs text-muted">
          {CONCEPTS.coverage} {CONCEPTS.interval}
        </p>
      )}

      {p.coverage && p.coverage.nearest.length > 0 && (
        <div className="mt-3 border-t border-line pt-3 text-xs text-muted">
          <p className="mb-1 font-medium text-ink">Nearest real tests</p>
          {p.coverage.nearest.map((n) => (
            <p key={`${n.investigation_id}/${n.test_id}`}>
              {n.investigation_id}/{n.test_id} · value {fmt(n.value ?? null)} · source {n.source_ref}
            </p>
          ))}
          {p.coverage.out_of_range.length > 0 && (
            <p className="mt-1 text-amber-300">Outside tested range: {p.coverage.out_of_range.join(', ')}</p>
          )}
        </div>
      )}
    </Card>
  )
}
