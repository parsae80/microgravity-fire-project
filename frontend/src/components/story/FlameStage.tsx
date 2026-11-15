'use client'

import dynamic from 'next/dynamic'
import type { MutableRefObject } from 'react'
import type { FlameState } from '@/components/three/FlameBillboard'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useWebGLSupport } from '@/hooks/useWebGLSupport'
import { FlameFallback } from './FlameFallback'

const HeroFlameCanvas = dynamic(() => import('./HeroFlameCanvas'), { ssr: false })

/**
 * Feather ALL edges of the shared flame viewport. This means the hero and any
 * physics-section instance using FlameStage blend into their parent background,
 * even on a device whose post-processing buffer renders an opaque clear color.
 * Keep a broad, opaque center so the actual flame stays bright.
 */
const EDGE_FADE =
  'radial-gradient(ellipse 52% 52% at 50% 50%, black 0%, black 52%, rgba(0,0,0,0.94) 67%, rgba(0,0,0,0.37) 83%, transparent 97%)'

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
    <div
      role="img"
      aria-label={label}
      className={className}
      style={{
        backgroundColor: 'transparent',
        WebkitMaskImage: EDGE_FADE,
        maskImage: EDGE_FADE,
      }}
    >
      {useFallback ? <FlameFallback b={fallbackB ?? state.current.b} /> : <HeroFlameCanvas state={state} size={size} />}
    </div>
  )
}
