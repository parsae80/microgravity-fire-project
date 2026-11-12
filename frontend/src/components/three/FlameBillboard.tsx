'use client'

import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { FLAME_FRAGMENT, FLAME_PLANE_ASPECT, FLAME_VERTEX } from './flameShader'

export interface FlameState {
  b: number
  /** Hero-only airflow. All optional so existing flame instances work unchanged. */
  windX?: number
  windY?: number
  turbulence?: number
  ignition?: number
  gustAtMs?: number
}

/** Shared flame: scroll-driven buoyancy and optional mouse-driven airflow. */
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
  const motion = useRef({ x: 0, y: 0, turbulence: 0, ignition: 1 })

  const uniforms = useMemo(
    () => ({
      uTime: { value: seed },
      uBuoyancy: { value: state ? state.current.b : buoyancy },
      uAspect: { value: FLAME_PLANE_ASPECT },
      uOpacity: { value: opacity },
      uWind: { value: new THREE.Vector2(0, 0) },
      uTurbulence: { value: 0 },
      uIgnition: { value: 1 },
      uMicroInner: { value: new THREE.Color('#a5c8ff') },
      uMicroOuter: { value: new THREE.Color('#1d4ed8') },
      uEarthInner: { value: new THREE.Color('#fff1b8') },
      uEarthOuter: { value: new THREE.Color('#ff5a1f') },
    }),
    // Uniform objects are created once; their values are updated each frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useFrame((_, delta) => {
    const m = material.current
    if (!m) return

    const dt = Math.min(delta, 0.05)
    const live = state?.current
    const b = live ? live.b : buoyancy

    // Input is a short-lived gust, not a permanent target. This lets the
    // flame settle naturally even after the pointer stops generating events.
    const ageMs = live?.gustAtMs === undefined ? Infinity : performance.now() - live.gustAtMs
    const freshness = Math.exp(-Math.max(0, ageMs - 40) / 190)
    const targetX = (live?.windX ?? 0) * freshness
    const targetY = (live?.windY ?? 0) * freshness
    const targetTurbulence = (live?.turbulence ?? 0) * freshness
    const targetIgnition = live?.ignition ?? 1

    const smooth = motion.current
    smooth.x = THREE.MathUtils.damp(smooth.x, targetX, 16, dt)
    smooth.y = THREE.MathUtils.damp(smooth.y, targetY, 16, dt)
    smooth.turbulence = THREE.MathUtils.damp(smooth.turbulence, targetTurbulence, 12, dt)
    smooth.ignition = THREE.MathUtils.damp(smooth.ignition, targetIgnition, targetIgnition === 0 ? 8 : 4.5, dt)

    m.uniforms.uTime.value += delta
    m.uniforms.uBuoyancy.value = b
    m.uniforms.uOpacity.value = opacity
    m.uniforms.uWind.value.set(smooth.x, smooth.y)
    m.uniforms.uTurbulence.value = smooth.turbulence
    m.uniforms.uIgnition.value = smooth.ignition

    // Preserve the original scroll-controlled positioning of the flame.
    if (group.current) {
      group.current.position.y = (b * (FLAME_PLANE_ASPECT - 1) * size) / 2
    }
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
