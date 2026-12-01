export type Range = readonly [number, number]

const MIN_FRACTION = 1 / 1000

/** Shifts a range back inside `full`, keeping its span; a span larger than `full` becomes `full`. */
function fit([from, to]: Range, full: Range): Range {
  const span = to - from
  if (span >= full[1] - full[0]) return full
  const f = Math.min(Math.max(from, full[0]), full[1] - span)
  return [f, f + span]
}

/** Clamps a selected range to `full`; null when it has no width. */
export function clampRange([from, to]: Range, full: Range): Range | null {
  const lo = Math.max(Math.min(from, to), full[0])
  const hi = Math.min(Math.max(from, to), full[1])
  return hi - lo < (full[1] - full[0]) * MIN_FRACTION ? null : [lo, hi]
}

/** Scales the span by `factor` (<1 zooms in), keeping the point at `anchor` (0..1 across the view) fixed. */
export function zoomRange(range: Range, factor: number, anchor: number, full: Range): Range {
  const span = range[1] - range[0]
  const next = Math.max(span * factor, (full[1] - full[0]) * MIN_FRACTION)
  const from = range[0] + (span - next) * anchor
  return fit([from, from + next], full)
}

/** Moves the range by a fraction of its span, stopping at the edges of `full`. */
export function panRange(range: Range, fraction: number, full: Range): Range {
  const shift = (range[1] - range[0]) * fraction
  return fit([range[0] + shift, range[1] + shift], full)
}
