import { useLayoutEffect, useRef, useState } from 'react'

const FALLBACK = 640

/** Tracks an element's width, re-measuring on resize. Falls back to a fixed width where nothing can be measured. */
export function useContainerWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(FALLBACK)
  // Layout effect: measure before first paint, so the chart never renders (or gets tapped) at the 640px fallback.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setWidth(el.getBoundingClientRect().width || FALLBACK)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}
