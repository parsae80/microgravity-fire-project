'use client'

import { useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { ScrollTrigger, useGSAP } from '@/lib/animation/gsap'
import ImageSequenceCanvas, { type SequenceManifest } from './ImageSequenceCanvas'

const MANIFEST_URL = '/sequences/droplet/manifest.json'

/** Real NASA footage scrubbed by scroll. Renders nothing until frames are added. */
export default function SequenceScene() {
  const [manifest, setManifest] = useState<SequenceManifest | null>(null)

  useEffect(() => {
    fetch(MANIFEST_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((m: SequenceManifest | null) => {
        if (m && m.frameCount > 0) setManifest(m)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (manifest) ScrollTrigger.refresh()
  }, [manifest])

  if (!manifest) return null
  return <SequenceInner manifest={manifest} />
}

function SequenceInner({ manifest }: { manifest: SequenceManifest }) {
  const root = useRef<HTMLElement>(null)
  const progress = useRef(0)
  const reduced = usePrefersReducedMotion()

  useGSAP(
    () => {
      if (reduced) {
        progress.current = 0.5
        return
      }
      ScrollTrigger.create({
        trigger: root.current,
        start: 'top top',
        end: '+=2000',
        pin: true,
        scrub: true,
        onUpdate: (self) => {
          progress.current = self.progress
        },
      })
    },
    { scope: root, dependencies: [reduced], revertOnUpdate: true },
  )

  return (
    <section ref={root} aria-labelledby="sequence-title" className="relative h-[100svh] overflow-hidden bg-black">
      <ImageSequenceCanvas manifest={manifest} progress={progress} className="absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent pb-10 pt-24">
        <div className="section-shell">
          <p className="eyebrow">Real NASA footage</p>
          <h2 id="sequence-title" className="display-md mt-3 max-w-xl">
            {reduced ? 'A droplet burning in orbit.' : 'Scroll to burn a droplet in orbit.'}
          </h2>
          <p className="mt-3 max-w-xl text-sm text-muted">{manifest.caption}</p>
          <p className="mt-1 text-xs text-muted">
            Credit: {manifest.credit} · {manifest.license} ·{' '}
            <a href={manifest.source_url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
              source
            </a>
          </p>
        </div>
      </div>
    </section>
  )
}
