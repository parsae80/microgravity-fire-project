'use client'

import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { FLAME_FRAGMENT, FLAME_PLANE_ASPECT, FLAME_VERTEX, SMOKE_FRAGMENT } from './flameShader'

export interface FlameState {
  b: number
  /** Optional hero-only interaction; other flames may omit these values. */
  windX?: number
  windY?: number
  turbulence?: number
  strain?: number
  ignition?: number
  gustAtMs?: number
  extinguishedAtMs?: number
  /** Direction of the final gust, used as the initial smoke transport. */
  extinctionWindX?: number
  extinctionWindY?: number
}

/**
 * Shared flame. The smoke is only enabled for hero states that record
 * extinguishedAtMs; dashboard and gravity scenes stay flame-only.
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
  const smokeMaterial = useRef<THREE.ShaderMaterial>(null)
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
      // IMPORTANT: original palette, unchanged.
      uMicroInner: { value: new THREE.Color('#a5c8ff') },
      uMicroOuter: { value: new THREE.Color('#1d4ed8') },
      uEarthInner: { value: new THREE.Color('#fff1b8') },
      uEarthOuter: { value: new THREE.Color('#ff5a1f') },
    }),
    // One stable object; update values inside useFrame rather than rerendering.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const smokeUniforms = useMemo(
    () => ({
      uTime: { value: seed },
      uAspect: { value: FLAME_PLANE_ASPECT },
      uBuoyancy: { value: state ? state.current.b : buoyancy },
      uSmokeAge: { value: -1 },
      uSmokeWind: { value: new THREE.Vector2(0, 0) },
    }),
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
    const smokeAge = live?.extinguishedAtMs === undefined ? -1 : Math.max(0, (now - live.extinguishedAtMs) / 1000)

    const targetX = (live?.windX ?? 0) * gustFreshness
    const targetY = (live?.windY ?? 0) * gustFreshness
    const targetTurbulence = (live?.turbulence ?? 0) * gustFreshness
    const dyingStress = live?.ignition === 0 && smokeAge >= 0
      ? 0.55 * Math.exp(-smokeAge / 0.70)
      : 0
    const targetStrain = Math.max((live?.strain ?? 0) * stressFreshness, dyingStress)
    const targetIgnition = live?.ignition ?? 1

    const smooth = motion.current
    smooth.x = THREE.MathUtils.damp(smooth.x, targetX, 10, dt)
    smooth.y = THREE.MathUtils.damp(smooth.y, targetY, 10, dt)
    smooth.turbulence = THREE.MathUtils.damp(smooth.turbulence, targetTurbulence, 9, dt)
    smooth.strain = THREE.MathUtils.damp(smooth.strain, targetStrain, 5, dt)
    // Keep the v2 gentle blowout and scroll-return reignition.
    smooth.ignition = THREE.MathUtils.damp(smooth.ignition, targetIgnition, targetIgnition === 0 ? 2.2 : 3.0, dt)

    m.uniforms.uTime.value += dt
    m.uniforms.uBuoyancy.value = b
    m.uniforms.uOpacity.value = opacity
    m.uniforms.uWind.value.set(smooth.x, smooth.y)
    m.uniforms.uTurbulence.value = smooth.turbulence
    m.uniforms.uStrain.value = smooth.strain
    m.uniforms.uIgnition.value = smooth.ignition

    const smoke = smokeMaterial.current
    if (smoke) {
      smoke.uniforms.uTime.value = m.uniforms.uTime.value
      smoke.uniforms.uBuoyancy.value = b
      smoke.uniforms.uSmokeAge.value = smokeAge
      // The blowout gust slowly gives way to rising hot air. Further mouse
      // movement keeps pushing smoke gently without reigniting the flame.
      const residualWind = smokeAge >= 0 ? Math.exp(-smokeAge / 1.8) : 0
      smoke.uniforms.uSmokeWind.value.set(
        THREE.MathUtils.clamp((live?.extinctionWindX ?? 0) * residualWind * 0.85 + smooth.x * 0.85, -1.5, 1.5),
        THREE.MathUtils.clamp((live?.extinctionWindY ?? 0) * residualWind * 0.6 + smooth.y * 0.6, -1.5, 1.5),
      )
    }

    if (group.current) group.current.position.y = (b * (FLAME_PLANE_ASPECT - 1) * size) / 2
  })

  return (
    <group ref={group}>
      <Billboard lockX lockZ>
        <mesh renderOrder={0}>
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
        {state?.current.ignition !== undefined && (
          <mesh renderOrder={1}>
            <planeGeometry args={[size, size * FLAME_PLANE_ASPECT]} />
            <shaderMaterial
              ref={smokeMaterial}
              vertexShader={FLAME_VERTEX}
              fragmentShader={SMOKE_FRAGMENT}
              uniforms={smokeUniforms}
              transparent
              depthTest={false}
              depthWrite={false}
              blending={THREE.NormalBlending}
              toneMapped={false}
            />
          </mesh>
        )}
      </Billboard>
    </group>
  )
}
