'use client'

import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { FLAME_FRAGMENT, FLAME_PLANE_ASPECT, FLAME_VERTEX } from './flameShader'

export interface FlameState {
  b: number
}

/**
 * One flame, used by the story and the dashboard.
 * Pass `buoyancy` for a fixed shape, or `state` (a ref) to drive it from scroll
 * without React re-renders.
 */
export default function FlameBillboard({
  size,
  buoyancy = 0,
  state,
  opacity = 1,
  seed = 0,
}: {
  size: number
  buoyancy?: number
  state?: MutableRefObject<FlameState>
  opacity?: number
  seed?: number
}) {
  const material = useRef<THREE.ShaderMaterial>(null)
  const group = useRef<THREE.Group>(null)

  const uniforms = useMemo(
    () => ({
      uTime: { value: seed },
      uBuoyancy: { value: state ? state.current.b : buoyancy },
      uAspect: { value: FLAME_PLANE_ASPECT },
      uOpacity: { value: opacity },
      uMicroInner: { value: new THREE.Color('#a5c8ff') },
      uMicroOuter: { value: new THREE.Color('#1d4ed8') },
      uEarthInner: { value: new THREE.Color('#fff1b8') },
      uEarthOuter: { value: new THREE.Color('#ff5a1f') },
    }),
    // Uniform objects are created once; values are updated every frame below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useFrame((_, delta) => {
    const m = material.current
    if (!m) return
    const b = state ? state.current.b : buoyancy
    m.uniforms.uTime.value += delta
    m.uniforms.uBuoyancy.value = b
    m.uniforms.uOpacity.value = opacity
    // Keep the flame centre at the group origin as the shape changes.
    if (group.current) group.current.position.y = (b * (FLAME_PLANE_ASPECT - 1) * size) / 2
  })

  return (
    <group ref={group}>
      <Billboard lockX lockZ>
        <mesh>
          <planeGeometry args={[size, size * FLAME_PLANE_ASPECT]} />
          <shaderMaterial
            ref={material}
            vertexShader={FLAME_VERTEX}
            fragmentShader={FLAME_FRAGMENT}
            uniforms={uniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      </Billboard>
    </group>
  )
}
