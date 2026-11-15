'use client'

import ModelCard from '@/components/ModelCard'
import { Card, Notice } from '@/components/ui'

export default function MethodsData() {
  return <div className="space-y-5">
    <div><h2 className="font-display text-2xl font-semibold">Methods &amp; Data Provenance</h2><p className="mt-2 text-sm text-muted">Scientific accountability for every investigation, model output, and uploaded recording.</p></div>
    <div className="grid gap-4 md:grid-cols-3">
      <Card title="Evidence class"><p className="text-sm">Recorded NASA test values, user-uploaded recordings, derived calculations, predictions, and illustrative flame scenes are distinct. The interface must label each explicitly.</p></Card>
      <Card title="Gravity scope"><p className="text-sm">Microgravity and Earth-gravity observations do not amount to direct measurements for lunar or Martian partial gravity. Habitat atmospheres can also be assumptions.</p></Card>
      <Card title="Oxygen provenance"><p className="text-sm">Ambient O₂ and burner-supplied O₂ (including CFI-G contexts) are different conditions and must not be mixed for mission relevance.</p></Card>
    </div>
    <Notice tone="warn">This dashboard provides research decision support only, not a certified fire-safety rating. An empty data-quality log can also mean that no files have been loaded.</Notice>
    <ModelCard />
  </div>
}
