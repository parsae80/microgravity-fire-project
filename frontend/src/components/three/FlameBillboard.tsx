'use client'

import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { FLAME_FRAGMENT, FLAME_PLANE_ASPECT, FLAME_VERTEX } from './flameShader'

export interface FlameState {
  b: number
  /** Optional hero-only parameters; other flame scenes remain compatible. */
  windX?: number
  windY?: number
  turbulence?: number
  strain?: number
  ignition?: number
  gustAtMs?: number
  extinguishedAtMs?: number
}

/** Shared flame: scroll-driven buoyancy, optional mouse-driven airflow. */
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
  const motion = useRef({ x: 0, y: 0, turbulence: 0, strain: 0, ignition: 1 })

  const uniforms = useMemo(
    () => ({
      uTime: { value: seed },
      uBuoyancy: { value: state ? state.current.b : buoyancy },
      uAspect: { value: FLAME_PLANE_ASPECT },
      uOpacity: { value: opacity },
      uWind: { value: new THREE.Vector2(0, 0) },
      uTurbulence: { value: 0 },
      uStrain: { value: 0 },
      uIgnition: { value: 1 },
      uMicroInner: { value: new THREE.Color('#a5c8ff') },
      uMicroOuter: { value: new THREE.Color('#1d4ed8') },
      uEarthInner: { value: new THREE.Color('#fff1b8') },
      uEarthOuter: { value: new THREE.Color('#ff5a1f') },
    }),
    // Uniforms are allocated once and updated directly during rendering.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useFrame((_, delta) => {
    const m = material.current
    if (!m) return

    const dt = Math.min(delta, 0.05)
    const live = state?.current
    const b = live ? live.b : buoyancy
    const now = performance.now()

    const ageMs = live?.gustAtMs === undefined ? Infinity : now - live.gustAtMs
    const gustFreshness = Math.exp(-Math.max(0, ageMs - 55) / 260)
    const stressFreshness = Math.exp(-Math.max(0, ageMs - 90) / 850)
    const extinguishAge = live?.extinguishedAtMs === undefined ? Infinity : now - live.extinguishedAtMs

    const targetX = (live?.windX ?? 0) * gustFreshness
    const targetY = (live?.windY ?? 0) * gustFreshness
    const targetTurbulence = (live?.turbulence ?? 0) * gustFreshness
    // Hold a little turbulence as the flame blows out, then let it fade away.
    const dyingStress = live?.ignition === 0 ? 0.55 * Math.exp(-Math.max(0, extinguishAge) / 700) : 0
    const targetStrain = Math.max((live?.strain ?? 0) * stressFreshness, dyingStress)
    const targetIgnition = live?.ignition ?? 1

    const smooth = motion.current
    smooth.x = THREE.MathUtils.damp(smooth.x, targetX, 10, dt)
    smooth.y = THREE.MathUtils.damp(smooth.y, targetY, 10, dt)
    smooth.turbulence = THREE.MathUtils.damp(smooth.turbulence, targetTurbulence, 9, dt)
    smooth.strain = THREE.MathUtils.damp(smooth.strain, targetStrain, 5, dt)
    // About 1.5 seconds for a convincing blow-out, and ~1 second to relight.
    smooth.ignition = THREE.MathUtils.damp(smooth.ignition, targetIgnition, targetIgnition === 0 ? 2.2 : 3.0, dt)

    m.uniforms.uTime.value += dt
    m.uniforms.uBuoyancy.value = b
    m.uniforms.uOpacity.value = opacity
    m.uniforms.uWind.value.set(smooth.x, smooth.y)
    m.uniforms.uTurbulence.value = smooth.turbulence
    m.uniforms.uStrain.value = smooth.strain
    m.uniforms.uIgnition.value = smooth.ignition

    // Preserve the original scroll-controlled flame alignment.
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
