'use client'

import { usePathname } from 'next/navigation'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { MiniMarkdown, numberUrls, type Citation } from '@/components/MiniMarkdown'
import { api } from '@/lib/api'
import { chatHistory, newId, PANEL_MAX_WIDTH, PANEL_MIN_WIDTH, titleFrom, type Conversation } from '@/lib/chatHistory'
import { buildPageContext, FAMILY_LABELS, SUGGESTIONS } from '@/lib/pageContext'
import type { AgentResponse, AgentStreamEvent, ChatTurn } from '@/lib/types'
import { useAppStore, type ChatMessage, type ChatStep } from '@/store/useAppStore'

const MAX_HISTORY = 6
const MAX_TURN_CHARS = 4000
// Backend AgentRequest.question is limited to 4000 characters.
const MAX_QUESTION_CHARS = 4000
const EXPANDED_WIDTH = 50
const DESKTOP_QUERY = '(min-width: 1024px)'

const TOOL_STATUS: Record<string, string> = {
  search_documents: 'Searching documents…',
  search_investigations: 'Looking up investigations…',
  query_experimental_data: 'Querying experimental data…',
  compare_experiments: 'Comparing experiments…',
  run_scientific_analysis: 'Running analysis…',
  verify_evidence: 'Checking evidence…',
}

/** Names for each tool in the step list (the Microgravity Combustion Toolkit tools included). */
const TOOL_LABEL: Record<string, string> = {
  search_documents: 'Searched research documents',
  search_investigations: 'Looked up NASA investigations',
  query_experimental_data: 'Queried PSI test data',
  compare_experiments: 'Compared experiments',
  run_scientific_analysis: 'Ran a data analysis',
  verify_evidence: 'Checked the evidence',
  convert_pressure: 'Converted pressure',
  normalize_oxygen: 'Normalized oxygen fraction',
  calculate_partial_o2: 'Calculated O₂ partial pressure',
  classify_gravity: 'Classified gravity level',
  compare_atmospheres: 'Compared atmospheres',
  calculate_d2_burning_time: 'Calculated droplet burning time',
  calculate_d2_diameter: 'Calculated droplet diameter',
  validate_conditions: 'Checked test conditions',
}
const toolLabel = (tool: string) => TOOL_LABEL[tool] ?? tool.replace(/_/g, ' ')

/** The tool's main inputs as one short line, e.g. the search query or the investigations compared. */
function inputDetail(input: unknown): string {
  if (!input || typeof input !== 'object') return ''
  const values = Object.entries(input as Record<string, unknown>)
    .filter(([key]) => !['k', 'top_k', 'limit', 'max_results'].includes(key))
    .flatMap(([, v]) => (Array.isArray(v) ? v : [v]))
    .filter((v) => typeof v === 'string' || typeof v === 'number')
    .map(String)
  const text = values.slice(0, 4).join(' · ')
  return text.length > 90 ? `${text.slice(0, 89)}…` : text
}

/** "groq/openai/gpt-oss-120b" -> "Groq · gpt-oss-120b"; "gpt-6-luna" -> "OpenAI · gpt-6-luna". */
function modelLabel(model: string): string {
  const [head, ...rest] = model.split('/')
  const vendors: Record<string, string> = { groq: 'Groq', openai: 'OpenAI', openrouter: 'OpenRouter', ollama: 'Ollama', dashscope: 'Qwen' }
  if (vendors[head] && rest.length) return `${vendors[head]} · ${rest[rest.length - 1]}`
  return model.startsWith('gpt') ? `OpenAI · ${model}` : model
}

function StepList({ steps }: { steps: ChatStep[] }) {
  return (
    <ol className="space-y-1.5">
      {steps.map((step) => (
        <li key={step.id} className="flex items-start gap-2 text-sm">
          <span aria-hidden className={`mt-[3px] grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] ${
            step.status === 'running' ? 'border border-accent/60' : step.status === 'failed' ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
            {step.status === 'running' ? <span className="chat-dot h-1.5 w-1.5 rounded-full bg-accent" /> : step.status === 'failed' ? '!' : '✓'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-ink">{toolLabel(step.tool)}</span>
            {step.detail && <span className="block truncate text-xs text-muted" title={step.detail}>{step.detail}</span>}
          </span>
          <span className="sr-only">{step.status}</span>
        </li>
      ))}
    </ol>
  )
}

function ChatIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 12c0-4.4 3.6-8 8-8s8 3.6 8 8-3.6 8-8 8c-1.3 0-2.6-.3-3.7-.9L4 20l.9-3.9C4.3 14.9 4 13.5 4 12Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M9 10.5h6M9 13.5h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function CloseIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function SendIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 12h14M12 5l7 7-7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Small outline icons for the panel controls, in the same stroke style as the icons above. */
function Glyph({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
const ICONS = {
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  newChat: 'M12 5v14M5 12h14',
  expand: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  collapse: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  back: 'M15 6l-6 6 6 6',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  rename: 'M4 20h4L19 9l-4-4L4 16v4ZM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  check: 'M5 12l5 5 9-10',
  stop: 'M7 7h10v10H7z',
}

const VERIFICATION_LABELS: Record<string, string> = {
  source_presence_checked: 'From sources',
  calculated: 'Calculated',
  insufficient_evidence: 'General answer',
  unsupported: 'Worth a check',
  not_verified: 'Worth a check',
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

function AssistantBubble({ message }: { message: ChatMessage }) {
  const r = message.response
  const model = r && typeof r.metadata.model === 'string' ? r.metadata.model : null
  // Number each URL the answer cites; the title comes from the retrieved source with that URL.
  const titles = new Map((r?.evidence ?? []).filter((e) => e.provenance.url).map((e) => [e.provenance.url, e.source_title]))
  const citations = new Map<string, Citation>(
    [...numberUrls(message.content)].map(([url, n]) => [url, { n, title: titles.get(url) ?? hostname(url) }]),
  )
  // Without inline citations, fall back to naming the retrieved sources.
  const retrieved = r ? [...new Map(r.evidence.filter((e) => !e.is_mock).map((e) => [e.source_id, e])).values()] : []
  return (
    <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-line bg-surface px-4 py-3">
      <MiniMarkdown text={message.content} citations={citations} className="text-[1rem]" />
      {r && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          {model && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-accent" title={model}>{modelLabel(model)}</span>}
          <span
            className={`rounded-full px-2 py-0.5 ${
              r.verification.passed ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {VERIFICATION_LABELS[r.verification.status] ?? r.verification.status}
          </span>
        </div>
      )}
      {message.steps && message.steps.length > 0 && (
        <details className="group mt-3 rounded-lg border border-line/60 px-3 py-2">
          <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-widest text-muted hover:text-ink">
            Tools used · {message.steps.length}
          </summary>
          <div className="mt-2"><StepList steps={message.steps} /></div>
        </details>
      )}
      {r && (r.verification.notes.length > 0 || r.errors.length > 0) && (
        <p className="mt-2 text-xs text-amber-300">{[...r.verification.notes, ...r.errors].join(' ')}</p>
      )}
      {(citations.size > 0 || retrieved.length > 0) && (
        <div className="mt-3 border-t border-line/60 pt-2">
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">Resources</p>
          {citations.size > 0 ? (
            <ol className="space-y-1.5 text-sm text-muted">
              {[...citations].map(([url, c]) => (
                <li key={url} className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent/15 px-1 text-xs font-semibold text-accent">
                    {c.n}
                  </span>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
                    {c.title}
                  </a>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">{retrieved.map((e) => e.source_title).join(' · ')}</p>
          )}
        </div>
      )}
    </div>
  )
}

function IconButton({
  label,
  onClick,
  children,
  className = '',
  disabled,
}: {
  label: string
  onClick: () => void
  children: ReactNode
  className?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-ink/5 hover:text-ink disabled:opacity-30 ${className}`}
    >
      {children}
    </button>
  )
}

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))

export default function ChatWidget() {
  const {
    chatOpen,
    setChatOpen,
    pendingChat,
    pendingChatInputs,
    setPendingChat,
    habitatKey,
    habitats,
    setHabitats,
    family,
    inputs,
    tab,
    gravityView,
  } = useAppStore()
  const pathname = usePathname() ?? '/'

  const [chats, setChats] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historySearch, setHistorySearch] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [draft, setDraft] = useState('')
  const [includeInputs, setIncludeInputs] = useState(false)
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState('')
  const [streamText, setStreamText] = useState('')
  const [steps, setSteps] = useState<ChatStep[]>([])
  // Questions left under the server's per-user limit, as last reported by the server.
  const [quota, setQuota] = useState<{ remaining: number; limit: number } | null>(null)
  const [storageError, setStorageError] = useState(false)
  const [width, setWidth] = useState(34)
  const [expanded, setExpanded] = useState(false)
  const [resizing, setResizing] = useState(false)
  const [isDesktop, setIsDesktop] = useState(false)

  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fabRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const stickRef = useRef(true)

  const habitat = habitats.find((h) => h.key === habitatKey)
  const context = buildPageContext({
    pathname,
    tab,
    habitat,
    habitatKey,
    gravityView,
    family,
    inputs: inputs[family],
    includeInputs,
  })
  const activeChat = chats.find((c) => c.id === activeId) ?? null
  const messages = activeChat?.messages ?? []
  const panelWidth = expanded ? EXPANDED_WIDTH : width
  const filteredChats = useMemo(() => {
    const q = historySearch.trim().toLowerCase()
    return q ? chats.filter((c) => c.title.toLowerCase().includes(q)) : chats
  }, [chats, historySearch])

  // Restore saved conversations, the active chat, the panel width and whether it was open.
  useEffect(() => {
    const saved = chatHistory.list()
    const preferred = chatHistory.activeId()
    setChats(saved)
    setActiveId(saved.some((c) => c.id === preferred) ? preferred : (saved[0]?.id ?? null))
    setWidth(chatHistory.width())
    if (chatHistory.panelOpen()) setChatOpen(true)
  }, [setChatOpen])

  useEffect(() => {
    chatHistory.setPanelOpen(chatOpen)
  }, [chatOpen])

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY)
    const sync = () => setIsDesktop(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Docked on wide screens: the page gets right padding (and the fixed header a right offset)
  // equal to the panel, so content sits beside it instead of underneath.
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--chat-dock', chatOpen && isDesktop ? `${panelWidth}vw` : '0px')
    // Canvases and charts size themselves on resize; nudge them after the padding transition.
    const t = window.setTimeout(() => window.dispatchEvent(new Event('resize')), resizing ? 0 : 320)
    return () => window.clearTimeout(t)
  }, [chatOpen, isDesktop, panelWidth, resizing])
  useEffect(
    () => () => {
      document.documentElement.style.removeProperty('--chat-dock')
    },
    [],
  )

  // On small screens the panel covers the page; stop the page behind it from scrolling.
  useEffect(() => {
    if (!chatOpen || isDesktop) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [chatOpen, isDesktop])

  // Scenario conditions are included by default while on the scenarios tab.
  useEffect(() => {
    setIncludeInputs(context.section === 'scenario')
  }, [context.section])

  // The page header doesn't load habitats on the story page; fetch them for the context label.
  useEffect(() => {
    if (chatOpen && habitats.length === 0) {
      api.habitats().then(setHabitats).catch(() => {})
    }
  }, [chatOpen, habitats.length, setHabitats])

  const saveChat = useCallback((chat: Conversation) => {
    const ok = chatHistory.save(chat)
    setStorageError(!ok)
    setChats((current) => [chat, ...current.filter((c) => c.id !== chat.id)])
  }, [])

  const selectChat = useCallback((id: string | null) => {
    abortRef.current?.abort()
    setActiveId(id)
    chatHistory.setActiveId(id)
    setHistoryOpen(false)
    setHistorySearch('')
    setRenaming(null)
  }, [])

  const newChat = useCallback(() => {
    selectChat(null)
    setDraft('')
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [selectChat])

  const send = useCallback(
    async (text: string, withInputs: boolean) => {
      const content = text.trim()
      if (!content || sending) return

      const now = new Date().toISOString()
      const base: Conversation = activeChat ?? { id: newId(), title: titleFrom(content), createdAt: now, updatedAt: now, messages: [] }
      const history: ChatTurn[] = base.messages
        .filter((m) => m.role !== 'error')
        .slice(-MAX_HISTORY)
        .map((m) => ({ role: m.role as ChatTurn['role'], content: m.content.slice(0, MAX_TURN_CHARS) }))
      const userMessage: ChatMessage = { id: newId(), role: 'user', content, createdAt: now, includedInputs: withInputs }
      let chat: Conversation = { ...base, updatedAt: now, messages: [...base.messages, userMessage] }
      saveChat(chat)
      setActiveId(chat.id)
      chatHistory.setActiveId(chat.id)

      setDraft('')
      if (inputRef.current) inputRef.current.style.height = 'auto'
      setSending(true)
      setStatus('Thinking…')
      setStreamText('')
      setSteps([])
      let collected: ChatStep[] = []
      const updateSteps = (next: ChatStep[]) => {
        collected = next
        setSteps(next)
      }
      stickRef.current = true

      // /api/agent/stream takes only a question, so the page context travels as text.
      const pageContext = buildPageContext({
        pathname,
        tab,
        habitat,
        habitatKey,
        gravityView,
        family,
        inputs: inputs[family],
        includeInputs: withInputs,
      })
      const question = `${content}\n\nContext:\n${pageContext.text}`.slice(0, MAX_QUESTION_CHARS)

      const controller = new AbortController()
      abortRef.current = controller
      let response: AgentResponse | null = null
      let failure: string | null = null
      try {
        await api.agentStream(
          { question, history },
          (event: AgentStreamEvent) => {
            if (event.event === 'usage') {
              setQuota({ remaining: event.remaining, limit: event.limit })
            } else if (event.event === 'route') {
              setStatus(event.selected_tools.includes('search_documents') ? 'Searching documents…' : 'Thinking…')
            } else if (event.event === 'tool_start') {
              setStatus(TOOL_STATUS[event.tool] ?? `Running ${event.tool}…`)
              setStreamText('') // text before a tool call is the model planning, not the answer
              updateSteps([...collected, { id: event.id ?? newId(), tool: event.tool, detail: inputDetail(event.input), status: 'running' }])
            } else if (event.event === 'tool_end') {
              setStatus('Reading results…')
              // Match by run id; without one, the oldest running call of the same tool.
              const index = collected.findIndex((s) => (event.id ? s.id === event.id : s.tool === event.tool && s.status === 'running'))
              if (index >= 0) {
                const status = event.summary === 'failed' ? 'failed' : 'done'
                updateSteps(collected.map((s, i) => (i === index ? { ...s, status, summary: event.summary } : s)))
              }
            } else if (event.event === 'token') {
              setStatus('Writing answer…')
              setStreamText((t) => t + event.text)
            } else if (event.event === 'final') {
              response = event.response
            } else if (event.event === 'error') {
              failure = event.error
            }
          },
          controller.signal,
        )
      } catch (e) {
        if (controller.signal.aborted) return
        failure = (e as Error).message
        if ((e as { status?: number }).status === 429) setQuota((q) => ({ remaining: 0, limit: q?.limit ?? 0 }))
      } finally {
        if (abortRef.current === controller) abortRef.current = null
        setSending(false)
        setStatus('')
        setStreamText('')
        setSteps([])
      }

      const done = new Date().toISOString()
      const final = response as AgentResponse | null
      const reply: ChatMessage = final
        ? { id: newId(), role: 'assistant', content: final.answer, createdAt: done, response: final,
            steps: collected.map((s) => (s.status === 'running' ? { ...s, status: 'done' as const } : s)) }
        : { id: newId(), role: 'error', content: failure ?? 'The agent stream ended without an answer.', createdAt: done }
      const latest = chatHistory.list().find((c) => c.id === chat.id) ?? chat
      chat = { ...latest, updatedAt: done, messages: [...latest.messages, reply] }
      saveChat(chat)
    },
    [sending, activeChat, saveChat, pathname, tab, habitat, habitatKey, gravityView, family, inputs],
  )

  // Messages queued by other parts of the app (e.g. the sandbox's "Ask the AI agent" button).
  useEffect(() => {
    if (chatOpen && pendingChat && !sending) {
      const message = pendingChat
      setPendingChat(null)
      setIncludeInputs(pendingChatInputs)
      void send(message, pendingChatInputs)
    }
  }, [chatOpen, pendingChat, pendingChatInputs, sending, setPendingChat, send])

  // Focus management: input on open, launcher on close.
  useEffect(() => {
    if (chatOpen) {
      requestAnimationFrame(() => inputRef.current?.focus())
    } else if (wasOpen.current) {
      fabRef.current?.focus()
    }
    wasOpen.current = chatOpen
  }, [chatOpen])

  // Esc closes the panel; Ctrl/⌘+Shift+A toggles it.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setChatOpen(!useAppStore.getState().chatOpen)
      } else if (e.key === 'Escape' && useAppStore.getState().chatOpen) {
        setChatOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setChatOpen])

  // Keep the newest message in view unless the user has scrolled up.
  useEffect(() => {
    const el = listRef.current
    if (el && stickRef.current) el.scrollTo({ top: el.scrollHeight, behavior: sending ? 'auto' : 'smooth' })
  }, [messages.length, sending, streamText, status, chatOpen, historyOpen])

  function beginResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isDesktop) return
    e.preventDefault()
    setResizing(true)
    let next = panelWidth
    const move = (ev: PointerEvent) => {
      next = Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, ((window.innerWidth - ev.clientX) / window.innerWidth) * 100))
      setExpanded(false)
      setWidth(next)
    }
    const end = () => {
      setResizing(false)
      chatHistory.setWidth(next)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
  }

  function resizeWithKeys(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, width + step))
    setExpanded(false)
    setWidth(next)
    chatHistory.setWidth(next)
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void send(draft, includeInputs)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send(draft, includeInputs)
    }
  }

  function retryFrom(index: number) {
    for (let i = index - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role === 'user') {
        void send(m.content, m.includedInputs ?? false)
        return
      }
    }
  }

  function deleteChat(chat: Conversation) {
    if (!window.confirm(`Delete “${chat.title}”? This cannot be undone.`)) return
    setStorageError(!chatHistory.remove(chat.id))
    const remaining = chats.filter((c) => c.id !== chat.id)
    setChats(remaining)
    if (activeId === chat.id) {
      setActiveId(remaining[0]?.id ?? null)
      chatHistory.setActiveId(remaining[0]?.id ?? null)
    }
  }

  function renameChat(chat: Conversation) {
    const title = renameValue.trim()
    if (title && title !== chat.title) saveChat({ ...chat, title })
    setRenaming(null)
  }

  return (
    <>
      {chatOpen && (
        <aside
          id="fire-agent-chat"
          aria-labelledby="fire-agent-title"
          style={isDesktop ? { width: `${panelWidth}vw`, minWidth: 340 } : undefined}
          className={`chat-panel fixed inset-0 z-[70] flex flex-col overflow-hidden bg-panel lg:inset-y-0 lg:left-auto lg:right-0 lg:border-l lg:border-line lg:shadow-[-12px_0_40px_-20px_rgba(0,0,0,0.8)] ${
            resizing ? 'select-none' : ''
          }`}
        >
          {/* Drag (or use arrow keys) to resize. */}
          <div
            role="separator"
            tabIndex={0}
            aria-label="Resize chat panel"
            aria-orientation="vertical"
            aria-valuemin={PANEL_MIN_WIDTH}
            aria-valuemax={PANEL_MAX_WIDTH}
            aria-valuenow={Math.round(panelWidth)}
            title="Drag to resize · arrow keys"
            onPointerDown={beginResize}
            onKeyDown={resizeWithKeys}
            className="group absolute inset-y-0 left-0 z-10 hidden w-2 cursor-col-resize touch-none items-center justify-center lg:flex"
          >
            <span className="h-24 w-1 rounded-full bg-line transition-colors group-hover:bg-muted group-focus-visible:bg-accent" />
          </div>

          <header className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent shadow-[0_0_12px_rgb(var(--color-accent))]" />
              <div className="min-w-0">
                <h2 id="fire-agent-title" className="font-display text-[1rem] font-semibold">
                  Prometheus AI
                </h2>
                <p className="truncate text-xs text-muted">Answers from NASA PSI & mission documents</p>
              </div>
            </div>
            <div className="flex items-center gap-0.5">
              <IconButton
                label={historyOpen ? 'Back to chat' : 'Chat history'}
                onClick={() => {
                  setHistorySearch('')
                  setHistoryOpen((v) => !v)
                }}
                className={historyOpen ? 'bg-ink/5 text-ink' : ''}
              >
                <Glyph d={ICONS.history} />
              </IconButton>
              <IconButton label="New chat" onClick={newChat}>
                <Glyph d={ICONS.newChat} />
              </IconButton>
              {isDesktop && (
                <IconButton label={expanded ? 'Restore panel width' : 'Expand panel'} onClick={() => setExpanded((v) => !v)}>
                  <Glyph d={expanded ? ICONS.collapse : ICONS.expand} />
                </IconButton>
              )}
              <IconButton label="Close chat (Esc)" onClick={() => setChatOpen(false)}>
                <CloseIcon size={18} />
              </IconButton>
            </div>
          </header>

          {historyOpen ? (
            <section aria-label="Chat history" className="flex min-h-0 flex-1 flex-col">
              <div className="border-b border-line/70 px-4 py-3">
                <label className="flex items-center gap-2 rounded-xl border border-line bg-base px-3 py-2 text-muted transition-colors focus-within:border-accent">
                  <Glyph d={ICONS.search} size={14} />
                  <span className="sr-only">Search chats</span>
                  <input
                    autoFocus
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search chats"
                    className="min-w-0 flex-1 bg-transparent text-[1rem] text-ink outline-none placeholder:text-muted/70"
                  />
                </label>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
                {filteredChats.length === 0 ? (
                  <p className="px-3 py-6 text-[1rem] text-muted">
                    {historySearch.trim() ? 'No chats match your search.' : 'No saved chats yet.'}
                  </p>
                ) : (
                  <ul className="space-y-0.5">
                    {filteredChats.map((chat) => (
                      <li
                        key={chat.id}
                        className={`flex items-center gap-1 rounded-xl px-1 transition-colors hover:bg-ink/5 ${
                          chat.id === activeId ? 'bg-ink/5' : ''
                        }`}
                      >
                        {renaming === chat.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault()
                              renameChat(chat)
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1 px-2 py-2"
                          >
                            <input
                              autoFocus
                              aria-label="Chat title"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onBlur={() => renameChat(chat)}
                              className="min-w-0 flex-1 rounded-lg border border-line bg-base px-2 py-1 text-sm outline-none focus:border-accent"
                            />
                            <IconButton label="Save title" onClick={() => renameChat(chat)}>
                              <Glyph d={ICONS.check} size={14} />
                            </IconButton>
                          </form>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => selectChat(chat.id)}
                              className="min-w-0 flex-1 px-2 py-2.5 text-left"
                            >
                              <span className="block truncate text-[1rem] text-ink/90">{chat.title}</span>
                              <span className="mt-0.5 block text-xs text-muted">{formatDate(chat.updatedAt)}</span>
                            </button>
                            <IconButton
                              label="Rename chat"
                              onClick={() => {
                                setRenaming(chat.id)
                                setRenameValue(chat.title)
                              }}
                            >
                              <Glyph d={ICONS.rename} size={14} />
                            </IconButton>
                            <IconButton label="Delete chat" onClick={() => deleteChat(chat)}>
                              <Glyph d={ICONS.trash} size={14} />
                            </IconButton>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          ) : (
            <>
              {/* What the agent can see: the current page, habitat and (optionally) sandbox inputs. */}
              <div className="flex items-center gap-2 border-b border-line/50 px-4 py-2 text-xs text-muted">
                {activeChat && (
                  <div className="flex min-w-0 max-w-[50%] shrink-0 items-center gap-1 border-r border-line/60 pr-2">
                    <IconButton label="Chat history" onClick={() => setHistoryOpen(true)} className="h-6 w-6">
                      <Glyph d={ICONS.back} size={14} />
                    </IconButton>
                    <span className="truncate" title={activeChat.title}>
                      {activeChat.title}
                    </span>
                  </div>
                )}
                <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5" title={context.text}>
                  <Glyph d={ICONS.eye} size={12} />
                  <span className="truncate">Viewing: {context.label}</span>
                </div>
              </div>

              <div
                ref={listRef}
                onScroll={(e) => {
                  const el = e.currentTarget
                  stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72
                }}
                className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4"
                aria-live="polite"
              >
                {messages.length === 0 && !sending && (
                  <div className="space-y-4">
                    <p className="text-[1rem] leading-relaxed text-ink/90">
                      Ask about fire safety in crewed habitats. I answer from NASA microgravity combustion data, can see
                      the page you are on, and show which sources I used.
                    </p>
                    <div className="flex flex-col gap-2">
                      {SUGGESTIONS[context.section].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void send(s, includeInputs)}
                          className="rounded-xl border border-line px-3 py-2.5 text-left text-[1rem] text-ink/90 transition-colors hover:border-accent"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m, i) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="flex justify-end">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5 text-[1rem] text-ink">
                        {m.content}
                        {m.includedInputs && <p className="mt-1 text-xs text-muted">with scenario conditions</p>}
                      </div>
                    </div>
                  ) : m.role === 'assistant' ? (
                    <div key={m.id} className="flex justify-start">
                      <AssistantBubble message={m} />
                    </div>
                  ) : (
                    <div key={m.id} className="flex justify-start">
                      <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-[1rem] text-red-200 [overflow-wrap:anywhere]">
                        Couldn’t reach the agent: {m.content}
                        <button type="button" onClick={() => retryFrom(i)} className="ml-2 underline underline-offset-2">
                          Retry
                        </button>
                      </div>
                    </div>
                  ),
                )}

                {sending && steps.length > 0 && (
                  <div className="flex justify-start">
                    <div className="w-full max-w-[92%] rounded-2xl rounded-bl-md border border-line/60 bg-surface/60 px-4 py-3">
                      <StepList steps={steps} />
                    </div>
                  </div>
                )}

                {sending && streamText && (
                  <div className="flex justify-start">
                    <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-line bg-surface px-4 py-3 opacity-80">
                      <MiniMarkdown text={streamText} className="text-[1rem]" />
                    </div>
                  </div>
                )}

                {sending && (
                  <div className="flex items-center gap-2 text-sm text-muted" role="status">
                    <span className="flex gap-1" aria-hidden>
                      <span className="chat-dot h-1.5 w-1.5 rounded-full bg-accent" />
                      <span className="chat-dot h-1.5 w-1.5 rounded-full bg-accent" />
                      <span className="chat-dot h-1.5 w-1.5 rounded-full bg-accent" />
                    </span>
                    {status || 'Gathering evidence…'}
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="ml-1 inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs transition-colors hover:text-ink"
                    >
                      <Glyph d={ICONS.stop} size={10} />
                      Stop
                    </button>
                  </div>
                )}
              </div>

              {storageError && (
                <p role="alert" className="px-4 pb-1 text-[11px] text-amber-300">
                  This chat could not be saved in this browser; it will be lost on reload.
                </p>
              )}

              <form onSubmit={onSubmit} className="border-t border-line/70 p-3">
                <label className="mb-2 flex items-center gap-2 text-sm text-muted">
                  <input type="checkbox" checked={includeInputs} onChange={(e) => setIncludeInputs(e.target.checked)} />
                  Use my scenario conditions ({FAMILY_LABELS[family]})
                </label>
                <div className="flex items-end gap-2 rounded-xl border border-line bg-base px-3 py-2 transition-colors focus-within:border-accent">
                  <label htmlFor="fire-agent-input" className="sr-only">
                    Message
                  </label>
                  <textarea
                    id="fire-agent-input"
                    ref={inputRef}
                    rows={1}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onInput={(e) => {
                      const el = e.currentTarget
                      el.style.height = 'auto'
                      el.style.height = `${Math.min(el.scrollHeight, 160)}px`
                    }}
                    onKeyDown={onKeyDown}
                    placeholder="Ask about fire safety in space…"
                    className="max-h-40 min-h-[1.5rem] flex-1 resize-none bg-transparent text-[1rem] outline-none placeholder:text-muted/70"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    aria-label="Send message"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent text-black transition-opacity disabled:opacity-30"
                  >
                    <SendIcon />
                  </button>
                </div>
                {quota && (
                  <p className={`mt-2 text-xs ${quota.remaining > 0 ? 'text-muted' : 'text-amber-300'}`} role="status">
                    {quota.remaining > 0
                      ? `${quota.remaining}${quota.limit ? ` of ${quota.limit}` : ''} AI questions left`
                      : 'No AI questions left in this demo.'}
                  </p>
                )}
                <p className="mt-2 text-[11px] leading-snug text-muted">
                  Enter to send · Shift+Enter for a new line · Ctrl/⌘+Shift+A to toggle. Answers use NASA PSI data only.
                  Research decision support, not a certified safety rating.
                </p>
              </form>
            </>
          )}
        </aside>
      )}

      {!chatOpen && (
        <button
          ref={fabRef}
          type="button"
          onClick={() => setChatOpen(true)}
          aria-expanded={false}
          aria-controls="fire-agent-chat"
          aria-label="Open Prometheus AI"
          className="group fixed bottom-6 right-4 z-[70] grid h-14 w-14 place-items-center rounded-full bg-accent text-black shadow-[0_12px_32px_-6px_rgb(var(--color-accent)/0.65)] transition-transform duration-200 hover:scale-105 active:scale-95 sm:right-6"
        >
          <ChatIcon />
          <span className="pointer-events-none absolute right-[4.25rem] whitespace-nowrap rounded-full border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink opacity-0 shadow-lg transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
            Ask Prometheus AI
          </span>
        </button>
      )}
    </>
  )
}
