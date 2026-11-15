'use client'

import type { ReactNode } from 'react'
import { useAppStore } from '@/store/useAppStore'

/** Any button that opens the floating chat (optionally sending a first message). */
export default function OpenChatButton({
  children,
  className = '',
  message,
}: {
  children: ReactNode
  className?: string
  message?: string
}) {
  const openChat = useAppStore((s) => s.openChat)
  return (
    <button type="button" className={className} onClick={() => openChat(message)}>
      {children}
    </button>
  )
}
