import { useLayoutEffect, useRef } from 'react'
import { area, curveLinear, curveStepAfter, line } from 'd3-shape'
import { getActiveTheme } from '@/kit/theme'
import { chartGeometry as geo } from './geometry'
import type { Curve } from './marks'

type Pt = { x: number; y: number }
/** One series' marks, already in pixel space with theme colours resolved to plain values. */
export type CanvasLayer = { id: string; points: Pt[]; color: string; mark: 'line' | 'area'; curve: Curve }

/** Draws dense series' marks on a canvas laid under the SVG frame. Colours must be real values (canvas cannot read CSS vars). */
export function CanvasMarks({ layers, width, height, baseline }: { layers: CanvasLayer[]; width: number; height: number; baseline: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // Layout effect: the bitmap is redrawn in the same commit that resizes the canvas, so it is never painted stale.
  useLayoutEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    for (const l of layers) {
      const curve = l.curve === 'step' ? curveStepAfter : curveLinear
      if (l.mark === 'area') {
        ctx.beginPath()
        area<Pt>().x((p) => p.x).y0(baseline).y1((p) => p.y).curve(curve).context(ctx)(l.points)
        ctx.globalAlpha = Number(getActiveTheme().opacity.area)
        ctx.fillStyle = l.color
        ctx.fill()
        ctx.globalAlpha = 1
      }
      ctx.beginPath()
      line<Pt>().x((p) => p.x).y((p) => p.y).curve(curve).context(ctx)(l.points)
      ctx.lineWidth = geo.lineWidth
      ctx.lineJoin = 'round'
      ctx.strokeStyle = l.color
      ctx.stroke()
    }
  }, [layers, width, height, baseline])
  return <canvas ref={ref} aria-hidden style={{ position: 'absolute', top: 0, left: 0, width, height, pointerEvents: 'none' }} data-canvas-marks />
}
