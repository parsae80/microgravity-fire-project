'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import type { CoverageEvidence, EvidenceSource, SafetyEvidence as Evidence, SafetyFunction } from '@/lib/types'
import { SOURCES } from '@/lib/safetySystems'

const Plot = dynamic(() => import('../Plot'), { ssr: false, loading: () => <p className="p-4 text-sm text-slate-300">Loading chart…</p> })

// Categorical slots 1-3 of the dataviz reference palette, dark steps, validated against the panel (#161619).
const SERIES: Record<string, string> = { 'No suppressant': '#3987e5', 'CO₂': '#d95926', Helium: '#199e70' }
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
const LAYOUT = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#e5e5e5', size: 12 },
  hoverlabel: { bgcolor: '#000000', bordercolor: '#404040', font: { color: '#f5f5f5' } } }
const CONFIG = { displayModeBar: false, responsive: true }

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

function Headline({ children }: { children: React.ReactNode }) {
  return <p className="font-display text-lg font-semibold leading-snug text-white">{children}</p>
}

function Suppression({ data }: { data: NonNullable<Evidence['suppression']> }) {
  const [table, setTable] = useState(false)
  const points = data.flex_extinction_by_oxygen
  const agents = ['No suppressant', 'CO₂', 'Helium'].filter((a) => points.some((p) => p.agent === a))
  const solid = (p: (typeof points)[number]) => !p.few_tests
  const co2Low = points.filter((p) => p.agent === 'CO₂' && solid(p)).sort((a, b) => a.o2_pct - b.o2_pct)[0]
  const noneHigh = points.filter((p) => p.agent === 'No suppressant').sort((a, b) => b.o2_pct - a.o2_pct)[0]
  return <div className="space-y-4">
    {co2Low && noneHigh && <Headline>
      With CO₂ added, {co2Low.n_extinguished} of {co2Low.n_known} FLEX flames at ~{co2Low.o2_pct}% O₂ went out; with no suppressant at ~{noneHigh.o2_pct}% O₂, only {noneHigh.n_extinguished} of {noneHigh.n_known} did.
    </Headline>}
    <p className="text-sm text-slate-300">{data.reading}</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <Plot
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
    <p className="text-sm text-slate-300">
      Supporting: ACME CFI-G gas flames in {data.cfig_self_extinguished.o2_pct_range.map((v) => Math.round(v)).join('–')}% ambient O₂ self-extinguished in {data.cfig_self_extinguished.n_yes} of {data.cfig_self_extinguished.tests} tests with a recorded ending.
    </p>
    <Limits items={data.limits} />
    <Sources sources={data.sources} />
  </div>
}

// Share of the sample burned: neutral for none, then one orange hue light -> dark (sequential).
const BURN_BINS = [
  { label: 'None (~0%)', color: '#737373', test: (v: number) => v < 1 },
  { label: 'Part of the sample', color: '#f0a875', test: (v: number) => v >= 1 && v < 99 },
  { label: 'Whole sample', color: '#d95926', test: (v: number) => v >= 99 },
]
const binOf = (v: number) => BURN_BINS.find((b) => b.test(v)) ?? BURN_BINS[0]
const GRAVITY_MARKS = [{ g: 0.17, label: 'Moon 0.17 g' }, { g: 0.38, label: 'Mars 0.38 g' }]

function GravityBounds({ data }: { data: NonNullable<NonNullable<Evidence['prevention']>['gravity_bounds']> }) {
  const [table, setTable] = useState(false)
  const pairs = data.pairs.filter((p) => p.ug_burned_pct != null && p.one_g_burned_pct != null)
  if (!pairs.length) return null
  const name = (p: (typeof pairs)[number]) => `${({ sibal: 'SIBAL', pmma: 'PMMA' } as Record<string, string>)[p.material] ?? p.material.charAt(0).toUpperCase() + p.material.slice(1)}${p.thickness_mm != null ? ` ${p.thickness_mm} mm` : ''} · ${p.flow_direction ?? ''} (${p.test_id.replace('Saffire-II-', '')})`
  const rows = pairs.map(name)
  const ends = pairs.flatMap((p, i) => [{ x: 0, y: i, v: p.ug_burned_pct as number, reported: p.ug_burn_as_reported, where: 'Microgravity' },
    { x: 1, y: i, v: p.one_g_burned_pct as number, reported: p.one_g_burn_as_reported, where: '1 g' }])
  return <div className="space-y-2">
    <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">Between 0 g and 1 g · bounds for the Moon and Mars (Saffire-II)</p>
    <Headline>
      In {data.n_one_g_at_least_ug} of {data.n_paired} Saffire-II samples with both results, the sample burned at least as far in 1 g as in microgravity; {data.n_ug_longer === 0 ? 'none burned farther in microgravity' : `${data.n_ug_longer} burned farther in microgravity`}.
    </Headline>
    <p className="text-sm text-slate-300">{data.reading} If gravity’s effect is steady between the two, a Moon or Mars result for the same sample would fall between its two ends. That is an assumption: PSI has no partial-gravity combustion data to check it.</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <Plot
        data={[
          { type: 'scatter', mode: 'lines', showlegend: false, hoverinfo: 'skip',
            x: pairs.flatMap(() => [0, 1, null]), y: pairs.flatMap((_, i) => [i, i, null]), line: { color: 'rgba(148,163,184,0.45)', width: 1.5, dash: 'dot' } },
          { type: 'scatter', mode: 'text', showlegend: false, hoverinfo: 'skip',
            x: pairs.flatMap(() => GRAVITY_MARKS.map((m) => m.g)), y: pairs.flatMap((_, i) => GRAVITY_MARKS.map(() => i)),
            text: pairs.flatMap(() => GRAVITY_MARKS.map(() => '?')), textfont: { color: '#fcd34d', size: 12 } },
          ...BURN_BINS.map((bin) => {
            const pts = ends.filter((e) => binOf(e.v) === bin)
            return { type: 'scatter', mode: 'markers', name: bin.label, x: pts.map((e) => e.x), y: pts.map((e) => e.y),
              marker: { size: 16, color: bin.color, line: { color: SURFACE, width: 2 } },
              customdata: pts.map((e) => [rows[e.y], e.where, e.reported ?? '—', Math.round(e.v)]),
              hovertemplate: '<b>%{customdata[0]}</b><br>%{customdata[1]}: %{customdata[3]}% of the sample burned<br>Table: %{customdata[2]}<extra></extra>' }
          }),
        ]}
        layout={{ ...LAYOUT, autosize: true, height: 90 + pairs.length * 38, margin: { l: 230, r: 24, t: 36, b: 64 },
          legend: { orientation: 'h', y: -0.06 - 60 / (90 + pairs.length * 38), x: 0, font: { color: '#e5e5e5' } },
          xaxis: { ...AXIS, range: [-0.07, 1.07], tickmode: 'array', tickvals: [0, 0.17, 0.38, 1], ticktext: ['µg (ISS/Cygnus)', 'Moon', 'Mars', '1 g (Earth)'], side: 'top', showgrid: false, zeroline: false },
          yaxis: { ...AXIS, tickmode: 'array', tickvals: rows.map((_, i) => i), ticktext: rows, autorange: 'reversed', showgrid: false, zeroline: false },
          shapes: GRAVITY_MARKS.map((m) => ({ type: 'line', xref: 'x', yref: 'paper', x0: m.g, x1: m.g, y0: 0, y1: 1, line: { color: 'rgba(251,191,36,0.45)', width: 1, dash: 'dot' } })) }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Dots: measured share of the 29 cm sample that burned. “?” marks Moon and Mars gravity, where nothing has been measured.</p>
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

function FlammabilityLimits({ data }: { data: NonNullable<NonNullable<Evidence['prevention']>['flammability_limits']> }) {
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
          const rows = data.rows.filter((r) => group.match(r.investigation_id))
          if (!rows.length) return null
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
      <Plot
        data={[{ type: 'bar', orientation: 'h', name: 'Buoyant flow (scaled estimate)', y: v.map((x) => `${x.label} · ${x.gravity_g} g`), x: v.map((x) => x.velocity_m_s),
          marker: { color: v.map((x) => (x.gravity_g === 0 ? '#64748b' : x.gravity_g === 1 ? '#d95926' : '#3987e5')) },
          text: v.map((x) => `${x.velocity_m_s.toFixed(2)} m/s`), textposition: 'outside', textfont: { color: '#e2e8f0' },
          hovertemplate: '%{y}: about %{x:.2f} m/s buoyant flow<extra></extra>' }]}
        layout={{ ...LAYOUT, autosize: true, height: 250, margin: { l: 150, r: 40, t: 28, b: 48 }, showlegend: false,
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
      <Plot
        data={[{ type: 'bar', name: 'Test days', x: lv.map((l) => l.o2_pct), y: lv.map((l) => l.test_days), width: lv.map(() => 1.6),
          marker: { color: lv.map((l) => (l.o2_pct >= 30 ? '#c98500' : l.o2_pct > 21 ? '#3987e5' : '#64748b')), line: { color: SURFACE, width: 2 } },
          text: lv.map((l) => String(l.test_days)), textposition: 'outside', textfont: { color: '#e2e8f0' },
          hovertemplate: '%{x}% O₂: used on %{y} test days<extra></extra>' }]}
        layout={{ ...LAYOUT, autosize: true, height: 260, margin: { l: 56, r: 16, t: 28, b: 52 }, showlegend: false,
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
  return <div className="space-y-4">
    {data.max_solid_o2_pct != null && <Headline>
      Every loaded solid-material test ran at or below {data.max_solid_o2_pct}% O₂. No cabin material in PSI was tested at the ≥30% O₂ expected for a Moon base.
    </Headline>}
    <p className="text-sm text-slate-300">{data.reading}</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <Plot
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
            { type: 'rect', xref: 'x', yref: 'paper', x0: 30, x1: 42, y0: 0, y1: 1, fillcolor: 'rgba(251,191,36,0.08)', line: { width: 0 } },
            { type: 'line', xref: 'x', yref: 'paper', x0: 21, x1: 21, y0: 0, y1: 1, line: { color: '#a3a3a3', width: 1, dash: 'dot' } },
            { type: 'line', xref: 'x', yref: 'paper', x0: 30, x1: 30, y0: 0, y1: 1, line: { color: '#fbbf24', width: 1, dash: 'dot' } },
          ],
          annotations: [
            { x: 21, y: 1, xref: 'x', yref: 'paper', yanchor: 'bottom', text: 'ISS 21%', showarrow: false, font: { color: '#d4d4d4', size: 11 } },
            { x: 36, y: 0.38, xref: 'x', yref: 'paper', text: 'Moon base ≥30%<br>no solid-material data', showarrow: false, font: { color: '#fcd34d', size: 11 } },
          ] }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
    </div>
    {data.bre_o2_pct_range && <p className="text-sm text-slate-300">
      ACME BRE, which uses a gas-fed burner to emulate burning materials, ignited {data.bre_flames_ignited} flames over {data.bre_days} test days at listed ambient O₂ levels of {data.bre_o2_pct_range[0]}–{data.bre_o2_pct_range[1]}%. These are test-day summaries, not individual material tests.
    </p>}
    {data.gas_flame_o2_pct_range && <p className="text-sm text-slate-300">
      Supporting: ACME CFI-G gas flames reached {data.gas_flame_o2_pct_range.map((v) => Math.round(v)).join('–')}% ambient O₂, but they burned fuel gases, not cabin materials.
    </p>}
    {data.bass2_spread_vs_flow.length > 0 && <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">BASS-II · flame spread vs airflow (PMMA sheets, opposed flow)</p>
      <p className="text-sm text-slate-300">Each point is one airflow step of a test; lines join the steps of the same test. Thinner sheets spread faster.</p>
      <div className="rounded-xl border border-line/70 bg-black/10 p-2">
        <Plot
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
    </div>}

    {data.bass2_fabric_outcomes.length > 0 && <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">BASS-II · SIBAL fabric outcome vs O₂ and airflow (concurrent flow)</p>
      <p className="text-sm text-slate-300">Airflow is the last setting of each test (crews slowed or raised it to find quenching and blow-off). All tests were at 16–21% O₂, below Earth air.</p>
      <div className="rounded-xl border border-line/70 bg-black/10 p-2">
        <Plot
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
    </div>}

    <div className="overflow-x-auto">
      <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-orange-300">Saffire spacecraft-scale tests</p>
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead><tr className="border-b border-line text-slate-300"><th className="p-2">Test</th><th className="p-2">Material</th><th className="p-2">Thickness</th><th className="p-2">Airflow</th><th className="p-2">O₂</th><th className="p-2">Burned?</th><th className="p-2">Spread rate</th></tr></thead>
        <tbody>{data.saffire_tests.map((t) => <tr key={t.test_id} className="border-b border-line/50">
          <td className="p-2 text-slate-100">{t.test_id}</td><td className="p-2">{t.material}</td>
          <td className="p-2 tabular-nums">{t.thickness_mm != null ? `${t.thickness_mm} mm` : '—'}</td>
          <td className="p-2 tabular-nums">{t.flow_cm_s != null ? `${t.flow_cm_s} cm/s ${t.flow_direction ?? ''}` : '—'}</td>
          <td className="p-2 tabular-nums">{t.o2_pct != null ? `${t.o2_pct.toFixed(1)}%` : '—'}</td>
          <td className="p-2">{t.burned == null ? 'Not recorded' : t.burned ? 'Yes' : 'No'}</td>
          <td className="p-2 tabular-nums">{t.spread_rate_mm_s != null ? `${t.spread_rate_mm_s} mm/s` : '—'}</td></tr>)}</tbody>
      </table>
    </div>
    <Limits items={data.limits} />
    <Sources sources={data.sources} />
    {data.flammability_limits && <div className="border-t border-line/60 pt-4"><FlammabilityLimits data={data.flammability_limits} /></div>}
    {data.gravity_bounds && <div className="border-t border-line/60 pt-4"><GravityBounds data={data.gravity_bounds} /></div>}
    {data.bre && 'test_days' in data.bre && <div className="border-t border-line/60 pt-4"><BreEvidence data={data.bre} /></div>}
    {data.efield && <div className="border-t border-line/60 pt-4"><EfieldEvidence data={data.efield} /></div>}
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
    <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">Smoke particle size by material (SAME-R)</p>
    <Headline>Teflon and Kapton smoke is the smallest; aging for 12 minutes makes most smoke particles grow substantially.</Headline>
    <p className="text-sm text-slate-300">{data.reading} Size is the diameter of average mass, the size that matters for light-scattering detectors.</p>
    <div className="rounded-xl border border-line/70 bg-black/10 p-2">
      <Plot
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

function Detection({ data }: { data: NonNullable<Evidence['detection']> }) {
  const { materials, conditions, counts } = data.samer_test_matrix
  const max = Math.max(1, ...counts.flat())
  return <div className="space-y-4">
    <Headline>
      SAME-R measured smoke from {materials.length} spacecraft materials across {conditions.length} heating and airflow conditions ({data.samer_counts.tests} tests, {data.samer_counts.aging_measurements} of them re-measured after aging).
    </Headline>
    <p className="text-sm text-slate-300">{data.reading}</p>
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
    {data.particle_sizes && <ParticleSizes data={data.particle_sizes} />}
    <div className="rounded-xl border border-line/70 p-3">
      <p className="text-xs font-semibold uppercase tracking-widest text-orange-300">Measured particle findings (SAME)</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-200">{SAME_FINDINGS.map((f) => <li key={f}>{f}</li>)}</ul>
      <a href={SOURCES.same.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block rounded-full border border-line px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-400 hover:text-orange-200">{SOURCES.same.label} ↗</a>
    </div>
    <Limits items={data.limits} />
    <Sources sources={data.sources} />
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
      <Plot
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
          shapes: [{ type: 'rect', xref: 'x', yref: 'y', x0: 25, x1: 46, y0: 0, y1: 11.5, fillcolor: 'rgba(251,191,36,0.07)', line: { color: 'rgba(251,191,36,0.4)', width: 1, dash: 'dot' } }] }}
        config={CONFIG} style={{ width: '100%' }} useResizeHandler />
      <p className="px-2 pb-1 text-xs text-slate-400">Shaded box: near Moon-base conditions. Larger dots = more tests at that condition. The spacesuit (100% O₂, 4.3 psi) is off the chart.</p>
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
