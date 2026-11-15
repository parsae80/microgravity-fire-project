'use client'

import { Canvas } from '@react-three/fiber'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import FlameBillboard, { type FlameState } from '@/components/three/FlameBillboard'
import { useInView } from '@/hooks/useInView'

export default function HeroFlameCanvas({
  state,
  size = 1.4,
}: {
  state: MutableRefObject<FlameState>
  size?: number
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const inView = useInView(wrap)

  return (
    <div ref={wrap} className="h-full w-full bg-transparent">
      <Canvas
        frameloop={inView ? 'always' : 'never'}
        dpr={[1, 1.75]}
        camera={{ position: [0, 0.4, 4], fov: 40 }}
        gl={{
          alpha: true,
          premultipliedAlpha: false,
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          powerPreference: 'high-performance',
        }}
        onCreated={({ gl }) => gl.setClearColor('#0a0d16', 0)}
        style={{ background: 'transparent' }}
      >
        {/* No <color attach="background" />: the page must show through. */}
        <FlameBillboard size={size} state={state} />
        {/* Preserve a gentle flame glow without blooming the grey smoke to white. */}
        <EffectComposer>
          <Bloom intensity={0.8} luminanceThreshold={0.48} luminanceSmoothing={0.25} mipmapBlur />
        </EffectComposer>
      </Canvas>
    </div>
  )
}
