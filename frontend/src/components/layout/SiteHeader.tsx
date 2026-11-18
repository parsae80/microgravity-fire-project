'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useAppStore } from '@/store/useAppStore'

const LINKS = [
  { href: '/', label: 'Story' },
  { href: '/dashboard', label: 'Dashboard' },
]

export default function SiteHeader({ variant }: { variant: 'story' | 'app' }) {
  const pathname = usePathname()
  const chatOpen = useAppStore((s) => s.chatOpen)
  const setChatOpen = useAppStore((s) => s.setChatOpen)
  const [solid, setSolid] = useState(variant === 'app')

  useEffect(() => {
    if (variant === 'app') return
    const onScroll = () => setSolid(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [variant])

  return (
    <>
      <a
        href="#main"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-[60] focus-visible:rounded-lg focus-visible:bg-panel focus-visible:px-4 focus-visible:py-2"
      >
        Skip to content
      </a>
      <header
        // Leaves room for the docked chat panel on wide screens (see ChatWidget).
        style={{ right: 'var(--chat-dock, 0px)' }}
        className={`fixed inset-x-0 top-0 z-50 border-b transition-colors duration-300 ${
          solid ? 'border-line/60 bg-base/80 backdrop-blur-md' : 'border-transparent bg-transparent'
        }`}
      >
        <nav aria-label="Primary" className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap font-display text-sm font-semibold tracking-tight">
            {/* eslint-disable-next-line @next/next/no-img-element -- small static brand mark */}
            <img src="/images/prometheus-mark.png" alt="" width={28} height={28} className="h-7 w-7 rounded-full" />
            Prometheus
          </Link>
          <ul className="flex items-center gap-0.5 text-sm sm:gap-1">
            {LINKS.map((l) => {
              const active = l.href === pathname
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    aria-current={active ? 'page' : undefined}
                    className={`rounded-full px-2.5 py-1.5 transition-colors duration-200 sm:px-3 ${
                      active ? 'bg-ink/10 text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {l.label}
                  </Link>
                </li>
              )
            })}
            <li className="ml-1">
              <button
                type="button"
                onClick={() => setChatOpen(!chatOpen)}
                aria-pressed={chatOpen}
                aria-controls="fire-agent-chat"
                className={`flex items-center gap-2 rounded-full border px-3 py-1.5 font-medium transition-colors duration-200 ${
                  chatOpen
                    ? 'border-accent bg-accent text-black'
                    : 'border-accent/50 text-ink hover:border-accent hover:bg-accent/10'
                }`}
              >
                <span
                  aria-hidden
                  className={`h-2 w-2 rounded-full ${chatOpen ? 'bg-black/70' : 'bg-accent shadow-[0_0_10px_rgb(var(--color-accent))]'}`}
                />
                <span className="hidden sm:inline">Prometheus AI</span>
                <span className="sm:hidden">AI</span>
              </button>
            </li>
          </ul>
        </nav>
      </header>
    </>
  )
}
