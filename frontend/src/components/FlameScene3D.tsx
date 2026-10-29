'use client'

import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Stars } from '@react-three/drei'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { CONCEPTS } from '@/lib/glossary'
import { useAppStore, type GravityView } from '@/store/useAppStore'
import { Card, Notice } from './ui'

const GRAVITY_LABELS: Record<GravityView, string> = {
  micro: 'Microgravity',
  moon: 'Moon (0.17 g)',
  mars: 'Mars (0.38 g)',
  earth: 'Earth (1 g)',
}

function Flicker({ children, speed = 6, amp = 0.04 }: { children: ReactNode; speed?: number; amp?: number }) {
  const ref = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    const t = clock.elapsedTime
    ref.current.scale.setScalar(1 + Math.sin(t * speed) * amp + Math.sin(t * speed * 2.3) * amp * 0.5)
  })
  return <group ref={ref}>{children}</group>
}

function glow(color: string, opacity: number) {
  return (
    <meshBasicMaterial
      color={color}
      transparent
      opacity={opacity}
      blending={THREE.AdditiveBlending}
      depthWrite={false}
      side={THREE.DoubleSide}
    />
  )
}

function SphericalFlame({ radius, opacity = 1 }: { radius: number; opacity?: number }) {
  return (
    <Flicker speed={2} amp={0.015}>
      <mesh>
        <sphereGeometry args={[radius, 64, 64]} />
        {glow('#3b82f6', 0.35 * opacity)}
      </mesh>
      <mesh>
        <sphereGeometry args={[radius * 0.82, 64, 64]} />
        {glow('#60a5fa', 0.18 * opacity)}
      </mesh>
    </Flicker>
  )
}

function TeardropFlame({ radius, opacity = 1 }: { radius: number; opacity?: number }) {
  const geometry = useMemo(() => {
    const pts: THREE.Vector2[] = []
    const height = radius * 4.5
    for (let i = 0; i <= 48; i++) {
      const t = i / 48
      const r = radius * 1.2 * Math.sin(Math.PI * Math.pow(t, 0.6)) * (1 - 0.85 * t)
      pts.push(new THREE.Vector2(Math.max(r, 1e-4), -radius * 0.8 + t * height))
    }
    return new THREE.LatheGeometry(pts, 64)
  }, [radius])

  return (
    <Flicker speed={9} amp={0.05}>
      <mesh geometry={geometry}>{glow('#f59e0b', 0.45 * opacity)}</mesh>
    </Flicker>
  )
}

function Droplet({ radius }: { radius: number }) {
  return (
    <mesh>
      <sphereGeometry args={[radius, 32, 32]} />
      <meshStandardMaterial color="#1e293b" roughness={0.3} />
    </mesh>
  )
}

function FlameForGravity({ view, radius }: { view: GravityView; radius: number }) {
  if (view === 'micro') return <SphericalFlame radius={radius} />
  if (view === 'earth') return <TeardropFlame radius={radius} />
  // Partial gravity: no data, so both bounds are shown ghosted side by side.
  return (
    <>
      <group position={[-1.6, 0, 0]}>
        <SphericalFlame radius={radius} opacity={0.5} />
      </group>
      <group position={[1.6, 0, 0]}>
        <TeardropFlame radius={radius} opacity={0.5} />
      </group>
    </>
  )
}

function DropletScene({ view, d0 }: { view: GravityView; d0: number }) {
  const r = Math.min(Math.max((d0 / 3) * 0.25, 0.08), 0.6)
  const offsets = view === 'moon' || view === 'mars' ? [-1.6, 1.6] : [0]
  return (
    <>
      {offsets.map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Droplet radius={r} />
        </group>
      ))}
      <FlameForGravity view={view} radius={r * 3} />
    </>
  )
}

function SheetScene({
  view,
  length,
  thicknessMm,
  direction,
}: {
  view: GravityView
  length: number
  thicknessMm: number
  direction: string
}) {
  const front = useRef<THREE.Mesh>(null)
  const burned = useRef<THREE.Mesh>(null)
  const thickness = Math.min(Math.max(thicknessMm * 0.05, 0.02), 0.3)
  const flameHeight = view === 'micro' ? 0.25 : view === 'earth' ? 0.9 : 0.55
  const partial = view === 'moon' || view === 'mars'

  useFrame(({ clock }) => {
    const progress = (clock.elapsedTime * 0.15) % 1
    const x = -length / 2 + progress * length
    if (front.current) front.current.position.x = x
    if (burned.current) {
      burned.current.scale.x = Math.max(progress, 0.001)
      burned.current.position.x = -length / 2 + (progress * length) / 2
    }
  })

  const arrowDir = direction === 'concurrent' ? 1 : -1

  return (
    <>
      <mesh>
        <boxGeometry args={[length, thickness, 1.2]} />
        <meshStandardMaterial color="#94a3b8" />
      </mesh>
      <mesh ref={burned} position={[0, thickness / 2 + 0.001, 0]}>
        <boxGeometry args={[length, 0.002, 1.2]} />
        <meshBasicMaterial color="#111827" />
      </mesh>
      <mesh ref={front} position={[0, thickness / 2 + flameHeight / 2, 0]}>
        <planeGeometry args={[0.12, flameHeight]} />
        {glow(view === 'micro' ? '#60a5fa' : '#f97316', partial ? 0.35 : 0.7)}
      </mesh>
      {direction !== 'none' &&
        [-0.8, 0, 0.8].map((z) => (
          <mesh key={z} position={[0, 0.9, z]} rotation={[0, 0, (arrowDir * Math.PI) / -2]}>
            <coneGeometry args={[0.06, 0.25, 12]} />
            <meshBasicMaterial color="#38bdf8" />
          </mesh>
        ))}
    </>
  )
}

function JetScene({ view }: { view: GravityView }) {
  return (
    <>
      <mesh position={[0, -0.8, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 0.8, 32]} />
        <meshStandardMaterial color="#475569" />
      </mesh>
      <group position={[0, -0.2, 0]}>
        <FlameForGravity view={view} radius={0.4} />
      </group>
    </>
  )
}

export default function FlameScene3D() {
  const { family, inputs, gravityView, setGravityView } = useAppStore()
  const i = inputs[family]
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

  return (
    <Card
      title="Microgravity flame visualizer"
      actions={
        <div className="flex flex-wrap gap-1">
          {(Object.keys(GRAVITY_LABELS) as GravityView[]).map((g) => (
            <button
              key={g}
              onClick={() => setGravityView(g)}
              className={`rounded-full px-3 py-1 text-xs ${
                gravityView === g ? 'bg-accent text-black' : 'bg-white/5 text-muted'
              }`}
            >
              {GRAVITY_LABELS[g]}
            </button>
          ))}
        </div>
      }
    >
      <div className="relative h-[520px] overflow-hidden rounded-xl border border-line bg-black">
        <Canvas camera={{ position: [0, 1.2, 5], fov: 50 }}>
          <color attach="background" args={['#05070d']} />
          <ambientLight intensity={0.4} />
          <pointLight position={[3, 4, 3]} intensity={30} />
          <Stars radius={60} depth={30} count={1500} factor={3} fade />
          {family === 'droplet' && <DropletScene view={gravityView} d0={num(i.d0_mm, 3)} />}
          {family === 'flow_duct' && (
            <SheetScene
              view={gravityView}
              length={3}
              thicknessMm={num(i.thickness_mm, 1)}
              direction={String(i.flow_direction ?? 'opposed')}
            />
          )}
          {family === 'gaseous' && <JetScene view={gravityView} />}
          {family === 'spacecraft_scale' && (
            <SheetScene view={gravityView} length={6} thicknessMm={num(i.thickness_mm, 1)} direction="concurrent" />
          )}
          <OrbitControls enablePan={false} />
        </Canvas>

        <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/60 px-3 py-1.5 text-xs text-muted">
          Illustrative visualization; quantitative values come from NASA records.
        </div>

        {(gravityView === 'moon' || gravityView === 'mars') && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3">
            <Notice tone="warn">
              {GRAVITY_LABELS[gravityView]}: no direct data. Left: microgravity shape. Right: 1 g shape. The real flame
              lies somewhere between these bounds.
            </Notice>
          </div>
        )}
      </div>
      <p className="mt-3 text-sm text-muted">
        {CONCEPTS.gravity} Hardware family and sizes follow the sandbox inputs.
      </p>
    </Card>
  )
}
