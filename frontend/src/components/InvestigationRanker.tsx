'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { CONCEPTS } from '@/lib/glossary'
import type { AgentResponse, CompareResponse, RankedInvestigation, SafetyFunction, ScoreKey } from '@/lib/types'
import { kpaToPsi, pct, rangeText } from '@/lib/units'
import { useAppStore } from '@/store/useAppStore'
import { Card, Notice, Pill, ScoreBar } from './ui'

type ViewTab = 'all' | SafetyFunction | 'earth'

const VIEW_TABS: { id: ViewTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'prevention', label: 'Prevention' },
  { id: 'detection', label: 'Detection' },
  { id: 'suppression', label: 'Suppression' },
  { id: 'earth', label: 'Earth spin-offs' },
]

const SCORE_LABELS: Record<ScoreKey, string> = {
  S_atm: 'Atmos.',
  S_mat: 'Material',
  S_scale: 'Scale',
  S_data: 'Data',
  S_func: 'Function',
}

const FUNCTIONS: SafetyFunction[] = ['prevention', 'detection', 'suppression']

export default function InvestigationRanker() {
  const { habitatKey, weights, setWeight, functions, toggleFunction, audience } = useAppStore()
  const [rows, setRows] = useState<RankedInvestigation[]>([])
  const [view, setView] = useState<ViewTab>('all')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [briefs, setBriefs] = useState<Record<string, AgentResponse | string | 'loading'>>({})
  const [error, setError] = useState('')

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .rank(habitatKey, weights, functions)
        .then((r) => {
          setRows(r)
          setError('')
        })
        .catch((e) => setError((e as Error).message))
    }, 200)
    return () => clearTimeout(t)
  }, [habitatKey, weights, functions])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter(
      (r) =>
        (view === 'all' || (view !== 'earth' && r.safety_functions.includes(view))) &&
        (!q || [r.investigation_id, r.hardware, r.notes, ...r.fuels].join(' ').toLowerCase().includes(q)),
    )
  }, [rows, view, query])

  async function loadBrief(id: string) {
    setBriefs((b) => ({ ...b, [id]: 'loading' }))
    try {
      const res = await api.agent({ question: `Summarize the objectives, test conditions and findings of ${id}.` })
      setBriefs((b) => ({ ...b, [id]: res }))
    } catch (e) {
      setBriefs((b) => ({ ...b, [id]: (e as Error).message }))
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
      <div className="space-y-5">
        <Card title="Relevance weights">
          {audience === 'student' && <p className="mb-3 text-sm text-muted">{CONCEPTS.score}</p>}
          <div className="space-y-3">
            {(Object.keys(SCORE_LABELS) as ScoreKey[]).map((k) => (
              <label key={k} className="block text-sm">
                <div className="flex justify-between">
                  <span>{SCORE_LABELS[k]}</span>
                  <span className="tabular-nums text-muted">{weights[k].toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={weights[k]}
                  className="w-full"
                  onChange={(e) => setWeight(k, Number(e.target.value))}
                />
              </label>
            ))}
          </div>
        </Card>

        <Card title="Mission focus">
          {FUNCTIONS.map((f) => (
            <label key={f} className="flex items-center gap-2 text-sm capitalize">
              <input type="checkbox" checked={functions.includes(f)} onChange={() => toggleFunction(f)} /> {f}
            </label>
          ))}
        </Card>

        <CompareTool />
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {VIEW_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setView(t.id)}
              className={`rounded-full px-3 py-1.5 text-sm ${
                view === t.id ? 'bg-accent text-black' : 'bg-white/5 text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search investigations, fuels…"
            className="ml-auto w-64 rounded-lg border border-line bg-base px-3 py-1.5 text-sm"
          />
        </div>

        {error && <Notice tone="error">{error}</Notice>}

        {view === 'earth' ? (
          <Card title="Earth applications">
            <ul className="list-disc space-y-2 pl-5 text-sm">
              <li>Fine-water-mist extinguishers developed for the ISS have terrestrial applications.</li>
              <li>NASA technology has improved terrestrial smoke detection (see SAME, SAME-R).</li>
              <li>Firefighter gear, including protective clothing and air tanks, has benefited from NASA technology.</li>
            </ul>
          </Card>
        ) : (
          visible.map((r, i) => (
            <Card key={r.investigation_id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-muted">#{i + 1}</span>
                    <h3 className="text-lg font-semibold">{r.investigation_id}</h3>
                    <Pill>{r.family.replace('_', ' ')}</Pill>
                    {r.safety_functions.map((f) => (
                      <Pill key={f} tone="accent">
                        {f}
                      </Pill>
                    ))}
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {r.hardware}
                    {r.platform ? ` · ${r.platform}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-bold tabular-nums">{r.score.toFixed(2)}</div>
                  <div className="text-xs text-muted">relevance</div>
                </div>
              </div>

              <div className="mt-4 grid gap-1.5">
                {(Object.keys(SCORE_LABELS) as ScoreKey[]).map((k) => (
                  <ScoreBar key={k} label={SCORE_LABELS[k]} value={r.breakdown[k] ?? 0.25} weight={r.weights[k]} />
                ))}
              </div>

              {r.flags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {r.flags.map((f) => (
                    <Pill key={f} tone="warn">
                      {f}
                    </Pill>
                  ))}
                </div>
              )}

              <div className="mt-4 flex gap-2">
                <button
                  className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-accent"
                  onClick={() => setExpanded(expanded === r.investigation_id ? null : r.investigation_id)}
                >
                  {expanded === r.investigation_id ? 'Hide details' : 'Details'}
                </button>
                <button
                  className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-accent"
                  onClick={() => loadBrief(r.investigation_id)}
                >
                  Evidence brief
                </button>
              </div>

              {expanded === r.investigation_id && (
                <dl className="mt-4 grid grid-cols-[160px_1fr] gap-x-4 gap-y-1.5 text-sm">
                  <dt className="text-muted">Objective</dt>
                  <dd>{r.objective ?? 'To be filled from the PSI record.'}</dd>
                  <dt className="text-muted">Fuels / materials</dt>
                  <dd>{r.fuels.join(', ') || 'no data'}</dd>
                  <dt className="text-muted">O₂ (ambient)</dt>
                  <dd>{rangeText(r.ranges.x_o2, (v) => v * 100, 0, '%')}</dd>
                  <dt className="text-muted">Pressure</dt>
                  <dd>{rangeText(r.ranges.pressure_kpa, kpaToPsi, 1, ' psi')}</dd>
                  <dt className="text-muted">Airflow</dt>
                  <dd>{rangeText(r.ranges.flow_cm_s, (v) => v, 1, ' cm/s')}</dd>
                  <dt className="text-muted">Varied</dt>
                  <dd>{r.varied_vars.join(', ') || '—'}</dd>
                  <dt className="text-muted">Held fixed</dt>
                  <dd>{r.fixed_vars.join(', ') || '—'}</dd>
                  <dt className="text-muted">Tests loaded</dt>
                  <dd>
                    {r.n_tests} · usable outcomes {pct(r.usable_fraction)}
                  </dd>
                  <dt className="text-muted">O₂ supply</dt>
                  <dd>{r.oxygen_location ?? 'unknown'}</dd>
                  <dt className="text-muted">Notes</dt>
                  <dd>{r.notes || '—'}</dd>
                  <dt className="text-muted">Sources</dt>
                  <dd>{r.source_refs.join('; ') || 'Add PSI DOI / NTRS IDs'}</dd>
                </dl>
              )}

              <BriefView brief={briefs[r.investigation_id]} />
            </Card>
          ))
        )}
      </div>
    </div>
  )
}

function BriefView({ brief }: { brief?: AgentResponse | string | 'loading' }) {
  if (!brief) return null
  if (brief === 'loading') return <p className="mt-4 text-sm text-muted">Retrieving evidence…</p>
  if (typeof brief === 'string') {
    return <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{brief}</p>
  }

  const sources = [...new Set(brief.evidence.filter((e) => !e.is_mock).map((e) => e.provenance.url ?? e.source_id))]
  return (
    <div className="mt-4 rounded-xl border border-line bg-base/60 p-4 text-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className="font-semibold">Evidence brief</span>
        <Pill tone={brief.verification.passed ? 'accent' : 'default'}>{brief.verification.status}</Pill>
      </div>
      <p className="whitespace-pre-line">{brief.answer}</p>
      {sources.length > 0 && (
        <ol className="mt-3 space-y-1 text-xs text-muted">
          {sources.map((ref) => (
            <li key={ref} className="break-all">
              {ref.startsWith('http') ? (
                <a href={ref} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  {ref}
                </a>
              ) : (
                <span className="font-mono">{ref}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function CompareTool() {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [result, setResult] = useState<CompareResponse | null>(null)
  const [error, setError] = useState('')

  async function run() {
    try {
      setResult(await api.compare(a.trim(), b.trim()))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const tone = result?.status === 'controlled' ? 'info' : result?.status === 'invalid' ? 'error' : 'warn'

  return (
    <Card title="Controlled comparison">
      <p className="mb-3 text-xs text-muted">Test IDs, or INVESTIGATION/TEST_ID if ambiguous.</p>
      <input
        value={a}
        onChange={(e) => setA(e.target.value)}
        placeholder="Test A"
        className="mb-2 w-full rounded-lg border border-line bg-base px-3 py-1.5 text-sm"
      />
      <input
        value={b}
        onChange={(e) => setB(e.target.value)}
        placeholder="Test B"
        className="mb-3 w-full rounded-lg border border-line bg-base px-3 py-1.5 text-sm"
      />
      <button
        onClick={run}
        disabled={!a || !b}
        className="w-full rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-black disabled:opacity-40"
      >
        Compare
      </button>
      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {result && (
        <div className="mt-3">
          <Notice tone={tone}>{result.message}</Notice>
        </div>
      )}
    </Card>
  )
}
