'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { AgentResponse } from '@/lib/types'
import { useAppStore } from '@/store/useAppStore'
import { MiniMarkdown } from './MiniMarkdown'
import TelemetryAnalyzer from './TelemetryAnalyzer'
import { Card, Notice, Pill } from './ui'

const PRESETS: { id: string; label: string; task: (habitat: string) => string; useInputs: boolean }[] = [
  {
    id: 'habitat',
    label: 'Habitat fire-safety brief',
    useInputs: false,
    task: (h) => `Write an engineering brief on the fire-safety evidence most relevant to the ${h} habitat.`,
  },
  {
    id: 'conditions',
    label: 'Current sandbox conditions',
    useInputs: true,
    task: (h) =>
      `Assess fire behaviour for the current sandbox conditions in the ${h} habitat, including suppression options supported by the data.`,
  },
  {
    id: 'suppression',
    label: 'Suppression evidence',
    useInputs: true,
    task: () =>
      'Summarize what the data shows about suppression: CO2 and helium dilution, airflow reduction and oxygen reduction.',
  },
  {
    id: 'gaps',
    label: 'Evidence gaps & next experiments',
    useInputs: false,
    task: (h) => `Identify the most important untested conditions for the ${h} habitat and recommend next experiments.`,
  },
]

export default function AgentBrief() {
  const { habitatKey, habitats, family, inputs, agentTask, setAgentTask } = useAppStore()
  const habitatLabel = habitats.find((h) => h.key === habitatKey)?.label ?? habitatKey
  const [task, setTask] = useState(PRESETS[0].task(habitatLabel))
  const [useInputs, setUseInputs] = useState(false)
  const [result, setResult] = useState<AgentResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (agentTask) {
      setTask(agentTask)
      setUseInputs(true)
      setAgentTask(null)
    }
  }, [agentTask, setAgentTask])

  async function run() {
    setLoading(true)
    setError('')
    try {
      setResult(
        await api.agent({
          task,
          habitat: habitatKey,
          family: useInputs ? family : null,
          inputs: useInputs ? inputs[family] : null,
        }),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <Card title="AI engineering-brief agent">
          <div className="mb-3 grid gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setTask(p.task(habitatLabel))
                  setUseInputs(p.useInputs)
                }}
                className="rounded-lg border border-line px-3 py-1.5 text-left text-sm hover:border-accent"
              >
                {p.label}
              </button>
            ))}
          </div>
          <textarea
            value={task}
            onChange={(e) => setTask(e.target.value)}
            rows={5}
            className="w-full rounded-lg border border-line bg-base px-3 py-2 text-sm"
          />
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={useInputs} onChange={(e) => setUseInputs(e.target.checked)} />
            Include current sandbox conditions ({family.replace('_', ' ')})
          </label>
          <p className="mt-2 text-xs text-muted">Habitat: {habitatLabel}. Change it in the header.</p>
          <button
            onClick={run}
            disabled={loading || task.trim().length < 3}
            className="mt-3 w-full rounded-lg bg-accent px-3 py-2 text-sm font-medium text-black disabled:opacity-40"
          >
            {loading ? 'Agent is gathering evidence…' : 'Run agent'}
          </button>
        </Card>

        <Card
          title="Engineering brief"
          actions={
            result && (
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={result.mode === 'agent' ? 'accent' : 'default'}>{result.mode}</Pill>
                {result.model && <Pill>{result.model}</Pill>}
                <Pill tone={result.grounding.ok ? 'accent' : 'warn'}>
                  {result.grounding.ok ? 'All numbers traced to tools' : 'Unverified numbers'}
                </Pill>
              </div>
            )
          }
        >
          {error && <Notice tone="error">{error}</Notice>}
          {!result && !error && (
            <p className="text-sm text-muted">Pick a preset or write a task, then run the agent.</p>
          )}
          {result && (
            <>
              {result.warnings.map((w) => (
                <div key={w} className="mb-3">
                  <Notice tone="warn">{w}</Notice>
                </div>
              ))}
              {!result.grounding.ok && (
                <div className="mb-3">
                  <Notice tone="warn">
                    Numbers not found in tool outputs: {result.grounding.ungrounded.join(', ')}
                  </Notice>
                </div>
              )}
              <MiniMarkdown text={result.answer} />
              <details className="mt-5 rounded-xl border border-line bg-base/60 p-3 text-sm">
                <summary className="cursor-pointer text-muted">Agent steps ({result.steps} tool calls)</summary>
                <ol className="mt-3 space-y-2">
                  {result.trace.map((s, i) => (
                    <li key={i} className="text-xs">
                      <span className="font-mono text-accent">{s.tool}</span>
                      <span className="text-muted"> · {JSON.stringify(s.input)}</span>
                      <div className="text-ink/80">→ {s.summary}</div>
                    </li>
                  ))}
                </ol>
              </details>
              <p className="mt-3 text-xs text-muted">Research decision support, not a certified safety rating.</p>
            </>
          )}
        </Card>
      </div>

      <TelemetryAnalyzer />
    </div>
  )
}
