import type { Metadata } from 'next'
import SiteHeader from '@/components/layout/SiteHeader'
import ClosingScene from '@/components/story/ClosingScene'
import EvidenceScene from '@/components/story/EvidenceScene'
import GravityScene from '@/components/story/GravityScene'
import HabitatScene from '@/components/story/HabitatScene'
import IncidentsScene from '@/components/story/IncidentsScene'
import SequenceScene from '@/components/story/SequenceScene'
import StoryHero from '@/components/story/StoryHero'

export const metadata: Metadata = {
  title: 'Flame in Freefall · Why fire behaves differently in space',
}

export default function StoryPage() {
  return (
    <>
      <SiteHeader variant="story" />
      <main id="main">
        <StoryHero />
        <IncidentsScene />
        <GravityScene />
        <SequenceScene />
        <EvidenceScene />
        <HabitatScene />
        <ClosingScene />
      </main>
    </>
  )
}
