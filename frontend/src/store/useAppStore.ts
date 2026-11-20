import { create } from 'zustand'
import type { AgentResponse, Habitat, Inputs, ModelFamily, SafetyFunction } from '@/lib/types'
import { psiToKpa } from '@/lib/units'

export type Tab = 'evidence' | 'ranking' | 'scenario' | 'data' | 'systems' | 'methods'
export type GravityView = 'micro' | 'moon' | 'mars' | 'earth'
export type Audience = 'engineer' | 'student'

/** One tool call the agent made while answering, as shown in the chat. */
export interface ChatStep {
  id: string
  tool: string
  detail: string
  status: 'running' | 'done' | 'failed'
  summary?: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'error'
  content: string
  createdAt?: string
  response?: AgentResponse
  includedInputs?: boolean
  steps?: ChatStep[]
}

const ISS_KPA = psiToKpa(14.7)

// User inputs only (not NASA data). Fuel is chosen from fuels found in the loaded PSI tables.
export const DEFAULT_INPUTS: Record<ModelFamily, Inputs> = {
  droplet: { fuel_name: null, x_o2: 0.21, pressure_kpa: ISS_KPA, x_co2: 0, x_he: 0, d0_mm: 3 },
  flow_duct: {
    fuel_name: 'pmma',
    x_o2: 0.21,
    pressure_kpa: ISS_KPA,
    flow_cm_s: 10,
    flow_direction: 'opposed',
    thickness_mm: 1,
    density_kg_m3: null,
  },
  gaseous: { fuel_name: 'propane', x_o2: 0.21, pressure_kpa: ISS_KPA, fuel_flow_mg_s: 1, fuel_fraction: 0.3 },
  // Typical CFI-G inverse flame: 85% O2 from the burner into ethane/N2 (median ethane test).
  oxygen_fed: { fuel_name: 'ethane', burner_x_o2: 0.85, pressure_kpa: ISS_KPA, fuel_fraction: 0.2, o2_flow_mg_s: 3.7,
    adiabatic_flame_temp_k: 2760, stoichiometric_mixture_fraction: 0.53 },
  spacecraft_scale: {
    fuel_name: null,
    x_o2: 0.21,
    pressure_kpa: ISS_KPA,
    flow_cm_s: 20,
    thickness_mm: 1,
    density_kg_m3: null,
  },
}

interface AppState {
  tab: Tab
  evidenceQuery: string
  setEvidenceQuery: (query: string) => void
  setTab: (tab: Tab) => void
  habitats: Habitat[]
  setHabitats: (habitats: Habitat[]) => void
  habitatKey: string
  setHabitatKey: (key: string) => void
  audience: Audience
  setAudience: (audience: Audience) => void
  family: ModelFamily
  setFamily: (family: ModelFamily) => void
  inputs: Record<ModelFamily, Inputs>
  setInputs: (family: ModelFamily, patch: Inputs) => void
  functions: SafetyFunction[]
  toggleFunction: (f: SafetyFunction) => void
  setFunctions: (functions: SafetyFunction[]) => void
  gravityView: GravityView
  setGravityView: (view: GravityView) => void

  // Chat side panel (conversations are kept by the panel in localStorage)
  chatOpen: boolean
  setChatOpen: (open: boolean) => void
  /** Opens the chat; a given message is sent automatically, with the Fire scenarios conditions unless withInputs is false. */
  openChat: (message?: string, withInputs?: boolean) => void
  pendingChat: string | null
  pendingChatInputs: boolean
  setPendingChat: (message: string | null) => void
}

export const useAppStore = create<AppState>((set) => ({
  tab: 'evidence',
  setTab: (tab) => set({ tab }),
  evidenceQuery: '',
  setEvidenceQuery: (evidenceQuery) => set({ evidenceQuery }),

  habitats: [],
  setHabitats: (habitats) => set({ habitats }),

  habitatKey: 'moon_base',
  setHabitatKey: (habitatKey) => set({ habitatKey }),

  audience: 'engineer',
  setAudience: (audience) => set({ audience }),

  family: 'droplet',
  setFamily: (family) => set({ family }),

  inputs: DEFAULT_INPUTS,
  setInputs: (family, patch) =>
    set((s) => ({ inputs: { ...s.inputs, [family]: { ...s.inputs[family], ...patch } } })),

  functions: ['prevention', 'detection', 'suppression'],
  setFunctions: (functions) => set({ functions }),
  toggleFunction: (f) =>
    set((s) => ({
      functions: s.functions.includes(f) ? s.functions.filter((x) => x !== f) : [...s.functions, f],
    })),

  gravityView: 'micro',
  setGravityView: (gravityView) => set({ gravityView }),

  chatOpen: false,
  setChatOpen: (chatOpen) => set({ chatOpen }),
  openChat: (message, withInputs = true) => set({ chatOpen: true, pendingChat: message ?? null, pendingChatInputs: withInputs }),
  pendingChat: null,
  pendingChatInputs: true,
  setPendingChat: (pendingChat) => set({ pendingChat }),
}))
