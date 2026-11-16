import type { ReactNode } from 'react'

// Stops at whitespace, table pipes and closing brackets (including 】 used by some models) and
// leaves trailing punctuation outside the link.
const URL_PATTERN = /(https?:\/\/[^\s\])】>"|]*[^\s\])】>"|.,;:!?])/g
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

/** Plain text with *italic* spans and http(s) links (citation chips when `citations` knows the URL). */
function textWithLinks(text: string, key: string, citations?: Map<string, Citation>): ReactNode[] {
  return text.split(URL_PATTERN).flatMap((part, i): ReactNode[] => {
    const k = `${key}-${i}`
    if (i % 2 === 0) {
      return part.split(/((?<![*\w])\*[^*\s][^*]*\*(?![*\w]))/g).map((piece, j) =>
        j % 2 === 1 ? (
          <em key={`${k}-${j}`} className="italic">
            {piece.slice(1, -1)}
          </em>
        ) : (
          piece
        ),
      )
    }
    const cite = citations?.get(part)
    return [
      cite ? (
        <a
          key={k}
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
        <a key={k} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-accent underline underline-offset-2">
          {part}
        </a>
      ),
    ]
  })
}

/** Inline markdown: **bold**, `code`, *italic* and links. */
function inline(text: string, citations?: Map<string, Citation>): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {textWithLinks(part.slice(2, -2), String(i), citations)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={i} className="rounded bg-ink/10 px-1 py-0.5 font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      )
    }
    return <span key={i}>{textWithLinks(part, String(i), citations)}</span>
  })
}

/** A table cell may contain <br> line breaks, which models often use inside tables. */
function cell(text: string, citations?: Map<string, Citation>): ReactNode[] {
  return text.split(/<br\s*\/?>/i).map((line, i) => (
    <span key={i}>
      {i > 0 && <br />}
      {inline(line.trim(), citations)}
    </span>
  ))
}

const stripPipes = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '')
const isTableSeparator = (line: string) =>
  line.includes('|') && stripPipes(line).split('|').every((c) => /^\s*:?-{3,}:?\s*$/.test(c))
const tableCells = (row: string) => stripPipes(row).split('|').map((c) => c.trim())

const UNORDERED = /^\s*[-*+•]\s+(.*)$/
const ORDERED = /^\s*\d+[.)]\s+(.*)$/

/**
 * Small, safe markdown renderer (no HTML injection): headings, paragraphs, bulleted and numbered
 * lists, tables, code blocks, **bold**, *italic*, `code` and bare http(s) links. With `citations`,
 * matching URLs render as small numbered source chips instead of full links.
 */
export function MiniMarkdown({
  text: source,
  citations,
  className = 'text-sm',
}: {
  text: string
  citations?: Map<string, Citation>
  /** Base text size; headings, tables and code scale with it. */
  className?: string
}) {
  const text = citations ? source.replace(BRACKETED_URL, ' $1') : source
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let paragraph: string[] = []

  const flushParagraph = () => {
    if (!paragraph.length) return
    blocks.push(
      <p key={`p-${blocks.length}`} className="mt-2 first:mt-0">
        {paragraph.map((line, i) => (
          <span key={i}>
            {i > 0 && <br />}
            {inline(line, citations)}
          </span>
        ))}
      </p>,
    )
    paragraph = []
  }

  for (let i = 0; i < lines.length; ) {
    const line = lines[i].trimEnd()

    if (!line.trim()) {
      flushParagraph()
      i++
      continue
    }

    if (line.trim().startsWith('```')) {
      flushParagraph()
      const code: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++])
      i++ // closing fence
      blocks.push(
        <pre key={`code-${blocks.length}`} className="mt-2 overflow-x-auto rounded-lg bg-ink/10 p-3 font-mono text-[0.85em]">
          {code.join('\n')}
        </pre>,
      )
      continue
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushParagraph()
      const headers = tableCells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(tableCells(lines[i++]))
      blocks.push(
        <div key={`table-${blocks.length}`} className="mt-3 max-w-full overflow-x-auto rounded-lg border border-line">
          {/* Break table text only between words, so columns don't shrink to a few letters. */}
          <table className="w-full border-collapse text-left text-[0.875em] [overflow-wrap:normal] [word-break:normal]">
            <thead className="bg-ink/5">
              <tr>
                {headers.map((h, c) => (
                  <th key={c} className="border-b border-line px-3 py-2 font-semibold text-ink">
                    {cell(h, citations)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r} className="even:bg-ink/[0.03]">
                  {headers.map((_, c) => (
                    <td key={c} className="border-b border-line/60 px-3 py-2 align-top">
                      {cell(row[c] ?? '', citations)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading) {
      flushParagraph()
      blocks.push(
        <h4 key={`h-${blocks.length}`} className="mt-4 text-[0.9em] font-semibold uppercase tracking-wide text-accent first:mt-0">
          {inline(heading[2], citations)}
        </h4>,
      )
      i++
      continue
    }

    const ordered = ORDERED.test(line)
    if (ordered || UNORDERED.test(line)) {
      flushParagraph()
      const pattern = ordered ? ORDERED : UNORDERED
      const items: string[] = []
      while (i < lines.length) {
        const item = pattern.exec(lines[i].trimEnd())
        if (!item) break
        items.push(item[1])
        i++
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(
        <List key={`list-${blocks.length}`} className={`ml-5 mt-1 space-y-1 ${ordered ? 'list-decimal' : 'list-disc'}`}>
          {items.map((item, n) => (
            <li key={n}>{inline(item, citations)}</li>
          ))}
        </List>,
      )
      continue
    }

    paragraph.push(line)
    i++
  }
  flushParagraph()

  return <div className={`${className} leading-relaxed text-ink/90 [overflow-wrap:anywhere]`}>{blocks}</div>
}
