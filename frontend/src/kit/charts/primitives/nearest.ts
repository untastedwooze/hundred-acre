import { bisector } from 'd3-array'

const byTime = bisector<{ time: number }, number>((p) => p.time).left

/** The point nearest `time` in a series sorted by time; the earlier one on a tie. */
export function nearestPoint<T extends { time: number }>(points: readonly T[], time: number): T | undefined {
  if (points.length === 0) return undefined
  const i = byTime(points, time)
  if (i === 0) return points[0]
  if (i === points.length) return points[points.length - 1]
  const before = points[i - 1]
  const after = points[i]
  return time - before.time <= after.time - time ? before : after
}
