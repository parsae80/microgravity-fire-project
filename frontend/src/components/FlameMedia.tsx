'use client'

import { useEffect, useState } from 'react'
import type { ModelFamily } from '@/lib/types'
import type { GravityView } from '@/store/useAppStore'
import { Notice } from './ui'

export interface MediaItem {
  id: string
  family: ModelFamily
  gravity: 'micro' | 'earth'
  type: 'video' | 'image'
  src: string
  poster?: string
  caption: string
  credit: string
  source_url: string
  license: string
}

export default function FlameMedia({ family, view }: { family: ModelFamily; view: GravityView }) {
  const [items, setItems] = useState<MediaItem[] | null>(null)

  useEffect(() => {
    fetch('/media/manifest.json')
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items?: MediaItem[] }) => setItems(d.items ?? []))
      .catch(() => setItems([]))
  }, [])

  if (view === 'moon' || view === 'mars') {
    return (
      <Notice tone="warn">
        No footage exists for {view === 'moon' ? 'lunar' : 'Martian'} gravity: PSI contains no partial-gravity
        combustion data.
      </Notice>
    )
  }
  if (items === null) return null

  const matches = items.filter((m) => m.family === family && m.gravity === view)
  if (matches.length === 0) {
    return (
      <p className="text-sm text-muted">
        No NASA footage added for this view yet. Add files to <code>public/media/</code> and list them in{' '}
        <code>public/media/manifest.json</code>.
      </p>
    )
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {matches.map((m) => (
        <figure key={m.id} className="overflow-hidden rounded-xl border border-line bg-black">
          {m.type === 'video' ? (
            <video
              src={m.src}
              poster={m.poster}
              autoPlay
              loop
              muted
              playsInline
              controls
              className="aspect-video w-full object-contain"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.src} alt={m.caption} className="aspect-video w-full object-contain" />
          )}
          <figcaption className="space-y-1 p-3 text-xs text-muted">
            <p className="text-ink">{m.caption}</p>
            <p>
              Credit: {m.credit} · {m.license} ·{' '}
              <a href={m.source_url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                source
              </a>
            </p>
          </figcaption>
        </figure>
      ))}
    </div>
  )
}
