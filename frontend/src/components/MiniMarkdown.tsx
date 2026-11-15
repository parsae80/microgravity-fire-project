import type { ReactNode } from 'react'

const URL_PATTERN = /(https?:\/\/[^\s\])]+)/g

function withLinks(text: string, key: string): ReactNode[] {
  return text.split(URL_PATTERN).map((part, i) =>
    i % 2 === 1 ? (
      <a key={`${key}-${i}`} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-accent underline underline-offset-2">
        {part}
      </a>
    ) : (
      <span key={`${key}-${i}`}>{part}</span>
    ),
  )
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="text-ink">
        {withLinks(part.slice(2, -2), String(i))}
      </strong>
    ) : (
      <span key={i}>{withLinks(part, String(i))}</span>
    ),
  )
}

/** Minimal markdown (headings, bullets, bold, bare http(s) links) rendered as React elements: no HTML injection. */
export function MiniMarkdown({ text }: { text: string }) {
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
          {inline(heading[2])}
        </h4>,
      )
    } else if (bullet) {
      list.push(<li key={i}>{inline(bullet[1])}</li>)
    } else if (line.trim() === '') {
      flush()
    } else {
      flush()
      out.push(
        <p key={i} className="mt-2">
          {inline(line)}
        </p>,
      )
    }
  })
  flush()

  return <div className="text-sm leading-relaxed text-ink/90">{out}</div>
}
