'use client'

import { useEffect, useState, type RefObject } from 'react'

/** True while the element is on screen (with a margin), used to pause rendering offscreen. */
export function useInView<T extends Element>(ref: RefObject<T>, rootMargin = '200px'): boolean {
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, rootMargin])

  return inView
}
