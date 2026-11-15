import type {
  AgentRequest,
  AgentResponse,
  BriefResponse,
  CompareResponse,
  EnvelopeResponse,
  Habitat,
  InvestigationSummary,
  ModelCardEntry,
  PredictRequest,
  PredictResponse,
  ProvenanceEntry,
  RankedInvestigation,
  SafetyFunction,
  TelemetryResponse,
  Weights,
} from './types'

// Same-origin by default: Next.js proxies /api to the FastAPI service.
const BASE = process.env.NEXT_PUBLIC_API_BASE || ''

async function parseError(res: Response): Promise<never> {
  let detail = `Request failed (${res.status})`
  try {
    const body = await res.json()
    if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
  } catch {
    /* keep default message */
  }
  throw new Error(detail)
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) await parseError(res)
  return res.json() as Promise<T>
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') search.set(k, String(v))
  })
  const s = search.toString()
  return s ? `?${s}` : ''
}

export const api = {
  habitats: () => request<Habitat[]>('/api/habitats'),

  investigations: (family?: string) =>
    request<InvestigationSummary[]>(`/api/investigations${qs({ family })}`),

  rank: (habitat: string, weights: Weights, functions: SafetyFunction[]) =>
    request<RankedInvestigation[]>(
      `/api/rank${qs({ habitat, weights: JSON.stringify(weights), functions: functions.join(',') })}`,
    ),

  predict: (body: PredictRequest) =>
    request<PredictResponse>('/api/predict', { method: 'POST', body: JSON.stringify(body) }),

  envelope: (flowMin?: number | null, flowMax?: number | null) =>
    request<EnvelopeResponse>(`/api/envelope${qs({ flow_min: flowMin, flow_max: flowMax })}`),

  compare: (a: string, b: string) =>
    request<CompareResponse>(`/api/compare${qs({ test_a: a, test_b: b })}`),

  brief: (question: string, investigationId?: string) =>
    request<BriefResponse>('/api/brief', {
      method: 'POST',
      body: JSON.stringify({ question, investigation_id: investigationId ?? null }),
    }),

  agent: (body: AgentRequest) =>
    request<AgentResponse>('/api/agent/brief', { method: 'POST', body: JSON.stringify(body) }),

  telemetry: async (file: File, meta: { investigation_id: string; test_id: string; source_ref: string }) => {
    const form = new FormData()
    form.append('file', file)
    Object.entries(meta).forEach(([k, v]) => form.append(k, v))
    const res = await fetch(`${BASE}/api/telemetry`, { method: 'POST', body: form })
    if (!res.ok) await parseError(res)
    return res.json() as Promise<TelemetryResponse>
  },

  modelCard: () => request<ModelCardEntry[]>('/api/model-card'),

  provenance: () => request<ProvenanceEntry[]>('/api/provenance'),
}
