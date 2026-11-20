'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import type { CoverageEvidence, EvidenceSource, SafetyEvidence as Evidence, SafetyFunction } from '@/lib/types'
import { SOURCES } from '@/lib/safetySystems'

const Plot = dynamic(() => import('../Plot'), { ssr: false, loading: () => <p className="p-4 text-sm text-slate-300">Loading chart…</p> })

// Categorical slots 1-3 of the dataviz reference palette, dark steps, validated against the panel (#161619).
const SERIES: Record<string, string> = { 'No suppressant': '#3987e5', 'CO₂': '#d95926', Helium: '#199e70' }
const FEW = 5 // groups with fewer tests are drawn hollow (same rule as the backend's FEW_TESTS)
const OUTCOME_COLOR: Record<string, string> = { Burned: '#d95926', 'Did not burn': '#3987e5', 'Flames ignited (BRE test day)': '#199e70', 'Outcome not in table': '#737373' }
const SURFACE = '#161619'
// Sequential blue (one hue, light -> dark) for sample thickness; categorical slots 1-4 + neutral for fabric outcomes.
const THICKNESS = ['#b7d3f6', '#86b6ef', '#5598e7', '#3987e5', '#256abf']
const FABRIC: Record<string, { color: string; symbol: string }> = {
  Quenched: { color: '#d95926', symbol: 'circle' }, 'Blow-off': { color: '#c98500', symbol: 'diamond' },
  'No blow-off': { color: '#3987e5', symbol: 'square' }, 'Burned (ending not summarised)': { color: '#199e70', symbol: 'circle' },
  'No ignition': { color: '#737373', symbol: 'x' },
}
const AXIS = { gridcolor: 'rgba(255,255,255,0.08)', zerolinecolor: 'rgba(255,255,255,0.16)', linecolor: 'rgba(255,255,255,0.2)',
  tickfont: { color: '#d4d4d4' } }
const LAYOUT = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#e5e5e5', size: 12 }, uirevision: 'keep',
  hoverlabel: { bgcolor: '#000000', bordercolor: '#404040', font: { color: '#f5f5f5' } } }
const CONFIG = { displayModeBar: false, responsive: true }

type Trace = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

/** First colour of a trace, for its filter button swatch. */
function traceColor(t: Trace): string {
  const c = t.marker?.color ?? t.line?.color
  return Array.isArray(c) ? String(c[0]) : typeof c === 'string' ? c : '#94a3b8'
}

/**
 * A chart whose series can be filtered with buttons above it (in place of Plotly's legend). A switched-off series
 * fades out instead of disappearing, so the axes stay where they are and the chart does not jump.
 */
function FilterPlot({ data, layout, ...rest }: { data: Trace[]; layout: Trace } & Record<string, unknown>) {
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const names = [...new Set(data.filter((t) => t.showlegend !== false && t.name).map((t) => String(t.name)))]
  const filterable = names.length > 1
  const toggle = (name: string) => setHidden((prev) => {
    const next = new Set(prev)
    if (next.has(name)) next.delete(name); else next.add(name)
    return next.size === names.length ? new Set() : next // never leave the chart empty
  })
  const shown = data.map((t) => (filterable && hidden.has(String(t.name)) ? { ...t, opacity: 0.08, hoverinfo: 'skip', hovertemplate: undefined } : t))
  const margin = layout.margin ?? {}
  return <>
    {filterable && <div className="flex flex-wrap items-center gap-1.5 px-1 pb-2" role="group" aria-label="Filter chart series">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Show</span>
      {names.map((name) => {
        const on = !hidden.has(name)
        const color = traceColor(data.find((t) => t.name === name) ?? {})
        return <button key={name} type="button" aria-pressed={on} onClick={() => toggle(name)} title={on ? `Hide ${name}` : `Show ${name}`}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${on ? 'border-slate-500 bg-white/[0.06] text-slate-100 hover:border-orange-300' : 'border-line bg-transparent text-slate-500 line-through hover:text-slate-300'}`}>
          <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color, opacity: on ? 1 : 0.35 }} />{name}
        </button>
      })}
      {hidden.size > 0 && <button type="button" onClick={() => setHidden(new Set())} className="ml-1 text-xs font-semibold text-orange-300 hover:underline">Show all</button>}
    </div>}
    <Plot data={shown} layout={filterable ? { ...layout, showlegend: false, margin: { ...margin, b: Math.min(margin.b ?? 56, 60) } } : layout} {...rest} />
  </>
}

function Sources({ sources }: { sources: EvidenceSource[] }) {
  return <div className="flex flex-wrap gap-1.5">{sources.map((s) => {
    const label = `${s.investigation_id}${s.psi_id ? ` · ${s.psi_id}` : ''}`
    const cls = 'whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-[11px] text-slate-300'
    return s.doi_url
      ? <a key={label} href={s.doi_url} target="_blank" rel="noopener noreferrer" className={`${cls} hover:border-orange-400 hover:text-orange-200`}>{label} ↗</a>
      : <span key={label} className={cls}>{label}</span>
  })}</div>
}

function Limits({ items }: { items: string[] }) {
  return <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
    <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">What this data cannot show</p>
    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-100/90">{items.map((item) => <li key={item}>{item}</li>)}</ul>
  </div>
}

/** A faint orange rule between evidence sections. */
function Divider() {
  return <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-orange-400/35 to-transparent" />
}

function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">{children}</p>
}

function Headline({ children }: { children: React.ReactNode }) {
  return <p className="font-display text-lg font-semibold leading-snug text-white">{children}</p>
}

const END_COLOR: Record<string, string> = { Extinction: '#3987e5', Completion: '#d95926', Disruption: '#94a3b8' }
const END_LABEL: Record<string, string> = { Extinction: 'Flame went out', Completion: 'Burned to the end', Disruption: 'Droplet broke apart' }
const AGENT_SYMBOL: Record<string, string> = { 'No suppressant': 'circle', 'CO₂': 'square', Helium: 'diamond' }

function SuppressionMap({ points }: { points: NonNullable<NonNullable<Evidence['suppression']>['flex_map']> }) {
  const ends = ['Extinction', 'Completion', 'Disruption'].filter((e) => points.some((p) => p.end === e))
  const survived = points.filter((p) => p.end === 'Completion' && p.agent !== 'No suppressant')
  const jitter = (id: string) => ((Array.from(id).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) / 997) - 0.5) * 1.2
  return <div className="space-y-2">
    <Kicker>FLEX suppression map · oxygen vs suppressant</Kicker>
    <Headline>{survived.length > 0
      ? <>Even with suppressant added, <span className="text-orange-300">{survived.length} droplets burned to the end</span>, all at {Math.min(...survived.map((p) => p.o2_pct))}% O₂ or more.</>
      : 'Every droplet with suppressant added went out before burning away.'}</Headline>
    <p className="text-sm leading-relaxed text-slate-300">Each point is one FLEX test: the chamber’s oxygen and how much CO₂ or helium was added. Colour shows how the test ended; the shape shows the suppressant. Orange points are flames the atmosphere did not stop.</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={ends.map((end) => {
          const pts = points.filter((p) => p.end === end)
          return { type: 'scatter', mode: 'markers', name: END_LABEL[end] ?? end, x: pts.map((p) => p.o2_pct + jitter(p.test_id) * 0.3), y: pts.map((p) => p.diluent_pct + jitter(p.test_id + 'y')),
            marker: { size: 9, color: END_COLOR[end], symbol: pts.map((p) => AGENT_SYMBOL[p.agent] ?? 'circle'), line: { color: SURFACE, width: 1.5 } },
            customdata: pts.map((p) => [p.test_id.replace('FLEX-', ''), p.agent, p.fuel, p.o2_pct, p.diluent_pct, p.pressure_kpa != null ? Math.round(p.pressure_kpa) : '—']),
            hovertemplate: `<b>%{customdata[0]}</b> · %{customdata[2]}<br>%{customdata[3]}% O₂ · %{customdata[1]} %{customdata[4]}% · %{customdata[5]} kPa<br>${END_LABEL[end] ?? end}<extra></extra>` }
        })}
        layout={{ ...LAYOUT, autosize: true, height: 340, margin: { l: 64, r: 16, t: 12, b: 56 },
          xaxis: { ...AXIS, title: { text: 'Chamber O₂ (%)', font: { color: '#d4d4d4' } }, ticksuffix: '%' },
          yaxis: { ...AXIS, title: { text: 'CO₂ or helium added (%)', font: { color: '#d4d4d4' } }, ticksuffix: '%', rangemode: 'tozero' } }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Shapes: ● no suppressant, ■ CO₂, ◆ helium. Points are spread slightly so repeated conditions stay visible.</p>
    </div>
  </div>
}

function FlexTrends({ trends }: { trends: NonNullable<NonNullable<Evidence['suppression']>['flex_trends']> }) {
  const agents = ['No suppressant', 'CO₂', 'Helium'].filter((a) => trends.some((t) => t.agent === a))
  const line = (key: 'k_median' | 'fuel_left_median', n: 'n_k' | 'n_left', scale: number, fmt: string, unit: string) => agents.map((agent) => {
    const s = trends.filter((t) => t.agent === agent && t[key] != null).sort((a, b) => a.o2_pct - b.o2_pct)
    return { type: 'scatter', mode: 'lines+markers', name: agent, x: s.map((t) => t.o2_pct), y: s.map((t) => (t[key] as number) * scale),
      line: { color: SERIES[agent], width: 2 },
      marker: { size: 10, color: s.map((t) => (t[n] < FEW ? SURFACE : SERIES[agent])), line: { color: s.map((t) => (t[n] < FEW ? SERIES[agent] : SURFACE)), width: 2 } },
      customdata: s.map((t) => [t[n], t[n] < FEW ? ' · few tests' : '']),
      hovertemplate: `<b>${agent}</b> · ~%{x}% O₂<br>median %{y:${fmt}}${unit}<br>%{customdata[0]} tests%{customdata[1]}<extra></extra>` }
  })
  const at = (agent: string, o2: number) => trends.find((t) => t.agent === agent && t.o2_pct === o2)
  const heK = at('Helium', 16)?.k_median, noneK = at('No suppressant', 16)?.k_median
  const low = at('No suppressant', 16)?.fuel_left_median, high = at('No suppressant', 20)?.fuel_left_median
  return <>
    <div className="space-y-2">
      <Kicker>FLEX · how early the flame went out</Kicker>
      {low != null && high != null && <Headline>Less oxygen puts the flame out sooner: at ~16% O₂ about <span className="text-sky-300">{Math.round(low * 100)}% of the droplet</span> was still left when the flame died, at ~20% only <span className="text-orange-300">{Math.round(high * 100)}%</span>.</Headline>}
      <p className="text-sm leading-relaxed text-slate-300">Median share of the droplet’s fuel left unburned when the flame went out, (extinction diameter ÷ starting diameter)³. More fuel left means the atmosphere stopped the flame earlier.</p>
      <div className="rounded-xl border border-line/70 bg-black/10 p-2">
        <FilterPlot data={line('fuel_left_median', 'n_left', 100, '.0f', '% of fuel left')}
          layout={{ ...LAYOUT, autosize: true, height: 300, margin: { l: 64, r: 16, t: 12, b: 56 },
            xaxis: { ...AXIS, title: { text: 'Ambient O₂ (%, grouped)', font: { color: '#d4d4d4' } }, ticksuffix: '%' },
            yaxis: { ...AXIS, title: { text: 'Fuel left when flame went out', font: { color: '#d4d4d4' } }, range: [0, 105], ticksuffix: '%' } }}
          config={CONFIG} style={{ width: '100%' }} useResizeHandler />
        <p className="px-2 pb-1 text-xs text-slate-400">Filled markers: {FEW} or more tests. Hollow: fewer, not a reliable trend.</p>
      </div>
    </div>
    <Divider />
    <div className="space-y-2">
      <Kicker>FLEX · burning rate with each suppressant</Kicker>
      {heK != null && noneK != null && <Headline>Helium made droplets <span className="text-amber-300">burn faster</span> (K ≈ {heK} vs {noneK} mm²/s at ~16% O₂) even though it helps put flames out; CO₂ slowed burning slightly.</Headline>}
      <p className="text-sm leading-relaxed text-slate-300">Median burning-rate constant K: how fast the droplet’s surface area shrinks. Helium conducts heat well, so it speeds burning while diluting the oxygen; CO₂ dilutes and absorbs heat.</p>
      <div className="rounded-xl border border-line/70 bg-black/10 p-2">
        <FilterPlot data={line('k_median', 'n_k', 1, '.2f', ' mm²/s')}
          layout={{ ...LAYOUT, autosize: true, height: 300, margin: { l: 64, r: 16, t: 12, b: 56 },
            xaxis: { ...AXIS, title: { text: 'Ambient O₂ (%, grouped)', font: { color: '#d4d4d4' } }, ticksuffix: '%' },
            yaxis: { ...AXIS, title: { text: 'Burning rate K (mm²/s)', font: { color: '#d4d4d4' } }, rangemode: 'tozero' } }}
          config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      </div>
      <p className="text-sm text-slate-300"><span className="font-semibold text-slate-100">Why it matters: </span>A suppressant can stop a flame and still make it burn harder until it does. Helium-rich atmospheres or extinguishers need checking for faster burning, not only for whether flames go out.</p>
    </div>
  </>
}

function Suppression({ data }: { data: NonNullable<Evidence['suppression']> }) {
  const [table, setTable] = useState(false)
  const points = data.flex_extinction_by_oxygen
  const agents = ['No suppressant', 'CO₂', 'Helium'].filter((a) => points.some((p) => p.agent === a))
  const solid = (p: (typeof points)[number]) => !p.few_tests
  const co2Low = points.filter((p) => p.agent === 'CO₂' && solid(p)).sort((a, b) => a.o2_pct - b.o2_pct)[0]
  const noneHigh = points.filter((p) => p.agent === 'No suppressant').sort((a, b) => b.o2_pct - a.o2_pct)[0]
  return <div className="space-y-6">
    <section className="space-y-3">
    <Kicker>FLEX · burning droplets with CO₂ and helium added</Kicker>
    {co2Low && noneHigh && <Headline>
      With CO₂ added, <span className="text-sky-300">{co2Low.n_extinguished} of {co2Low.n_known}</span> FLEX flames at ~{co2Low.o2_pct}% O₂ went out; with no suppressant at ~{noneHigh.o2_pct}% O₂, only <span className="text-orange-300">{noneHigh.n_extinguished} of {noneHigh.n_known}</span> did.
    </Headline>}
    <p className="text-sm leading-relaxed text-slate-300">{data.reading}</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={agents.map((agent) => {
          const series = points.filter((p) => p.agent === agent).sort((a, b) => a.o2_pct - b.o2_pct)
          return {
            type: 'scatter', mode: 'lines+markers', name: agent, x: series.map((p) => p.o2_pct), y: series.map((p) => p.share * 100),
            line: { color: SERIES[agent], width: 2 },
            marker: { size: 10, color: series.map((p) => (p.few_tests ? SURFACE : SERIES[agent])),
              line: { color: series.map((p) => (p.few_tests ? SERIES[agent] : SURFACE)), width: 2 } },
            customdata: series.map((p) => [p.n_extinguished, p.n_known, p.few_tests ? ' · few tests' : '']),
            hovertemplate: `<b>${agent}</b> · ~%{x}% O₂<br>%{customdata[0]} of %{customdata[1]} went out (%{y:.0f}%)%{customdata[2]}<extra></extra>`,
          }
        })}
        layout={{ ...LAYOUT, autosize: true, height: 340, margin: { l: 56, r: 16, t: 12, b: 52 },
          legend: { orientation: 'h', y: 1.12, x: 0, font: { color: '#e5e5e5' } },
          xaxis: { ...AXIS, title: { text: 'Ambient O₂ (%, grouped)', font: { color: '#d4d4d4' } }, ticksuffix: '%' },
          yaxis: { ...AXIS, title: { text: 'Flames that went out', font: { color: '#d4d4d4' } }, range: [0, 105], ticksuffix: '%' } }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Filled markers: 5 or more tests. Hollow markers: fewer than 5 tests, not a reliable trend.</p>
    </div>
    <button type="button" onClick={() => setTable(!table)} aria-expanded={table} className="text-sm font-semibold text-orange-300 hover:underline">{table ? 'Hide' : 'Show'} data table</button>
    {table && <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-left text-sm">
      <thead><tr className="border-b border-line text-slate-300"><th className="p-2">Suppressant</th><th className="p-2">O₂ group</th><th className="p-2">Went out</th><th className="p-2">Share</th></tr></thead>
      <tbody>{points.map((p) => <tr key={`${p.agent}-${p.o2_pct}`} className="border-b border-line/50">
        <td className="p-2 text-slate-100">{p.agent}</td><td className="p-2 tabular-nums">~{p.o2_pct}%</td>
        <td className="p-2 tabular-nums">{p.n_extinguished} / {p.n_known}</td>
        <td className="p-2 tabular-nums">{Math.round(p.share * 100)}%{p.few_tests ? ' (few tests)' : ''}</td></tr>)}</tbody>
    </table></div>}
    </section>
    {data.flex_map && data.flex_map.length > 0 && <><Divider /><SuppressionMap points={data.flex_map} /></>}
    {data.flex_trends && data.flex_trends.length > 0 && <><Divider /><FlexTrends trends={data.flex_trends} /></>}
    <Divider />
    <p className="rounded-lg border-l-[3px] border-l-sky-400 bg-sky-400/[0.05] px-3 py-2 text-sm text-slate-300">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-widest text-sky-300">Supporting</span> ACME CFI-G gas flames in {data.cfig_self_extinguished.o2_pct_range.map((v) => Math.round(v)).join('–')}% ambient O₂ self-extinguished in <span className="font-medium text-slate-100">{data.cfig_self_extinguished.n_yes} of {data.cfig_self_extinguished.tests}</span> tests with a recorded ending.
    </p>
    <Divider />
    <section className="space-y-3">
      <Limits items={data.limits} />
      <Sources sources={data.sources} />
    </section>
  </div>
}

// Microgravity vs 1 g markers in the 0 g / 1 g bounds chart.
const UG_COLOR = '#3987e5'
const ONE_G_COLOR = '#d95926'

function GravityBounds({ data }: { data: NonNullable<NonNullable<Evidence['prevention']>['gravity_bounds']> }) {
  const [table, setTable] = useState(false)
  const pairs = data.pairs.filter((p) => p.ug_burned_pct != null && p.one_g_burned_pct != null)
  if (!pairs.length) return null
  const name = (p: (typeof pairs)[number]) => `${({ sibal: 'SIBAL fabric', pmma: 'PMMA', silicone: 'Silicone' } as Record<string, string>)[p.material] ?? p.material}${p.thickness_mm != null ? ` ${p.thickness_mm} mm` : ''} · ${p.flow_direction ?? ''} (${p.test_id.replace('Saffire-II-', '')})`
  const rows = pairs.map(name)
  const ug = pairs.map((p) => p.ug_burned_pct as number)
  const oneG = pairs.map((p) => p.one_g_burned_pct as number)
  const gap = (i: number) => Math.round(oneG[i] - ug[i])
  return <div className="space-y-2">
    <Kicker>Between 0 g and 1 g · bounds for the Moon and Mars (Saffire-II)</Kicker>
    <Headline>
      Every sample burned at least as far on <span className="text-orange-300">Earth</span> as in <span className="text-sky-300">orbit</span>, so a Moon or Mars result likely falls between the two.
    </Headline>
    <p className="text-sm text-slate-300">{data.reading} Each row is one sample: the blue dot is how much burned in microgravity, the orange diamond how much burned in 1 g. The shaded bar between them is where a Moon (0.17 g) or Mars (0.38 g) result would fall if gravity’s effect is steady between the two, which is an assumption: PSI has no partial-gravity burns to check it.</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={[
          { type: 'bar', orientation: 'h', name: 'Moon / Mars likely within (assumed)', y: rows, width: 0.36,
            base: pairs.map((_, i) => Math.min(ug[i], oneG[i])), x: pairs.map((_, i) => Math.max(Math.abs(oneG[i] - ug[i]), 0.6)),
            marker: { color: 'rgba(251,191,36,0.32)' }, customdata: pairs.map((_, i) => [Math.min(ug[i], oneG[i]), Math.max(ug[i], oneG[i])]),
            hovertemplate: '<b>%{y}</b><br>Moon / Mars likely between %{customdata[0]:.0f}% and %{customdata[1]:.0f}% burned (assumed)<extra></extra>' },
          { type: 'scatter', mode: 'markers', name: 'Microgravity (Cygnus)', x: ug, y: rows,
            marker: { size: 15, color: UG_COLOR, line: { color: SURFACE, width: 2 } },
            customdata: pairs.map((p) => [p.ug_burn_as_reported ?? '—']),
            hovertemplate: '<b>%{y}</b><br>Microgravity: %{x:.0f}% burned<br>Table: %{customdata[0]}<extra></extra>' },
          { type: 'scatter', mode: 'markers', name: '1 g (Earth)', x: oneG, y: rows,
            marker: { size: 11, symbol: 'diamond', color: ONE_G_COLOR, line: { color: SURFACE, width: 2 } },
            customdata: pairs.map((p) => [p.one_g_burn_as_reported ?? '—', p.one_g_spread_as_reported ?? '—']),
            hovertemplate: '<b>%{y}</b><br>1 g: %{x:.0f}% burned<br>Table: %{customdata[0]} · spread %{customdata[1]}<extra></extra>' },
        ]}
        layout={{ ...LAYOUT, autosize: true, height: 110 + pairs.length * 40, margin: { l: 250, r: 70, t: 16, b: 96 },
          legend: { orientation: 'h', y: -60 / (110 + pairs.length * 40) - 0.08, x: 0, font: { color: '#e5e5e5' } },
          xaxis: { ...AXIS, range: [-4, 104], ticksuffix: '%', title: { text: 'Share of the 29 cm sample that burned', font: { color: '#d4d4d4' } }, zeroline: false },
          yaxis: { ...AXIS, type: 'category', categoryarray: rows, autorange: 'reversed', showgrid: false, zeroline: false },
          barmode: 'overlay',
          annotations: pairs.map((_, i) => ({ x: 104, y: rows[i], xref: 'x', yref: 'y', xanchor: 'left', showarrow: false,
            text: gap(i) === 0 ? 'same' : `${gap(i) > 0 ? '+' : ''}${gap(i)} pts`, font: { color: gap(i) === 0 ? '#94a3b8' : '#fcd34d', size: 11 } })) }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Right column: how much more of the sample burned in 1 g than in microgravity (percentage points).</p>
    </div>
    <button type="button" onClick={() => setTable(!table)} aria-expanded={table} className="text-sm font-semibold text-orange-300 hover:underline">{table ? 'Hide' : 'Show'} data table</button>
    {table && <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
      <thead><tr className="border-b border-line text-slate-300"><th className="p-2">Sample</th><th className="p-2">µg burn length</th><th className="p-2">1 g burn length</th><th className="p-2">1 g spread</th></tr></thead>
      <tbody>{data.pairs.map((p) => <tr key={p.test_id} className="border-b border-line/50">
        <td className="p-2 text-slate-100">{p.test_id.replace('Saffire-II-', '')} · {p.material}</td>
        <td className="p-2">{p.ug_burn_as_reported ?? '—'}</td><td className="p-2">{p.one_g_burn_as_reported ?? '—'}</td>
        <td className="p-2">{p.one_g_spread_as_reported ?? '—'}</td></tr>)}</tbody>
    </table></div>}
    <Limits items={data.limits} />
    <Sources sources={data.sources} />
  </div>
}

const LIMIT_GROUPS: { label: string; match: (inv: string) => boolean }[] = [
  { label: 'Solid materials', match: (i) => i.startsWith('BASS') || i.startsWith('Saffire') },
  { label: 'Material emulator (gas burner)', match: (i) => i === 'ACME-BRE' },
  { label: 'Fuel droplets', match: (i) => i === 'FLEX' },
  { label: 'Gas flames', match: (i) => i === 'ACME-CFI-G' },
]

// Display names for materials and fuels as written in the PSI tables.
const MATERIAL_NAMES: Record<string, string> = { pmma: 'PMMA', sibal: 'SIBAL fabric', nomex: 'Nomex', silicone: 'Silicone' }
const materialName = (s: string) => s.split(/(\s+|&)/).map((w) => MATERIAL_NAMES[w.toLowerCase()] ?? (/^[a-z]/.test(w) && w.length > 2 && !['gas', 'burner)', 'flame', 'droplet'].includes(w) ? w[0].toUpperCase() + w.slice(1) : w)).join('')

/** "Show all N rows" toggle under a table that starts with a short preview. */
function MoreRows({ open, total, shown, onToggle }: { open: boolean; total: number; shown: number; onToggle: () => void }) {
  if (total <= shown) return null
  return <button type="button" onClick={onToggle} aria-expanded={open}
    className="w-full border-t border-line/60 px-2 py-2 text-center text-sm font-semibold text-orange-300 hover:bg-white/[0.03] hover:text-orange-200">
    {open ? 'Show fewer rows ▴' : `Show all ${total} rows ▾`}
  </button>
}

const LIMIT_PREVIEW_PER_GROUP = 2
const SAFFIRE_PREVIEW = 4

function SaffireTable({ tests }: { tests: NonNullable<Evidence['prevention']>['saffire_tests'] }) {
  const [all, setAll] = useState(false)
  if (!tests.length) return null
  const rows = all ? tests : tests.slice(0, SAFFIRE_PREVIEW)
  return <section className="space-y-2">
    <Kicker>Saffire spacecraft-scale tests</Kicker>
    <div className="overflow-x-auto rounded-xl border border-line/70">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead><tr className="border-b border-line text-slate-300"><th className="p-2">Test</th><th className="p-2">Material</th><th className="p-2">Thickness</th><th className="p-2">Airflow</th><th className="p-2">O₂</th><th className="p-2">Burned?</th><th className="p-2">Spread rate</th></tr></thead>
        <tbody>{rows.map((t) => <tr key={t.test_id} className="border-b border-line/50">
          <td className="p-2 text-slate-100">{t.test_id}</td><td className="p-2">{t.material}</td>
          <td className="p-2 tabular-nums">{t.thickness_mm != null ? `${t.thickness_mm} mm` : '—'}</td>
          <td className="p-2 tabular-nums">{t.flow_cm_s != null ? `${t.flow_cm_s} cm/s ${t.flow_direction ?? ''}` : '—'}</td>
          <td className="p-2 tabular-nums">{t.o2_pct != null ? `${t.o2_pct.toFixed(1)}%` : '—'}</td>
          <td className={`p-2 font-medium ${t.burned == null ? 'text-slate-400' : t.burned ? 'text-orange-300' : 'text-sky-300'}`}>{t.burned == null ? 'Not recorded' : t.burned ? 'Yes' : 'No'}</td>
          <td className="p-2 tabular-nums">{t.spread_rate_mm_s != null ? `${t.spread_rate_mm_s} mm/s` : '—'}</td></tr>)}</tbody>
      </table>
      <MoreRows open={all} total={tests.length} shown={SAFFIRE_PREVIEW} onToggle={() => setAll(!all)} />
    </div>
  </section>
}

function FlammabilityLimits({ data }: { data: NonNullable<NonNullable<Evidence['prevention']>['flammability_limits']> }) {
  const [all, setAll] = useState(false)
  let previewTotal = 0
  return <div className="space-y-2">
    <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">Observed flammability limits</p>
    {data.headline?.gas_kept_o2_pct && data.headline.quench_flow_cm_s && <Headline>
      Gas flames needed at least {data.headline.gas_kept_o2_pct.join('–')}% O₂ to keep burning, while SIBAL fabric went out when the airflow dropped to {data.headline.quench_flow_cm_s.map((v) => Math.round(v * 10) / 10).join('–')} cm/s.
    </Headline>}
    <p className="text-sm text-slate-300">{data.reading}</p>
    <div className="overflow-x-auto rounded-xl border border-line/70">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b border-line text-slate-300"><th className="p-2">Experiment</th><th className="p-2">Material / fuel</th><th className="p-2">Tested</th><th className="p-2">What was observed</th><th className="p-2">Limit</th><th className="p-2 text-right">Tests</th></tr></thead>
        {LIMIT_GROUPS.map((group) => {
          const groupRows = data.rows.filter((r) => group.match(r.investigation_id))
          if (!groupRows.length) return null
          const rows = all ? groupRows : groupRows.slice(0, LIMIT_PREVIEW_PER_GROUP)
          previewTotal += rows.length
          return <tbody key={group.label}>
            <tr><th colSpan={6} className="bg-white/[0.03] px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">{group.label}</th></tr>
            {rows.map((r, i) => <tr key={`${r.experiment}-${r.subject}-${r.condition}-${i}`} className="border-b border-line/40 align-top">
              <td className="p-2 text-slate-300">{r.experiment}</td>
              <td className="p-2 text-slate-100">{materialName(r.subject)}</td>
              <td className="p-2 text-slate-300">{r.condition}</td>
              <td className="p-2 text-slate-200">{r.observed}</td>
              <td className="p-2"><span className="whitespace-nowrap rounded-full bg-orange-500/10 px-2 py-0.5 text-xs text-orange-200">{r.kind}</span></td>
              <td className="p-2 text-right tabular-nums text-slate-300">{r.n_tests}</td>
            </tr>)}
          </tbody>
        })}
      </table>
      <MoreRows open={all} total={data.rows.length} shown={all ? 0 : previewTotal} onToggle={() => setAll(!all)} />
    </div>
    <Limits items={data.limits} />
    <Sources sources={data.sources} />
  </div>
}

function EfieldEvidence({ data }: { data: NonNullable<NonNullable<Evidence['prevention']>['efield']> }) {
  const v = data.buoyant_velocity
  return <div className="space-y-2">
    <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">Partial gravity without a Moon flight · ACME E-FIELD</p>
    <Headline>An electric field gives a flame a flow of about {data.ion_wind_m_s} m/s, the same order as the buoyancy that Moon or Mars gravity would add.</Headline>
    <p className="text-sm text-slate-300">{data.reading} On the ISS, E-FIELD ran {data.test_days} test days and ignited {data.flames_ignited} {data.fuels.join(' and ')} flames.</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={v.map((x) => ({ type: 'bar', orientation: 'h', name: `${x.label} · ${x.gravity_g} g`, y: [`${x.label} · ${x.gravity_g} g`], x: [x.velocity_m_s],
          marker: { color: x.gravity_g === 0 ? '#64748b' : x.gravity_g === 1 ? '#d95926' : '#3987e5' },
          text: [`${x.velocity_m_s.toFixed(2)} m/s`], textposition: 'outside', textfont: { color: '#e2e8f0' },
          hovertemplate: '%{y}: about %{x:.2f} m/s buoyant flow (scaled estimate)<extra></extra>' }))}
        layout={{ ...LAYOUT, autosize: true, height: 290, margin: { l: 150, r: 40, t: 28, b: 90 }, barmode: 'overlay',
          legend: { orientation: 'h', y: -0.3, x: 0, font: { color: '#e5e5e5' } },
          xaxis: { ...AXIS, title: { text: 'Flow past a ~1 cm flame (m/s)', font: { color: '#cbd5e1' } }, range: [0, 1.25] },
          yaxis: { ...AXIS, autorange: 'reversed', showgrid: false },
          shapes: [{ type: 'rect', xref: 'x', yref: 'paper', x0: 0, x1: data.ion_wind_m_s, y0: 0, y1: 1, fillcolor: 'rgba(201,133,0,0.10)', line: { width: 0 } },
            { type: 'line', xref: 'x', yref: 'paper', x0: data.ion_wind_m_s, x1: data.ion_wind_m_s, y0: 0, y1: 1, line: { color: '#c98500', width: 1.5, dash: 'dot' } }],
          annotations: [{ x: data.ion_wind_m_s / 2, y: 1.02, xref: 'x', yref: 'paper', yanchor: 'bottom', showarrow: false,
            text: `E-FIELD ion wind: adjustable up to ~${data.ion_wind_m_s} m/s`, font: { color: '#fcd34d', size: 11 } }] }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
    </div>
    <p className="text-sm text-slate-300"><span className="font-semibold text-slate-100">Electric-field effects on flames listed by the E-FIELD team: </span>{data.effects.join('; ').toLowerCase()}.</p>
    <Limits items={data.limits} />
    <div className="flex flex-wrap gap-1.5">{data.documents.map((d) => <a key={d.url} href={d.url} target="_blank" rel="noopener noreferrer"
      className="whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-400 hover:text-orange-200">{d.label} ↗</a>)}</div>
  </div>
}

function BreEvidence({ data }: { data: NonNullable<NonNullable<Evidence['prevention']>['bre']> }) {
  const lv = data.o2_levels
  return <div className="space-y-2">
    <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">Material properties in still air · ACME BRE</p>
    <Headline>In still air, emulated cabin materials kept burning at elevated oxygen, while flames at 21% O₂ went out on their own.</Headline>
    <p className="text-sm text-slate-300">{data.reading}</p>
    <p className="text-sm text-slate-300">
      On the ISS, BRE ran {data.test_days} test days with {data.fuels.join(' and ')} on {data.burner_diameters_mm.join(' and ')} mm burners
      ({data.fuel_percent_in_bottle.map((p) => `${p}%`).join(' or ')} fuel in the bottle) and ignited {data.flames_ignited} flames.
      {data.days_only_21 > 0 && ` The ${data.days_only_21 === 1 ? 'one day' : `${data.days_only_21} days`} run only at 21% O₂ ignited ${data.flames_only_21} flame${data.flames_only_21 === 1 ? '' : 's'}; the ${data.days_elevated} days that included 26.5% O₂ or more ignited ${data.flames_elevated}.`}
    </p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={([['Earth air (21%)', '#64748b', (o: number) => o <= 21], ['Enriched (22–29%)', '#3987e5', (o: number) => o > 21 && o < 30],
          ['Moon band and above (≥30%)', '#c98500', (o: number) => o >= 30]] as [string, string, (o: number) => boolean][]).map(([name, color, keep]) => {
          const pts = lv.filter((l) => keep(l.o2_pct))
          return { type: 'bar', name, x: pts.map((l) => l.o2_pct), y: pts.map((l) => l.test_days), width: pts.map(() => 1.6),
            marker: { color, line: { color: SURFACE, width: 2 } },
            text: pts.map((l) => String(l.test_days)), textposition: 'outside', textfont: { color: '#e2e8f0' },
            hovertemplate: '%{x}% O₂: used on %{y} test days<extra></extra>' }
        })}
        layout={{ ...LAYOUT, autosize: true, height: 300, margin: { l: 56, r: 16, t: 28, b: 96 }, barmode: 'overlay',
          legend: { orientation: 'h', y: -0.36, x: 0, font: { color: '#e5e5e5' } },
          xaxis: { ...AXIS, title: { text: 'Ambient O₂ (%)', font: { color: '#cbd5e1' } }, range: [18, 43], ticksuffix: '%', tickvals: lv.map((l) => l.o2_pct) },
          yaxis: { ...AXIS, title: { text: 'Test days using this O₂ level', font: { color: '#cbd5e1' } }, rangemode: 'tozero' },
          shapes: [{ type: 'rect', xref: 'x', yref: 'paper', x0: 30, x1: 34, y0: 0, y1: 1, fillcolor: 'rgba(251,191,36,0.10)', line: { width: 0 } }],
          annotations: [{ x: 32, y: 1.02, xref: 'x', yref: 'paper', yanchor: 'bottom', showarrow: false, text: 'Moon base band 30–34%', font: { color: '#fcd34d', size: 11 } }] }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm">
      <thead><tr className="text-left text-xs text-slate-400"><th className="p-2">Material property emulated</th><th className="p-2">How BRE sets or measures it</th></tr></thead>
      <tbody>{data.properties.map((p) => <tr key={p.property} className="border-t border-line align-top">
        <td className="p-2 font-medium text-slate-200">{p.property}</td><td className="p-2 text-slate-300">{p.role}</td></tr>)}</tbody>
    </table></div>
    <p className="text-sm text-slate-300"><span className="font-semibold text-slate-100">Why it matters: </span>{data.implication}</p>
    <Limits items={data.limits} />
    <div className="flex flex-wrap gap-1.5">{data.documents.map((d) => <a key={d.url} href={d.url} target="_blank" rel="noopener noreferrer"
      className="whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-400 hover:text-orange-200">{d.label} ↗</a>)}</div>
  </div>
}

function Prevention({ data }: { data: NonNullable<Evidence['prevention']> }) {
  const rows = ['BASS-II', 'Saffire-I', 'Saffire-II', 'ACME-BRE']
  const outcomes = ['Burned', 'Did not burn', 'Flames ignited (BRE test day)', 'Outcome not in table'].filter((o) => data.solid_tests_by_oxygen.some((p) => p.outcome === o))
  // Deterministic jitter so dots in a row don't sit on top of each other.
  const jitter = (id: string) => ((Array.from(id).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) / 997) - 0.5) * 0.5
  return <div className="space-y-6">
    <section className="space-y-3">
    <Kicker>Solid materials vs oxygen · BASS-II, Saffire, BRE</Kicker>
    {data.max_solid_o2_pct != null && <Headline>
      Every loaded solid-material test ran at or below <span className="text-sky-300">{data.max_solid_o2_pct}% O₂</span>. No cabin material in PSI was tested in the <span className="text-amber-300">30–34% O₂</span> band expected for a Moon base.
    </Headline>}
    <p className="text-sm leading-relaxed text-slate-300">{data.reading}</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={outcomes.map((outcome) => {
          const pts = data.solid_tests_by_oxygen.filter((p) => p.outcome === outcome)
          return { type: 'scatter', mode: 'markers', name: outcome, x: pts.map((p) => p.o2_pct),
            y: pts.map((p) => rows.indexOf(p.investigation_id) + jitter(p.test_id)),
            marker: { size: 9, color: OUTCOME_COLOR[outcome], line: { color: SURFACE, width: 2 } },
            customdata: pts.map((p) => [p.test_id, p.material]),
            hovertemplate: `<b>%{customdata[0]}</b><br>%{customdata[1]} · %{x:.1f}% O₂<br>${outcome}<extra></extra>` }
        })}
        layout={{ ...LAYOUT, autosize: true, height: 330, margin: { l: 80, r: 16, t: 24, b: 92 },
          legend: { orientation: 'h', y: -0.32, x: 0, font: { color: '#e5e5e5' } },
          xaxis: { ...AXIS, title: { text: 'Measured ambient O₂ (%)', font: { color: '#d4d4d4' } }, range: [12, 42], ticksuffix: '%' },
          yaxis: { ...AXIS, tickmode: 'array', tickvals: rows.map((_, i) => i), ticktext: rows, range: [-0.6, rows.length - 0.4], zeroline: false },
          shapes: [
            { type: 'rect', xref: 'x', yref: 'paper', x0: 30, x1: 34, y0: 0, y1: 1, fillcolor: 'rgba(251,191,36,0.16)', line: { width: 0 } },
            { type: 'rect', xref: 'x', yref: 'paper', x0: 34, x1: 42, y0: 0, y1: 1, fillcolor: 'rgba(251,191,36,0.05)', line: { width: 0 } },
            { type: 'line', xref: 'x', yref: 'paper', x0: 21, x1: 21, y0: 0, y1: 1, line: { color: '#a3a3a3', width: 1, dash: 'dot' } },
            { type: 'line', xref: 'x', yref: 'paper', x0: 30, x1: 30, y0: 0, y1: 1, line: { color: '#fbbf24', width: 1, dash: 'dot' } },
          ],
          annotations: [
            { x: 21, y: 1, xref: 'x', yref: 'paper', yanchor: 'bottom', text: 'ISS 21%', showarrow: false, font: { color: '#d4d4d4', size: 11 } },
            { x: 36, y: 0.38, xref: 'x', yref: 'paper', text: 'Moon band 30–34%<br>no cabin-material tests<br>(BRE only emulates)', showarrow: false, font: { color: '#fcd34d', size: 11 } },
          ] }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
    </div>
    {data.bre_o2_pct_range && <p className="rounded-lg border-l-[3px] border-l-emerald-400 bg-emerald-400/[0.05] px-3 py-2 text-sm text-slate-300">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-widest text-emerald-300">Emulated materials</span> ACME BRE, which uses a gas-fed burner to emulate burning materials, ignited {data.bre_flames_ignited} flames over {data.bre_days} test days at listed ambient O₂ levels of {data.bre_o2_pct_range[0]}–{data.bre_o2_pct_range[1]}%. These are test-day summaries, not individual material tests.
    </p>}
    {data.gas_flame_o2_pct_range && <p className="rounded-lg border-l-[3px] border-l-sky-400 bg-sky-400/[0.05] px-3 py-2 text-sm text-slate-300">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-widest text-sky-300">Supporting</span> ACME CFI-G gas flames reached {data.gas_flame_o2_pct_range.map((v) => Math.round(v)).join('–')}% ambient O₂, but they burned fuel gases, not cabin materials.
    </p>}
    </section>
    {data.bass2_spread_vs_flow.length > 0 && <><Divider /><section className="space-y-2">
      <Kicker>BASS-II · flame spread vs airflow (PMMA sheets, opposed flow)</Kicker>
      <p className="text-sm text-slate-300">Each point is one airflow step of a test; lines join the steps of the same test. <span className="font-medium text-slate-100">Thinner sheets spread faster.</span></p>
      <div className="rounded-xl border border-line/70 bg-black/10 p-2">
        <FilterPlot
          data={[1, 2, 3, 4, 5].map((mm, i) => {
            const tests = [...new Set(data.bass2_spread_vs_flow.filter((p) => p.thickness_mm === mm).map((p) => p.test_id))]
            const xs: (number | null)[] = [], ys: (number | null)[] = [], text: (string | null)[] = []
            tests.forEach((id) => {
              data.bass2_spread_vs_flow.filter((p) => p.test_id === id).sort((a, b) => a.flow_cm_s - b.flow_cm_s)
                .forEach((p) => { xs.push(p.flow_cm_s); ys.push(p.spread_rate_mm_s); text.push(`${p.test_id.replace('BASS-II-', '')} · ${p.o2_pct?.toFixed(1)}% O₂`) })
              xs.push(null); ys.push(null); text.push(null)
            })
            return { type: 'scatter', mode: 'lines+markers', name: `${mm} mm thick`, x: xs, y: ys, text, connectgaps: false,
              line: { color: THICKNESS[i], width: 1.5 }, marker: { size: 8, color: THICKNESS[i], line: { color: SURFACE, width: 2 } },
              hovertemplate: `<b>%{text}</b><br>${mm} mm · %{x} cm/s → %{y:.3f} mm/s<extra></extra>` }
          })}
          layout={{ ...LAYOUT, autosize: true, height: 300, margin: { l: 64, r: 16, t: 12, b: 88 },
            legend: { orientation: 'h', y: -0.32, x: 0, font: { color: '#e5e5e5' } },
            xaxis: { ...AXIS, title: { text: 'Opposed airflow (cm/s)', font: { color: '#d4d4d4' } } },
            yaxis: { ...AXIS, title: { text: 'Spread rate (mm/s)', font: { color: '#d4d4d4' } }, rangemode: 'tozero' } }}
          config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      </div>
    </section></>}

    {data.bass2_fabric_outcomes.length > 0 && <><Divider /><section className="space-y-2">
      <Kicker>BASS-II · SIBAL fabric outcome vs O₂ and airflow (concurrent flow)</Kicker>
      <p className="text-sm text-slate-300">Airflow is the last setting of each test (crews slowed or raised it to find quenching and blow-off). <span className="font-medium text-slate-100">All tests were at 16–21% O₂, below Earth air.</span></p>
      <div className="rounded-xl border border-line/70 bg-black/10 p-2">
        <FilterPlot
          data={Object.entries(FABRIC).filter(([o]) => data.bass2_fabric_outcomes.some((f) => f.outcome === o)).map(([outcome, style]) => {
            const pts = data.bass2_fabric_outcomes.filter((f) => f.outcome === outcome && f.o2_pct != null && f.flow_end_cm_s != null)
            return { type: 'scatter', mode: 'markers', name: outcome, x: pts.map((f) => f.o2_pct), y: pts.map((f) => f.flow_end_cm_s),
              customdata: pts.map((f) => [f.test_id.replace('BASS-II-', ''), f.flow_start_cm_s, f.result_as_reported ?? '—']),
              marker: { size: 11, color: style.color, symbol: style.symbol, line: { color: SURFACE, width: 2 } },
              hovertemplate: `<b>%{customdata[0]}</b> · %{x:.1f}% O₂<br>airflow %{customdata[1]} → %{y} cm/s<br>${outcome} (report: %{customdata[2]})<extra></extra>` }
          })}
          layout={{ ...LAYOUT, autosize: true, height: 300, margin: { l: 64, r: 16, t: 12, b: 88 },
            legend: { orientation: 'h', y: -0.32, x: 0, font: { color: '#e5e5e5' } },
            xaxis: { ...AXIS, title: { text: 'Measured ambient O₂ (%)', font: { color: '#d4d4d4' } }, ticksuffix: '%' },
            yaxis: { ...AXIS, title: { text: 'Final airflow (cm/s)', font: { color: '#d4d4d4' } }, rangemode: 'tozero' } }}
          config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      </div>
      <p className="text-xs text-slate-400">Source: {data.bass2_report}.</p>
    </section></>}

    <Divider />
    <SaffireTable tests={data.saffire_tests} />
    <section className="space-y-3">
      <Limits items={data.limits} />
      <Sources sources={data.sources} />
    </section>
    {data.flammability_limits && <><Divider /><FlammabilityLimits data={data.flammability_limits} /></>}
    {data.gravity_bounds && <><Divider /><GravityBounds data={data.gravity_bounds} /></>}
    {data.bre && 'test_days' in data.bre && <><Divider /><BreEvidence data={data.bre} /></>}
    {data.efield && <><Divider /><EfieldEvidence data={data.efield} /></>}
  </div>
}

const SAME_FINDINGS = [
  'Arithmetic mean smoke-particle diameters were all in the 100–200 nm range.',
  'Silicone rubber: mean diameter 227 nm, yet almost half the particle mass was in particles larger than 1000 nm.',
  'Teflon smoke was mostly particles smaller than 1 micron; for most materials, much of the mass was above 1 micron.',
  'All samples produced many sub-micron particles, which ionization detectors sense better; light-scattering detectors would still work in most cases.',
]

const AGE_COLOR: Record<string, string> = { Unaged: '#3987e5', 'Aged 720 s': '#d95926' }

function ParticleSizes({ data }: { data: NonNullable<NonNullable<Evidence['detection']>['particle_sizes']> }) {
  const [table, setTable] = useState(false)
  const samer = data.rows.filter((r) => r.study === 'SAME-R' && r.avg_mass_diameter_um != null)
  const materials = [...new Set(samer.map((r) => r.material))]
    .sort((a, b) => (samer.find((r) => r.material === a && r.state === 'Unaged')?.avg_mass_diameter_um ?? 0)
      - (samer.find((r) => r.material === b && r.state === 'Unaged')?.avg_mass_diameter_um ?? 0))
  const val = (m: string, st: string) => samer.find((r) => r.material === m && r.state === st)?.avg_mass_diameter_um ?? null
  return <div className="space-y-2">
    <Kicker>Smoke particle size by material (SAME-R)</Kicker>
    <Headline>Teflon and Kapton smoke is the smallest; aging for 12 minutes makes most smoke particles grow substantially.</Headline>
    <p className="text-sm text-slate-300">{data.reading} Size is the diameter of average mass, the size that matters for light-scattering detectors.</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={[
          { type: 'scatter', mode: 'lines', showlegend: false, hoverinfo: 'skip',
            x: materials.flatMap((m) => [val(m, 'Unaged'), val(m, 'Aged 720 s'), null]), y: materials.flatMap((m) => [m, m, null]),
            line: { color: 'rgba(148,163,184,0.5)', width: 2 } },
          ...(['Unaged', 'Aged 720 s'] as const).map((st) => {
            const rows = materials.map((m) => samer.find((r) => r.material === m && r.state === st)).filter(Boolean) as typeof samer
            return { type: 'scatter', mode: 'markers', name: st === 'Unaged' ? 'Fresh smoke' : 'Aged 720 s', x: rows.map((r) => r.avg_mass_diameter_um), y: rows.map((r) => r.material),
              marker: { size: 13, color: AGE_COLOR[st], line: { color: SURFACE, width: 2 } },
              customdata: rows.map((r) => [r.geometric_mean_um, r.count_mean_um, r.sigma_g]),
              hovertemplate: `<b>%{y}</b> · ${st}<br>Diameter of average mass %{x:.3f} µm<br>Geometric mean %{customdata[0]:.3f} µm · count mean %{customdata[1]:.3f} µm<br>σg %{customdata[2]:.2f}<extra></extra>` }
          }),
        ]}
        layout={{ ...LAYOUT, autosize: true, height: 80 + materials.length * 44, margin: { l: 90, r: 16, t: 12, b: 80 },
          legend: { orientation: 'h', y: -0.35, x: 0, font: { color: '#e2e8f0' } },
          xaxis: { ...AXIS, title: { text: 'Diameter of average mass (µm)', font: { color: '#cbd5e1' } }, rangemode: 'tozero' },
          yaxis: { ...AXIS, showgrid: false } }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
    </div>
    <button type="button" onClick={() => setTable(!table)} aria-expanded={table} className="text-sm font-semibold text-orange-300 hover:underline">{table ? 'Hide' : 'Show'} data table</button>
    {table && <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
      <thead><tr className="border-b border-line text-slate-300"><th className="p-2">Material</th><th className="p-2">Smoke</th><th className="p-2">Geometric mean</th><th className="p-2">Count mean</th><th className="p-2">Avg-mass diameter</th><th className="p-2">σg</th><th className="p-2">Study</th></tr></thead>
      <tbody>{data.rows.map((r) => <tr key={`${r.study}-${r.material}-${r.state}`} className="border-b border-line/50">
        <td className="p-2 text-slate-100">{r.material}</td><td className="p-2">{r.state}</td>
        {[r.geometric_mean_um, r.count_mean_um, r.avg_mass_diameter_um].map((v, i) => <td key={i} className="p-2 tabular-nums">{v != null ? `${v.toFixed(3)} µm` : '—'}</td>)}
        <td className="p-2 tabular-nums">{r.sigma_g != null ? r.sigma_g.toFixed(2) : '—'}</td><td className="p-2">{r.study}</td></tr>)}</tbody>
    </table></div>}
    <div className="flex flex-wrap gap-1.5">{data.sources.map((src) => <a key={src.url} href={src.url} target="_blank" rel="noopener noreferrer"
      className="whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-400 hover:text-orange-200">{src.label} ↗</a>)}</div>
  </div>
}

const MATERIAL_COLOR: Record<string, string> = { kapton: '#3987e5', lampwick: '#d95926', pyrell: '#199e70', silicone: '#c98500', teflon: '#9b6ad6' }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function SizeFactors({ data }: { data: NonNullable<NonNullable<Evidence['detection']>['size_factors']> }) {
  const f = [...data.factors].reverse()
  const label = (x: (typeof f)[number]) => x.factor
  return <div className="space-y-2">
    <Kicker>What changes smoke particle size · SAME-R</Kicker>
    <Headline>The material and still air change smoke size far more than gravity does: at cabin ventilation, <span className="text-sky-300">ground smoke tests predict microgravity smoke</span>.</Headline>
    <p className="text-sm leading-relaxed text-slate-300">{data.reading}</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={[
          { type: 'bar', orientation: 'h', name: 'Change in smoke size', y: f.map(label), base: f.map((x) => x.low), x: f.map((x) => Math.max(x.high - x.low, 0.04)), width: 0.45,
            marker: { color: f.map((x) => (x.high <= 1.0001 ? '#64748b' : '#d95926')), line: { color: SURFACE, width: 2 } },
            customdata: f.map((x) => [x.low, x.high, x.note, x.basis]),
            hovertemplate: '<b>%{y}</b><br>×%{customdata[0]} to ×%{customdata[1]}<br>%{customdata[2]}<br><i>%{customdata[3]}</i><extra></extra>' },
        ]}
        layout={{ ...LAYOUT, autosize: true, height: 260, margin: { l: 190, r: 70, t: 12, b: 52 }, showlegend: false,
          xaxis: { ...AXIS, range: [0.8, 5.2], title: { text: 'Diameter of average mass, × the smaller value', font: { color: '#d4d4d4' } }, tickprefix: '×', dtick: 1 },
          yaxis: { ...AXIS, showgrid: false },
          shapes: [{ type: 'line', xref: 'x', yref: 'paper', x0: 1, x1: 1, y0: 0, y1: 1, line: { color: '#94a3b8', width: 1, dash: 'dot' } }],
          annotations: f.map((x) => ({ x: Math.max(x.high, x.low) + 0.08, y: label(x), xref: 'x', yref: 'y', xanchor: 'left', showarrow: false,
            text: x.high <= 1.0001 ? 'no change' : x.low === x.high ? `×${x.high}` : x.low === 1 ? `up to ×${x.high}` : `×${x.low}–${x.high}`,
            font: { color: x.high <= 1.0001 ? '#94a3b8' : '#fcd34d', size: 11 } })) }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Material: computed from the report’s Table 1. Airflow, aging and gravity: as stated in the report for its Figures 7–9.</p>
    </div>
    <p className="text-sm text-slate-300"><span className="font-semibold text-slate-100">Why it matters: </span>{data.implication}</p>
    <a href={data.source.url} target="_blank" rel="noopener noreferrer" className="inline-block rounded-full border border-line px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-400 hover:text-orange-200">{data.source.label} ↗</a>
  </div>
}

const FUEL_COLOR: Record<string, string> = { Ethylene: '#3987e5', Propane: '#d95926', Propylene: '#199e70',
  'Propylene 75% (N₂)': '#c98500', 'Propylene 50% (N₂)': '#9b6ad6', Methane: '#94a3b8' }

function SmokePoints({ data }: { data: NonNullable<NonNullable<Evidence['detection']>['smoke_points']> }) {
  const rows = [...data.rows].sort((a, b) => a.smoke_point_mm[0] - b.smoke_point_mm[0])
  const label = (r: (typeof rows)[number]) => `${r.fuel} (${r.n})`
  const soonest = rows[0]
  return <div className="space-y-2">
    <Kicker>SPICE · when a flame starts to smoke</Kicker>
    <Headline><span className="text-emerald-300">{soonest.fuel}</span> flames began releasing soot at flame lengths as short as <span className="text-amber-300">{soonest.smoke_point_mm[0]} mm</span>; ethylene and propane only above 37–46 mm ({data.total} smoke points measured on the ISS).</Headline>
    <p className="text-sm leading-relaxed text-slate-300">{data.reading}</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={rows.map((r) => ({ type: 'bar', orientation: 'h', name: r.fuel, y: [label(r)], base: [r.smoke_point_mm[0]], x: [r.smoke_point_mm[1] - r.smoke_point_mm[0]], width: 0.5,
          marker: { color: FUEL_COLOR[r.fuel] ?? '#94a3b8', line: { color: SURFACE, width: 2 } },
          customdata: [[r.smoke_point_mm[0], r.smoke_point_mm[1], r.coflow_cm_s.join('–'), r.burner_mm.join('–'), r.fuel_flow_mg_s.join('–'), r.n]],
          hovertemplate: '<b>%{y}</b><br>smoke point %{customdata[0]}–%{customdata[1]} mm<br>co-flow %{customdata[2]} cm/s · burner %{customdata[3]} mm<br>fuel flow %{customdata[4]} mg/s<extra></extra>' }))}
        layout={{ ...LAYOUT, autosize: true, height: 290, margin: { l: 170, r: 24, t: 12, b: 56 }, barmode: 'overlay',
          xaxis: { ...AXIS, title: { text: 'Smoke-point flame length (mm), shorter = smokes sooner', font: { color: '#d4d4d4' } }, range: [0, 112] },
          yaxis: { ...AXIS, type: 'category', categoryarray: rows.map(label), autorange: 'reversed', showgrid: false } }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Bars span the measured range across burner sizes and co-flow speeds; the number in brackets is how many smoke points were found.</p>
    </div>
    <p className="text-sm text-slate-300"><span className="font-semibold text-slate-100">Why it matters: </span>{data.implication}</p>
    <Limits items={data.limits} />
    <a href={data.source.url} target="_blank" rel="noopener noreferrer" className="inline-block rounded-full border border-line px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-400 hover:text-orange-200">{data.source.label} ↗</a>
  </div>
}

function SpiceMap({ points }: { points: NonNullable<NonNullable<Evidence['detection']>['spice_points']> }) {
  const fuels = Object.keys(FUEL_COLOR).filter((f) => points.some((p) => p.fuel === f))
  const nozzleSymbol = (mm: number | null) => (mm == null ? 'circle' : mm < 0.5 ? 'circle' : mm < 1 ? 'square' : 'diamond')
  return <div className="space-y-2">
    <Kicker>Where SPICE tested · co-flow and fuel flow</Kicker>
    <Headline>SPICE ran <span className="text-sky-300">{points.length} gas-jet flames</span> at co-flow speeds of {Math.round(Math.min(...points.map((p) => p.coflow_cm_s)))}–{Math.round(Math.max(...points.map((p) => p.coflow_cm_s)))} cm/s, stepping fuel flow and airflow to find each smoke point.</Headline>
    <p className="text-sm leading-relaxed text-slate-300">Each point is one SPICE test from the PSI table: the air speed around the flame and the fuel flow. Shape shows the nozzle size. The PSI table lists conditions only; the smoke points found are summarised in the chart above.</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={fuels.map((f) => {
          const pts = points.filter((p) => p.fuel === f)
          return { type: 'scatter', mode: 'markers', name: f, x: pts.map((p) => p.coflow_cm_s), y: pts.map((p) => p.fuel_flow_mg_s),
            marker: { size: 8, color: FUEL_COLOR[f], symbol: pts.map((p) => nozzleSymbol(p.nozzle_mm)), line: { color: SURFACE, width: 1 }, opacity: 0.85 },
            customdata: pts.map((p) => [p.nozzle_mm ?? '—']),
            hovertemplate: `<b>${f}</b><br>co-flow %{x:.1f} cm/s · fuel %{y:.2f} mg/s<br>nozzle %{customdata[0]} mm<extra></extra>` }
        })}
        layout={{ ...LAYOUT, autosize: true, height: 320, margin: { l: 64, r: 16, t: 12, b: 56 },
          xaxis: { ...AXIS, title: { text: 'Co-flow air speed (cm/s)', font: { color: '#d4d4d4' } }, rangemode: 'tozero' },
          yaxis: { ...AXIS, title: { text: 'Fuel flow (mg/s)', font: { color: '#d4d4d4' } }, rangemode: 'tozero' } }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Shapes: ● 0.41 mm, ■ 0.76 mm, ◆ 1.6 mm nozzle.</p>
    </div>
  </div>
}

function SamerEnvelope({ points }: { points: NonNullable<NonNullable<Evidence['detection']>['samer_points']> }) {
  const materials = Object.keys(MATERIAL_COLOR).filter((m) => points.some((p) => p.material === m))
  // Deterministic vertical jitter so tests at the same airflow do not overlap.
  const jitter = (id: string) => ((Array.from(id).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) / 997) - 0.5) * 0.6
  const still = points.filter((p) => p.flow_cm_s < 3).length
  const long = points.filter((p) => p.aging_s >= 300).length
  return <div className="space-y-2">
    <Kicker>Where SAME-R measured · airflow and smoke age</Kicker>
    <Headline>SAME-R covered both risky cases: <span className="text-sky-300">{still} tests in still or slow air</span> and <span className="text-amber-300">{long} with smoke held 5 minutes or longer</span>.</Headline>
    <p className="text-sm leading-relaxed text-slate-300">Each dot is one SAME-R measurement: how fast air carried the smoke, and how long the smoke aged before it was measured. Ventilated cabins sit at the top left; enclosed or poorly ventilated spaces at the bottom right, where smoke grows largest.</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={materials.map((m) => {
          const pts = points.filter((p) => p.material === m)
          return { type: 'scatter', mode: 'markers', name: cap(m), x: pts.map((p) => p.aging_s), y: pts.map((p) => p.flow_cm_s + jitter(p.test_id)),
            marker: { size: 9, color: MATERIAL_COLOR[m], symbol: pts.map((p) => (p.aged ? 'diamond' : 'circle')), line: { color: SURFACE, width: 1.5 } },
            customdata: pts.map((p) => [p.test_id.replace('SAME-R-', ''), p.flow_cm_s, p.heating ?? '—', p.aged ? 're-measured after aging' : 'first measurement']),
            hovertemplate: `<b>${cap(m)} · test %{customdata[0]}</b><br>%{customdata[1]} cm/s · aged %{x:.0f} s<br>heating: %{customdata[2]} · %{customdata[3]}<extra></extra>` }
        })}
        layout={{ ...LAYOUT, autosize: true, height: 320, margin: { l: 64, r: 16, t: 12, b: 56 },
          xaxis: { ...AXIS, type: 'log', title: { text: 'Smoke age before measurement (s, log scale)', font: { color: '#d4d4d4' } } },
          yaxis: { ...AXIS, title: { text: 'Airflow (cm/s)', font: { color: '#d4d4d4' } }, range: [-0.8, 9.2] },
          shapes: [{ type: 'rect', xref: 'paper', yref: 'y', x0: 0, x1: 1, y0: 7, y1: 9.2, fillcolor: 'rgba(57,135,229,0.06)', line: { width: 0 } },
            { type: 'rect', xref: 'x', yref: 'y', x0: 300, x1: 2500, y0: -0.8, y1: 3, fillcolor: 'rgba(251,191,36,0.08)', line: { width: 0 } }],
          annotations: [{ x: 0.01, y: 9.1, xref: 'paper', yref: 'y', xanchor: 'left', yanchor: 'top', showarrow: false, text: 'Ventilated (~8 cm/s)', font: { color: '#93c5fd', size: 11 } },
            { x: Math.log10(2400), y: 2.9, xref: 'x', yref: 'y', xanchor: 'right', yanchor: 'top', showarrow: false, text: 'Still air, aged: largest smoke', font: { color: '#fcd34d', size: 11 } }] }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Circles: first measurement. Diamonds: the same smoke re-measured after aging. Dots are spread slightly up and down so tests at the same airflow stay visible.</p>
    </div>
  </div>
}

function Detection({ data }: { data: NonNullable<Evidence['detection']> }) {
  const { materials, conditions, counts } = data.samer_test_matrix
  const max = Math.max(1, ...counts.flat())
  return <div className="space-y-6">
    <section className="space-y-3">
    <Kicker>SAME-R · which smoke was measured</Kicker>
    <Headline>
      SAME-R measured smoke from <span className="text-sky-300">{materials.length} spacecraft materials</span> across <span className="text-sky-300">{conditions.length} heating and airflow conditions</span> ({data.samer_counts.tests} tests, {data.samer_counts.aging_measurements} of them re-measured after aging).
    </Headline>
    <p className="text-sm leading-relaxed text-slate-300">{data.reading}</p>
    <div className="overflow-x-auto rounded-xl border border-line/70 bg-black/10 p-3">
      <table className="w-full min-w-[520px] text-left text-sm">
        <caption className="mb-2 text-left text-xs text-slate-400">Number of SAME-R tests per material and condition. Darker = more tests.</caption>
        <thead><tr className="text-slate-300"><th className="p-2">Material</th>{conditions.map((c) => <th key={c} className="p-2 text-center capitalize">{c === 'low' || c === 'mid' || c === 'high' || c === 'baseline' ? `${c} heat` : c}</th>)}</tr></thead>
        <tbody>{materials.map((m, i) => <tr key={m} className="border-t border-line/50">
          <th className="p-2 font-medium capitalize text-slate-100">{m}</th>
          {counts[i].map((n, j) => <td key={conditions[j]} className="p-1 text-center">
            <span className="block rounded-md py-1.5 tabular-nums text-slate-100" title={`${m}, ${conditions[j]}: ${n} tests`}
              style={{ backgroundColor: n ? `rgba(57,135,229,${0.15 + 0.6 * (n / max)})` : 'transparent' }}>{n || '–'}</span>
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
    </section>
    {data.samer_points && data.samer_points.length > 0 && <><Divider /><SamerEnvelope points={data.samer_points} /></>}
    {data.particle_sizes && <><Divider /><ParticleSizes data={data.particle_sizes} /></>}
    {data.size_factors && <><Divider /><SizeFactors data={data.size_factors} /></>}
    {data.smoke_points && <><Divider /><SmokePoints data={data.smoke_points} /></>}
    {data.spice_points && data.spice_points.length > 0 && <><Divider /><SpiceMap points={data.spice_points} /></>}
    <Divider />
    <section className="space-y-2">
      <Kicker>Measured particle findings (SAME)</Kicker>
      <ul className="grid gap-2 md:grid-cols-2">{SAME_FINDINGS.map((f) => <li key={f} className="rounded-lg border border-line/60 border-l-[3px] border-l-emerald-400 bg-emerald-400/[0.04] px-3 py-2 text-sm text-slate-200">{f}</li>)}</ul>
      <a href={SOURCES.same.url} target="_blank" rel="noopener noreferrer" className="inline-block rounded-full border border-line px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-400 hover:text-orange-200">{SOURCES.same.label} ↗</a>
    </section>
    <Divider />
    <section className="space-y-3">
      <Limits items={data.limits} />
      <Sources sources={data.sources} />
    </section>
  </div>
}

const GROUP_COLOR: Record<string, string> = { 'Solid materials': '#d95926', 'Fuel droplets': '#3987e5', 'Gas flames': '#199e70' }

/** Where the PSI tests sit relative to habitat atmospheres (O₂ vs pressure). */
export function CoverageMap({ data, highlight, focusLabel }: { data: CoverageEvidence; highlight?: string[]; focusLabel?: string }) {
  const groups = ['Solid materials', 'Fuel droplets', 'Gas flames'].filter((g) => data.points.some((p) => p.group === g))
  const nearTotal = data.near_moon.reduce((sum, n) => sum + n.n_tests, 0)
  const nearSolid = data.near_moon.filter((n) => n.group === 'Solid materials').reduce((sum, n) => sum + n.n_tests, 0)
  return <div className="space-y-3">
    <Headline>
      Of {data.n_tests} tests with a measured O₂ and pressure, {nearTotal} sit near a Moon-base atmosphere ({data.near_moon_definition}){nearSolid === 0 ? ', and none of them burned a solid cabin material' : ''}.
    </Headline>
    <p className="text-sm text-slate-300">{data.reading}</p>
    {focusLabel && highlight && <p className="text-xs text-orange-200">
      {highlight.length ? `Highlighting ${focusLabel.toLowerCase()} evidence: ${highlight.join(' and ').toLowerCase()}.` : `${focusLabel} evidence (smoke tests) has no O₂ or pressure, so it does not appear here.`}
    </p>}
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <FilterPlot
        data={[
          ...groups.map((group) => {
            const pts = data.points.filter((p) => p.group === group)
            return { type: 'scatter', mode: 'markers', name: `${group} (${data.by_group[group] ?? 0} tests)`, x: pts.map((p) => p.o2_pct), y: pts.map((p) => p.psi),
              customdata: pts.map((p) => [p.investigation_id, p.n_tests]),
              marker: { size: pts.map((p) => Math.min(14, 6 + Math.sqrt(p.n_tests) * 2)), color: GROUP_COLOR[group],
                opacity: !highlight || highlight.length === 0 || highlight.includes(group) ? 0.85 : 0.18, line: { color: SURFACE, width: 1.5 } },
              hovertemplate: `<b>%{customdata[0]}</b> · ${group}<br>%{x:.1f}% O₂ · %{y:.1f} psi<br>%{customdata[1]} test(s)<extra></extra>` }
          }),
          { type: 'scatter', mode: 'markers+text', name: 'Habitat atmospheres', x: data.markers.map((m) => m.o2_pct), y: data.markers.map((m) => m.psi),
            text: data.markers.map((m) => m.label), textposition: data.markers.map((m) => (m.o2_pct === 26.5 ? 'top left' : m.o2_pct === 34 ? 'bottom right' : 'top right')),
            textfont: { color: '#f8fafc', size: 11 }, customdata: data.markers.map((m) => m.source),
            marker: { size: 15, symbol: 'star', color: '#fbbf24', line: { color: SURFACE, width: 1.5 } },
            hovertemplate: '<b>%{text}</b><br>%{x}% O₂ · %{y} psi<br>Source: %{customdata}<extra></extra>' },
        ]}
        layout={{ ...LAYOUT, autosize: true, height: 420, margin: { l: 64, r: 16, t: 12, b: 92 },
          legend: { orientation: 'h', y: -0.24, x: 0, font: { color: '#e5e5e5' } },
          xaxis: { ...AXIS, title: { text: 'Ambient O₂ (%)', font: { color: '#d4d4d4' } }, range: [10, 46], ticksuffix: '%' },
          yaxis: { ...AXIS, title: { text: 'Pressure (psi)', font: { color: '#d4d4d4' } }, range: [0, 47] },
          shapes: [{ type: 'rect', xref: 'x', yref: 'y', x0: 25, x1: 46, y0: 0, y1: 11.5, fillcolor: 'rgba(251,191,36,0.07)', line: { color: 'rgba(251,191,36,0.4)', width: 1, dash: 'dot' } },
            { type: 'rect', xref: 'x', yref: 'y', x0: 30, x1: 34, y0: 8.2, y1: 10.2, fillcolor: 'rgba(251,191,36,0.22)', line: { color: '#fbbf24', width: 1.5 } }],
          annotations: [{ x: 34, y: 10.2, xref: 'x', yref: 'y', xanchor: 'left', yanchor: 'bottom', showarrow: false, text: 'Moon band 30–34%, 8.2–10.2 psi', font: { color: '#fcd34d', size: 11 } }] }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Solid amber box: the Moon-base band (30–34% O₂, 8.2–10.2 psi). Dotted box: near Moon-base conditions. Larger dots = more tests at that condition. The spacesuit (100% O₂, 4.3 psi) is off the chart.</p>
    </div>
    {data.near_moon.length > 0 && <ul className="space-y-1 text-sm text-slate-200">
      {data.near_moon.map((n) => <li key={n.investigation_id}>• <span className="font-semibold">{n.investigation_id}</span> ({n.group.toLowerCase()}): {n.n_tests} tests at {n.o2_pct_range[0]}–{n.o2_pct_range[1]}% O₂, {n.psi_range[0] === n.psi_range[1] ? n.psi_range[0] : `${n.psi_range[0]}–${n.psi_range[1]}`} psi</li>)}
    </ul>}
    <Sources sources={data.sources} />
  </div>
}

export default function SafetyEvidence({ pillar, data, error }: { pillar: SafetyFunction; data: Evidence | null; error: string }) {
  if (error) return <p className="text-sm text-red-200">Measured evidence is unavailable: {error}</p>
  if (!data) return <p role="status" className="text-sm text-slate-300">Loading measured evidence…</p>
  if (data.status !== 'ok') return <p className="text-sm text-slate-300">No PSI test data is loaded.</p>
  if (pillar === 'suppression' && data.suppression) return <Suppression data={data.suppression} />
  if (pillar === 'prevention' && data.prevention) return <Prevention data={data.prevention} />
  if (pillar === 'detection' && data.detection) return <Detection data={data.detection} />
  return null
}
