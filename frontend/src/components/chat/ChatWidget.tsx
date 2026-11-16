'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { MiniMarkdown, numberUrls, type Citation } from '@/components/MiniMarkdown'
import { api } from '@/lib/api'
import type { ChatTurn, ModelFamily } from '@/lib/types'
import { useAppStore, type ChatMessage } from '@/store/useAppStore'

const FAMILY_LABELS: Record<ModelFamily, string> = {
  droplet: 'droplet',
  flow_duct: 'flow duct',
  gaseous: 'gas flame',
  spacecraft_scale: 'spacecraft-scale',
}

const SUGGESTIONS = [
  'Which investigations matter most for a Moon base?',
  'What does the data say about putting fires out with CO₂ or helium?',
  'Where are the biggest gaps in the evidence?',
  'Why do flames turn round in microgravity?',
]

const MAX_HISTORY = 6
const MAX_TURN_CHARS = 4000
// Backend AgentRequest.question is limited to 4000 characters.
const MAX_QUESTION_CHARS = 4000
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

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

const VERIFICATION_LABELS: Record<string, string> = {
  source_presence_checked: 'Sources checked',
  insufficient_evidence: 'No source found',
  unsupported: 'Not verified',
  not_verified: 'Not verified',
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
  const calls = r ? r.tool_events.filter((e) => e.status !== 'requested') : []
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
      <MiniMarkdown text={message.content} citations={citations} />
      {r && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
          {model && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-accent">{model}</span>}
          <span
            className={`rounded-full px-2 py-0.5 ${
              r.verification.passed ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {VERIFICATION_LABELS[r.verification.status] ?? r.verification.status}
          </span>
        </div>
      )}
      {r && (r.verification.notes.length > 0 || r.errors.length > 0) && (
        <p className="mt-2 text-[11px] text-amber-300">{[...r.verification.notes, ...r.errors].join(' ')}</p>
      )}
      {citations.size > 0 ? (
        <ol className="mt-2 space-y-1 text-[11px] text-muted">
          {[...citations].map(([url, c]) => (
            <li key={url} className="flex items-start gap-1.5">
              <span className="mt-px inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent/15 px-1 text-[10px] font-semibold text-accent">
                {c.n}
              </span>
              <a href={url} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
                {c.title}
              </a>
            </li>
          ))}
        </ol>
      ) : (
        retrieved.length > 0 && (
          <p className="mt-2 text-[11px] text-muted">Retrieved: {retrieved.map((e) => e.source_title).join(' · ')}</p>
        )
      )}
      {calls.length > 0 && (
        <details className="mt-2 text-[11px] text-muted">
          <summary className="cursor-pointer select-none">
            How I answered ({calls.length} tool call{calls.length === 1 ? '' : 's'})
          </summary>
          <ol className="mt-2 space-y-1">
            {calls.map((e, i) => (
              <li key={i}>
                <span className="font-mono text-accent">{e.tool}</span> → {e.error ?? e.status}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  )
}

export default function ChatWidget() {
  const {
    chatOpen,
    setChatOpen,
    chatMessages,
    addChatMessage,
    clearChat,
    pendingChat,
    setPendingChat,
    habitatKey,
    habitats,
    setHabitats,
    family,
    inputs,
  } = useAppStore()

  const [draft, setDraft] = useState('')
  const [includeInputs, setIncludeInputs] = useState(false)
  const [sending, setSending] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fabRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  const habitatLabel = habitats.find((h) => h.key === habitatKey)?.label ?? habitatKey

  // The story page doesn't load habitats itself; fetch them for the header label.
  useEffect(() => {
    if (chatOpen && habitats.length === 0) {
      api.habitats().then(setHabitats).catch(() => {})
    }
  }, [chatOpen, habitats.length, setHabitats])

  const send = useCallback(
    async (text: string, withInputs: boolean) => {
      const content = text.trim()
      if (!content || sending) return

      const history: ChatTurn[] = useAppStore
        .getState()
        .chatMessages.filter((m) => m.role !== 'error')
        .slice(-MAX_HISTORY)
        .map((m) => ({ role: m.role as ChatTurn['role'], content: m.content.slice(0, MAX_TURN_CHARS) }))

      addChatMessage({ id: newId(), role: 'user', content, includedInputs: withInputs })
      setDraft('')
      if (inputRef.current) inputRef.current.style.height = 'auto'
      setSending(true)

      try {
        // /api/agent takes only a question, so habitat and sandbox conditions travel as context text.
        const context = [`Habitat: ${habitatLabel} (${habitatKey})`]
        if (withInputs) context.push(`Sandbox conditions (${FAMILY_LABELS[family]}): ${JSON.stringify(inputs[family])}`)
        const question = `${content}\n\nContext:\n${context.join('\n')}`.slice(0, MAX_QUESTION_CHARS)
        const res = await api.agent({ question, history })
        addChatMessage({ id: newId(), role: 'assistant', content: res.answer, response: res })
      } catch (e) {
        addChatMessage({ id: newId(), role: 'error', content: (e as Error).message })
      } finally {
        setSending(false)
      }
    },
    [sending, addChatMessage, habitatKey, habitatLabel, family, inputs],
  )

  // Messages queued by other parts of the app (e.g. the sandbox's "Ask the AI agent" button).
  useEffect(() => {
    if (chatOpen && pendingChat && !sending) {
      const message = pendingChat
      setPendingChat(null)
      setIncludeInputs(true)
      void send(message, true)
    }
  }, [chatOpen, pendingChat, sending, setPendingChat, send])

  // Focus management: input on open, launcher on close.
  useEffect(() => {
    if (chatOpen) {
      requestAnimationFrame(() => inputRef.current?.focus())
    } else if (wasOpen.current) {
      fabRef.current?.focus()
    }
    wasOpen.current = chatOpen
  }, [chatOpen])

  // Esc closes the panel.
  useEffect(() => {
    if (!chatOpen) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setChatOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chatOpen, setChatOpen])

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [chatMessages, sending, chatOpen])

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
      const m = chatMessages[i]
      if (m.role === 'user') {
        void send(m.content, m.includedInputs ?? false)
        return
      }
    }
  }

  return (
    <>
      {chatOpen && (
        <section
          id="fire-agent-chat"
          role="dialog"
          aria-labelledby="fire-agent-title"
          className="chat-panel fixed inset-x-3 bottom-24 z-[70] flex h-[min(620px,calc(100svh-8rem))] flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] sm:inset-x-auto sm:right-6 sm:w-[420px]"
        >
          <header className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_12px_rgb(var(--color-accent))]" />
              <div>
                <h2 id="fire-agent-title" className="font-display text-sm font-semibold">
                  Fire-safety agent
                </h2>
                <p className="text-[11px] text-muted">Habitat: {habitatLabel} · NASA PSI data</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {chatMessages.length > 0 && (
                <button
                  type="button"
                  onClick={clearChat}
                  className="rounded-lg px-2 py-1 text-xs text-muted transition-colors hover:text-ink"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Close chat"
                className="grid h-8 w-8 place-items-center rounded-lg text-muted transition-colors hover:bg-ink/5 hover:text-ink"
              >
                <CloseIcon size={18} />
              </button>
            </div>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {chatMessages.length === 0 && (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-ink/90">
                  Ask about fire safety in crewed habitats. I answer from NASA microgravity combustion data and show
                  which tools I used.
                </p>
                <div className="flex flex-col gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void send(s, includeInputs)}
                      className="rounded-xl border border-line px-3 py-2 text-left text-sm text-ink/90 transition-colors hover:border-accent"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {chatMessages.map((m, i) =>
              m.role === 'user' ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5 text-sm text-ink">
                    {m.content}
                    {m.includedInputs && <p className="mt-1 text-[10px] text-muted">with sandbox conditions</p>}
                  </div>
                </div>
              ) : m.role === 'assistant' ? (
                <div key={m.id} className="flex justify-start">
                  <AssistantBubble message={m} />
                </div>
              ) : (
                <div key={m.id} className="flex justify-start">
                  <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">
                    Couldn’t reach the agent: {m.content}
                    <button type="button" onClick={() => retryFrom(i)} className="ml-2 underline underline-offset-2">
                      Retry
                    </button>
                  </div>
                </div>
              ),
            )}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-muted" role="status">
                <span className="flex gap-1" aria-hidden>
                  <span className="chat-dot h-1.5 w-1.5 rounded-full bg-accent" />
                  <span className="chat-dot h-1.5 w-1.5 rounded-full bg-accent" />
                  <span className="chat-dot h-1.5 w-1.5 rounded-full bg-accent" />
                </span>
                Gathering evidence…
              </div>
            )}
          </div>

          <form onSubmit={onSubmit} className="border-t border-line/70 p-3">
            <label className="mb-2 flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={includeInputs} onChange={(e) => setIncludeInputs(e.target.checked)} />
              Use my sandbox conditions ({FAMILY_LABELS[family]})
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
                  el.style.height = `${Math.min(el.scrollHeight, 128)}px`
                }}
                onKeyDown={onKeyDown}
                placeholder="Ask about fire safety in space…"
                className="max-h-32 min-h-[1.5rem] flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted/70"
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
            <p className="mt-2 text-[10px] leading-snug text-muted">
              Answers use NASA PSI data only. Research decision support, not a certified safety rating.
            </p>
          </form>
        </section>
      )}

      <button
        ref={fabRef}
        type="button"
        onClick={() => setChatOpen(!chatOpen)}
        aria-expanded={chatOpen}
        aria-controls="fire-agent-chat"
        aria-label={chatOpen ? 'Close fire-safety agent' : 'Open fire-safety agent'}
        className="group fixed bottom-6 right-4 z-[70] grid h-14 w-14 place-items-center rounded-full bg-accent text-black shadow-[0_12px_32px_-6px_rgb(var(--color-accent)/0.65)] transition-transform duration-200 hover:scale-105 active:scale-95 sm:right-6"
      >
        {chatOpen ? <CloseIcon /> : <ChatIcon />}
        {!chatOpen && (
          <span className="pointer-events-none absolute right-[4.25rem] whitespace-nowrap rounded-full border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink opacity-0 shadow-lg transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
            Ask the fire-safety agent
          </span>
        )}
      </button>
    </>
  )
}
