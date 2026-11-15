'use client'

import { useEffect, useState } from 'react'

/** null while checking, then true/false. */
export function useWebGLSupport(): boolean | null {
  const [supported, setSupported] = useState<boolean | null>(null)

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas')
      setSupported(Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl')))
    } catch {
      setSupported(false)
    }
  }, [])

  return supported
}
