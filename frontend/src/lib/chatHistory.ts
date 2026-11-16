import type { ChatMessage } from '@/store/useAppStore'

/** A saved chat. Conversations live in this browser's localStorage only. */
export interface Conversation {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: ChatMessage[]
}

const CHATS_KEY = 'fif-chat-history-v1'
const PREFS_KEY = 'fif-chat-prefs-v1'

export const PANEL_MIN_WIDTH = 30 // % of the viewport
export const PANEL_MAX_WIDTH = 55
const PANEL_DEFAULT_WIDTH = 34

interface Prefs {
  activeId?: string | null
  open?: boolean
  width?: number
}

function readPrefs(): Prefs {
  try {
    const value = JSON.parse(window.localStorage.getItem(PREFS_KEY) || '{}')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

function writePrefs(patch: Prefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }))
  } catch {
    /* storage unavailable (private browsing): keep the in-memory state only */
  }
}

function readChats(): Conversation[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(CHATS_KEY) || '[]')
    return Array.isArray(value) ? value.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages)) : []
  } catch {
    return []
  }
}

export const chatHistory = {
  /** All conversations, most recently updated first. */
  list(): Conversation[] {
    return readChats().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  },
  /** Saves (inserts or replaces) a conversation. Returns false when storage is unavailable. */
  save(conversation: Conversation): boolean {
    try {
      const all = readChats().filter((c) => c.id !== conversation.id)
      window.localStorage.setItem(CHATS_KEY, JSON.stringify([conversation, ...all]))
      return true
    } catch {
      return false
    }
  },
  remove(id: string): boolean {
    try {
      window.localStorage.setItem(CHATS_KEY, JSON.stringify(readChats().filter((c) => c.id !== id)))
      return true
    } catch {
      return false
    }
  },
  activeId: () => readPrefs().activeId ?? null,
  setActiveId: (activeId: string | null) => writePrefs({ activeId }),
  panelOpen: () => readPrefs().open ?? false,
  setPanelOpen: (open: boolean) => writePrefs({ open }),
  width(): number {
    const w = Number(readPrefs().width)
    return w >= PANEL_MIN_WIDTH && w <= PANEL_MAX_WIDTH ? w : PANEL_DEFAULT_WIDTH
  },
  setWidth: (width: number) => writePrefs({ width: Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, width)) }),
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/** A conversation title from its first question. */
export function titleFrom(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > 52 ? `${clean.slice(0, 52)}…` : clean || 'New conversation'
}
