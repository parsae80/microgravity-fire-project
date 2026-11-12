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
        <EffectComposer>
          <Bloom intensity={1.3} luminanceThreshold={0.12} luminanceSmoothing={0.3} mipmapBlur />
        </EffectComposer>
      </Canvas>
    </div>
  )
}
