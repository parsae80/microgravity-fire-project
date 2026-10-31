'use client'

import dynamic from 'next/dynamic'
import type { MutableRefObject } from 'react'
import type { FlameState } from '@/components/three/FlameBillboard'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useWebGLSupport } from '@/hooks/useWebGLSupport'
import { FlameFallback } from './FlameFallback'

const HeroFlameCanvas = dynamic(() => import('./HeroFlameCanvas'), { ssr: false })

/** Live WebGL flame when possible; CSS flame for reduced motion or missing WebGL. */
export default function FlameStage({
  state,
  size,
  label,
  fallbackB,
  className = '',
}: {
  state: MutableRefObject<FlameState>
  size?: number
  label: string
  fallbackB?: number
  className?: string
}) {
  const reduced = usePrefersReducedMotion()
  const webgl = useWebGLSupport()
  const useFallback = reduced || webgl !== true

  return (
    <div role="img" aria-label={label} className={className}>
      {useFallback ? <FlameFallback b={fallbackB ?? state.current.b} /> : <HeroFlameCanvas state={state} size={size} />}
    </div>
  )
}
