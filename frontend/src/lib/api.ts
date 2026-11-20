import type {
  AgentRequest,
  AgentResponse,
  AgentStreamEvent,
  CompareResponse,
  EnvelopeResponse,
  Habitat,
  InvestigationSummary,
  ModelCardEntry,
  PredictRequest,
  PredictResponse,
  ProvenanceResponse,
  DatasetInfo, ModelDataInfo,
  RankedInvestigation,
  SafetyFunction,
  TelemetryResponse,
  Weights,
  SafetyEvidence,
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

async function send<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    // Only requests with a body need Content-Type. On a GET it would force a CORS preflight
    // (an extra OPTIONS round trip) whenever the API is on another origin, as in production.
    headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...(init?.headers ?? {}) },
  })
  if (!res.ok) await parseError(res)
  return res.json() as Promise<T>
}

// GET responses are reference data that only change when the server is redeployed, so each one is
// fetched at most once per page load and shared (also by requests made while the first is in flight).
// Failed requests are not cached. Callers get their own copy, so mutating a result is safe.
const getCache = new Map<string, Promise<unknown>>()

function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase()
  if (method !== 'GET') return send<T>(path, init)
  let pending = getCache.get(path)
  if (!pending) {
    pending = send<unknown>(path, init)
    pending.catch(() => getCache.delete(path))
    getCache.set(path, pending)
  }
  return pending.then((value) => structuredClone(value) as T)
}

/** Reference data the dashboard tabs need; preloaded so switching tabs does not wait for the server. */
export const DASHBOARD_DATA = ['/api/investigations', '/api/safety-evidence', '/api/habitats', '/api/datasets', '/api/model-card', '/api/provenance', '/api/envelope']

/** Start loading reference data in the background so later views render without waiting. */
export function preload(...paths: string[]): void {
  paths.forEach((path) => { request(path).catch(() => {}) })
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
  datasets: () => request<DatasetInfo[]>('/api/datasets'),
  datasetUrl: (file: string) => `${BASE}/api/datasets/${encodeURIComponent(file)}`,
  modelData: () => request<ModelDataInfo[]>('/api/model-data'),
  modelDataUrl: (id: string) => `${BASE}/api/model-data/${encodeURIComponent(id)}.csv`,
  /** Raw CSV text of a cleaned NASA PSI table (parsed in the browser like an uploaded file). */
  datasetText: async (file: string): Promise<string> => {
    const res = await fetch(`${BASE}/api/datasets/${encodeURIComponent(file)}`)
    if (!res.ok) throw new Error(`Could not load ${file} (${res.status})`)
    return res.text()
  },
  safetyEvidence: () => request<SafetyEvidence>('/api/safety-evidence'),

  habitats: () => request<Habitat[]>('/api/habitats'),

  investigations: async (family?: string): Promise<InvestigationSummary[]> => {
    const items = await request<Partial<InvestigationSummary>[]>(`/api/investigations${qs({ family })}`)
    if (!Array.isArray(items)) throw new Error('Investigation service returned an unexpected response.')
    return items.map((item) => ({
      ...item,
      investigation_id: String(item.investigation_id ?? ''),
      family: (item.family ?? 'unknown') as InvestigationSummary['family'],
      hardware: String(item.hardware ?? 'Not reported'),
      platform: item.platform ?? null,
      fuel_phase: item.fuel_phase ?? null,
      safety_functions: Array.isArray(item.safety_functions) ? item.safety_functions : [],
      material_class: item.material_class ?? '',
      oxygen_location: item.oxygen_location ?? null,
      objective: item.objective ?? null,
      notes: item.notes ?? '',
      source_refs: Array.isArray(item.source_refs) ? item.source_refs : [],
      n_tests: typeof item.n_tests === 'number' ? item.n_tests : 0,
      usable_fraction: item.usable_fraction ?? null,
      ranges: item.ranges ?? { x_o2: null, pressure_kpa: null, flow_cm_s: null },
      fuels: Array.isArray(item.fuels) ? item.fuels : [],
      varied_vars: Array.isArray(item.varied_vars) ? item.varied_vars : [],
      fixed_vars: Array.isArray(item.fixed_vars) ? item.fixed_vars : [],
    }))
  },

  rank: async (habitat: string, weights: Weights, functions: SafetyFunction[]) => {
    const records = await request<Array<RankedInvestigation & { title?: string; breakdown: Record<string, number>; weights: Record<string, number> }>>(
      `/api/rank${qs({ habitat, weights: JSON.stringify({ atmos: weights.S_atm, material: weights.S_mat, scale: weights.S_scale, data: weights.S_data, function: weights.S_func }), functions: functions.join(',') })}`,
    )
    const keys = { S_atm: 'atmos', S_mat: 'material', S_scale: 'scale', S_data: 'data', S_func: 'function' } as const
    return records.map((item) => ({
      ...item,
      n_tests: item.n_tests ?? 0,
      flags: Array.isArray(item.flags) ? item.flags : [],
      safety_functions: Array.isArray(item.safety_functions) ? item.safety_functions : [],
      breakdown: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, item.breakdown?.[v] ?? item.breakdown?.[k] ?? null])) as RankedInvestigation['breakdown'],
      weights: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, item.weights?.[v] ?? item.weights?.[k] ?? null])) as Weights,
    })) as RankedInvestigation[]
  },

  predict: (body: PredictRequest) =>
    request<PredictResponse>('/api/predict', { method: 'POST', body: JSON.stringify(body) }),

  envelope: (flowMin?: number | null, flowMax?: number | null) =>
    request<EnvelopeResponse>(`/api/envelope${qs({ flow_min: flowMin, flow_max: flowMax })}`),

  compare: (a: string, b: string) =>
    request<CompareResponse>(`/api/compare${qs({ test_a: a, test_b: b })}`),

  agent: (body: AgentRequest) =>
    request<AgentResponse>('/api/agent', { method: 'POST', body: JSON.stringify(body) }),

  /** Streams POST /api/agent/stream; calls `onEvent` for each event and resolves when the stream ends. */
  agentStream: async (body: AgentRequest, onEvent: (event: AgentStreamEvent) => void, signal?: AbortSignal) => {
    const res = await fetch(`${BASE}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      signal,
    })
    if (!res.ok || !res.body) await parseError(res)
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    const consume = (frame: string) => {
      for (const line of frame.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue
        try {
          onEvent(JSON.parse(line.slice(5).trim()) as AgentStreamEvent)
        } catch {
          /* ignore malformed frames */
        }
      }
    }
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop() ?? ''
      frames.forEach(consume)
    }
    buffer += decoder.decode()
    if (buffer.trim()) consume(buffer)
  },

  telemetry: async (file: File, meta: { investigation_id: string; test_id: string; source_ref: string }) => {
    const form = new FormData()
    form.append('file', file)
    Object.entries(meta).forEach(([k, v]) => form.append(k, v))
    const res = await fetch(`${BASE}/api/telemetry`, { method: 'POST', body: form })
    if (!res.ok) await parseError(res)
    return res.json() as Promise<TelemetryResponse>
  },

  modelCard: () => request<ModelCardEntry[]>('/api/model-card'),

  provenance: () => request<ProvenanceResponse>('/api/provenance'),
}
