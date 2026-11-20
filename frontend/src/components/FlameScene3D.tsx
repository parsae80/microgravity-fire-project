'use client'

import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Stars } from '@react-three/drei'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import { useRef } from 'react'
import * as THREE from 'three'
import FlameBillboard from '@/components/three/FlameBillboard'
import { useInView } from '@/hooks/useInView'
import { CONCEPTS } from '@/lib/glossary'
import { useAppStore, type GravityView } from '@/store/useAppStore'
import FlameMedia from './FlameMedia'
import { Card, Notice } from './ui'

const GRAVITY_LABELS: Record<GravityView, string> = {
  micro: 'Microgravity',
  moon: 'Moon (0.17 g)',
  mars: 'Mars (0.38 g)',
  earth: 'Earth (1 g)',
}

function FlameForGravity({ view, size }: { view: GravityView; size: number }) {
  if (view === 'micro') return <FlameBillboard size={size} buoyancy={0} />
  if (view === 'earth') return <FlameBillboard size={size} buoyancy={1} />
  // Partial gravity: no data, so both bounds are shown ghosted side by side.
  return (
    <>
      <group position={[-1.6, 0, 0]}>
        <FlameBillboard size={size} buoyancy={0} opacity={0.55} />
      </group>
      <group position={[1.6, 0, 0]}>
        <FlameBillboard size={size} buoyancy={1} opacity={0.55} seed={3} />
      </group>
    </>
  )
}

function Droplet({ radius }: { radius: number }) {
  return (
    <mesh>
      <sphereGeometry args={[radius, 48, 48]} />
      <meshPhysicalMaterial color="#262626" roughness={0.15} metalness={0.1} clearcoat={1} />
    </mesh>
  )
}

function DropletScene({ view, d0 }: { view: GravityView; d0: number }) {
  const r = Math.min(Math.max((d0 / 3) * 0.22, 0.08), 0.5)
  const offsets = view === 'moon' || view === 'mars' ? [-1.6, 1.6] : [0]
  return (
    <>
      {offsets.map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Droplet radius={r} />
        </group>
      ))}
      <FlameForGravity view={view} size={r * 7} />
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
  const front = useRef<THREE.Group>(null)
  const burned = useRef<THREE.Mesh>(null)
  const thickness = Math.min(Math.max(thicknessMm * 0.05, 0.02), 0.3)
  const partial = view === 'moon' || view === 'mars'
  const buoyant = view === 'earth'
  const flameSize = buoyant ? 0.45 : 0.35

  useFrame(({ clock }) => {
    const progress = (clock.elapsedTime * 0.12) % 1
    if (front.current) front.current.position.x = -length / 2 + progress * length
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
        <meshStandardMaterial color="#d4d4d4" roughness={0.6} />
      </mesh>
      <mesh ref={burned} position={[0, thickness / 2 + 0.002, 0]}>
        <boxGeometry args={[length, 0.003, 1.2]} />
        <meshStandardMaterial color="#0b0f19" roughness={1} />
      </mesh>
      <group ref={front} position={[0, thickness / 2 + flameSize * 0.45, 0]}>
        {[-0.4, 0, 0.4].map((z, idx) => (
          <group key={z} position={[0, 0, z]}>
            <FlameBillboard size={flameSize} buoyancy={buoyant ? 1 : 0} opacity={partial ? 0.5 : 1} seed={idx * 1.7} />
          </group>
        ))}
        <pointLight color={buoyant ? '#ff8a3d' : '#7aa2ff'} intensity={6} distance={3} />
      </group>
      {direction !== 'none' &&
        [-0.8, 0, 0.8].map((z) => (
          <mesh key={z} position={[0, 0.9, z]} rotation={[0, 0, (arrowDir * Math.PI) / -2]}>
            <coneGeometry args={[0.05, 0.22, 16]} />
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
        <cylinderGeometry args={[0.1, 0.12, 0.8, 48]} />
        <meshStandardMaterial color="#737373" metalness={0.7} roughness={0.3} />
      </mesh>
      <group position={[0, -0.15, 0]}>
        <FlameForGravity view={view} size={1.1} />
      </group>
    </>
  )
}

export default function FlameScene3D() {
  const { family, inputs, gravityView, setGravityView } = useAppStore()
  const wrap = useRef<HTMLDivElement>(null)
  const inView = useInView(wrap)
  const i = inputs[family]
  const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

  return (
    <div className="space-y-5">
      <Card
        title="Microgravity flame visualizer"
        actions={
          <div className="flex flex-wrap gap-1" role="group" aria-label="Gravity">
            {(Object.keys(GRAVITY_LABELS) as GravityView[]).map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={gravityView === g}
                onClick={() => setGravityView(g)}
                className={`rounded-full px-3 py-1 text-xs ${
                  gravityView === g ? 'bg-accent text-black' : 'bg-ink/5 text-muted'
                }`}
              >
                {GRAVITY_LABELS[g]}
              </button>
            ))}
          </div>
        }
      >
        <div ref={wrap} className="relative h-[560px] overflow-hidden rounded-xl border border-line bg-black">
          <Canvas
            frameloop={inView ? 'always' : 'never'}
            dpr={[1, 2]}
            camera={{ position: [0, 1.2, 5], fov: 45 }}
            gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
          >
            <color attach="background" args={['#03050a']} />
            <ambientLight intensity={0.25} />
            <directionalLight position={[3, 5, 4]} intensity={1.2} />
            <Stars radius={80} depth={40} count={2500} factor={3} fade speed={0.3} />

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

            <OrbitControls enablePan={false} minDistance={2.5} maxDistance={10} />
            <EffectComposer>
              <Bloom intensity={1.4} luminanceThreshold={0.15} luminanceSmoothing={0.3} mipmapBlur />
            </EffectComposer>
          </Canvas>

          <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/60 px-3 py-1.5 text-xs text-muted">
            Illustrative visualization; quantitative values come from NASA records.
          </div>

          {(gravityView === 'moon' || gravityView === 'mars') && (
            <div className="pointer-events-none absolute bottom-3 left-3 right-3">
              <Notice tone="warn">
                {GRAVITY_LABELS[gravityView]}: no direct data. Left: microgravity shape. Right: 1 g shape. The real
                flame lies somewhere between these bounds.
              </Notice>
            </div>
          )}
        </div>
        <p className="mt-3 text-sm text-muted">
          {CONCEPTS.gravity} Hardware family and sizes follow the sandbox inputs.
        </p>
      </Card>

      <Card title="Real NASA footage">
        <FlameMedia family={family} view={gravityView} />
      </Card>
    </div>
  )
}
