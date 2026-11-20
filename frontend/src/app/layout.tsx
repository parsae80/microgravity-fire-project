import type { Metadata } from 'next'
import { Inter, Space_Grotesk } from 'next/font/google'
import type { ReactNode } from 'react'
import ChatWidget from '@/components/chat/ChatWidget'
import SpaceBackground from '@/components/layout/SpaceBackground'
import '@/styles/tokens.css'
import './globals.css'

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'Prometheus', template: '%s · Prometheus' },
  description: 'Fire-safety insights from NASA microgravity combustion investigations',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body>
        <SpaceBackground />
        {children}
        <ChatWidget />
      </body>
    </html>
  )
}
