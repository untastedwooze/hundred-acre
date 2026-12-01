import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { clampRange, panRange, zoomRange, type Range } from './zoom'

const DRAG_THRESHOLD = 4

export type ZoomPanOptions = {
  /** Pixel x of the plot's left edge and its width, in the container's coordinates. */
  plotLeft: number
  plotWidth: number
  /** Visible range and the full extent of the data (epoch ms). */
  range: Range
  full: Range
  /** Pixel x (container coordinates) to epoch ms. */
  invert: (px: number) => number
  /** Called with the new range, or null to reset to the full extent. */
  onChange: (range: Range | null) => void
}

/**
 * Drag-select, wheel zoom, shift/horizontal-wheel pan, touch pan and pinch, and double-click reset for a
 * time-axis plot. Returns the live drag selection (pixels) and the mouse handlers to put on the container.
 */
export function useZoomPan(ref: RefObject<HTMLElement | null>, opts: ZoomPanOptions) {
  const live = useRef(opts)
  useEffect(() => {
    live.current = opts
  })
  const [selection, setSelection] = useState<{ from: number; to: number } | null>(null)
  const drag = useRef<number | null>(null)

  // Wheel and touch need non-passive native listeners so the page does not scroll or zoom underneath.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const local = (clientX: number) => clientX - el.getBoundingClientRect().left
    const apply = (next: Range) => {
      const { full, onChange } = live.current
      onChange(next[0] <= full[0] && next[1] >= full[1] ? null : next)
    }
    const anchorOf = (px: number) => {
      const { plotLeft, plotWidth } = live.current
      return Math.min(1, Math.max(0, (px - plotLeft) / plotWidth))
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { range, full, plotWidth } = live.current
      const horizontal = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)
      if (horizontal) {
        const delta = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX
        apply(panRange(range, delta / plotWidth, full))
      } else {
        // A trackpad pinch arrives as ctrl+wheel with small deltas, so it zooms faster.
        const factor = Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.002))
        apply(zoomRange(range, factor, anchorOf(local(e.clientX)), full))
      }
    }

    let touches: { x: number; y: number }[] = []
    const read = (e: TouchEvent) => Array.from(e.touches, (t) => ({ x: local(t.clientX), y: t.clientY }))
    const onTouchStart = (e: TouchEvent) => {
      touches = read(e)
    }
    const onTouchMove = (e: TouchEvent) => {
      const next = read(e)
      const { range, full, plotWidth } = live.current
      if (next.length === 1 && touches.length === 1) {
        apply(panRange(range, -(next[0].x - touches[0].x) / plotWidth, full))
      } else if (next.length === 2 && touches.length === 2) {
        const before = Math.abs(touches[0].x - touches[1].x)
        const after = Math.abs(next[0].x - next[1].x)
        if (before > 0 && after > 0) apply(zoomRange(range, before / after, anchorOf((next[0].x + next[1].x) / 2), full))
      }
      touches = next
    }
    const onTouchEnd = (e: TouchEvent) => {
      touches = read(e)
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
    }
  }, [ref])

  const local = (e: MouseEvent<HTMLElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left
  const inPlot = (px: number) => px >= opts.plotLeft && px <= opts.plotLeft + opts.plotWidth

  return {
    selection,
    handlers: {
      onMouseDown(e: MouseEvent<HTMLElement>) {
        const px = local(e)
        if (e.button === 0 && inPlot(px)) drag.current = px
      },
      onMouseMove(e: MouseEvent<HTMLElement>) {
        if (drag.current === null) return
        const px = local(e)
        if (selection || Math.abs(px - drag.current) >= DRAG_THRESHOLD) {
          const clamp = (v: number) => Math.min(opts.plotLeft + opts.plotWidth, Math.max(opts.plotLeft, v))
          setSelection({ from: clamp(Math.min(px, drag.current)), to: clamp(Math.max(px, drag.current)) })
        }
      },
      onMouseUp() {
        if (selection) {
          const next = clampRange([opts.invert(selection.from), opts.invert(selection.to)], opts.full)
          if (next) opts.onChange(next)
        }
        drag.current = null
        setSelection(null)
      },
      onMouseLeave() {
        drag.current = null
        setSelection(null)
      },
      onDoubleClick() {
        opts.onChange(null)
      },
    },
  }
}
