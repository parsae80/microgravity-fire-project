import type { ReactNode } from 'react'

// Stops at whitespace and closing brackets (including 】 used by some models) and leaves
// trailing punctuation outside the link.
const URL_PATTERN = /(https?:\/\/[^\s\])】>"]*[^\s\])】>".,;:!?])/g
// A bare URL wrapped in citation brackets: [url] or 【url】.
const BRACKETED_URL = /\s*[【[]\s*(https?:\/\/[^\s\]】]+?)\s*[】\]]/g

export interface Citation {
  n: number
  title: string
}

/** Every URL in the text, numbered by first appearance. */
export function numberUrls(text: string): Map<string, number> {
  const numbers = new Map<string, number>()
  for (const match of text.matchAll(URL_PATTERN)) {
    if (!numbers.has(match[1])) numbers.set(match[1], numbers.size + 1)
  }
  return numbers
}

function LinkIcon() {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M10 14a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1 1M14 10a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1-1"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

function withLinks(text: string, key: string, citations?: Map<string, Citation>): ReactNode[] {
  return text.split(URL_PATTERN).map((part, i) => {
    if (i % 2 === 0) return <span key={`${key}-${i}`}>{part}</span>
    const cite = citations?.get(part)
    return cite ? (
      <a
        key={`${key}-${i}`}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        title={cite.title}
        aria-label={`Source ${cite.n}: ${cite.title}`}
        className="mx-0.5 inline-flex -translate-y-0.5 items-center gap-0.5 rounded-full bg-accent/15 px-1.5 py-px align-middle text-[10px] font-semibold leading-none text-accent no-underline transition-colors hover:bg-accent/30"
      >
        <LinkIcon />
        {cite.n}
      </a>
    ) : (
      <a key={`${key}-${i}`} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-accent underline underline-offset-2">
        {part}
      </a>
    )
  })
}

function inline(text: string, citations?: Map<string, Citation>): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="text-ink">
        {withLinks(part.slice(2, -2), String(i), citations)}
      </strong>
    ) : (
      <span key={i}>{withLinks(part, String(i), citations)}</span>
    ),
  )
}

/**
 * Minimal markdown (headings, bullets, bold, bare http(s) links) rendered as React elements: no HTML injection.
 * With `citations`, matching URLs render as small numbered source chips instead of full links.
 */
export function MiniMarkdown({ text: source, citations }: { text: string; citations?: Map<string, Citation> }) {
  const text = citations ? source.replace(BRACKETED_URL, ' $1') : source
  const out: ReactNode[] = []
  let list: ReactNode[] = []

  const flush = () => {
    if (list.length) {
      out.push(
        <ul key={`ul-${out.length}`} className="ml-5 mt-1 list-disc space-y-1">
          {list}
        </ul>,
      )
      list = []
    }
  }

  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd()
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    const bullet = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      out.push(
        <h4 key={i} className="mt-4 text-sm font-semibold uppercase tracking-wide text-accent">
          {inline(heading[2], citations)}
        </h4>,
      )
    } else if (bullet) {
      list.push(<li key={i}>{inline(bullet[1], citations)}</li>)
    } else if (line.trim() === '') {
      flush()
    } else {
      flush()
      out.push(
        <p key={i} className="mt-2">
          {inline(line, citations)}
        </p>,
      )
    }
  })
  flush()

  return <div className="text-sm leading-relaxed text-ink/90">{out}</div>
}
