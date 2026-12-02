import { bisector } from 'd3-array'
import type { Curve } from './marks'

type Point = { time: number; value: number }

const byTime = bisector<Point, number>((p) => p.time)

/** The series' value at `time` as its curve draws it, or undefined outside the points. */
function valueAt(points: readonly Point[], time: number, curve: Curve): number | undefined {
  const i = byTime.right(points, time)
  if (i === 0) return undefined
  const before = points[i - 1]
  if (before.time === time || curve === 'step') return before.value
  if (i === points.length) return undefined
  const after = points[i]
  return before.value + ((after.value - before.value) * (time - before.time)) / (after.time - before.time)
}

/**
 * A sorted series seen through the time window [from, to]:
 *  - `inside`: the points within the window (crosshair, tooltip, export);
 *  - `drawn`: those plus the nearest point beyond each edge, so lines and areas run to the plot edges
 *    (the plot clips the overshoot) instead of stopping at the last sample inside;
 *  - `values`: the values to fit the value axis to: the inside points' plus the curve's value at each edge.
 */
export function windowSeries<P extends Point>(points: readonly P[], from: number, to: number, curve: Curve) {
  const i = byTime.left(points, from)
  const j = byTime.right(points, to)
  const inside = points.slice(i, j)
  const drawn = points.slice(Math.max(0, i - 1), Math.min(points.length, j + 1))
  const values = inside.map((p) => p.value)
  for (const edge of [from, to]) {
    if (!Number.isFinite(edge)) continue
    const v = valueAt(points, edge, curve)
    if (v !== undefined) values.push(v)
  }
  return { inside, drawn, values }
}
