import { chartGeometry as geo } from './geometry'
import type { ScaleLinear, ScaleLogarithmic } from 'd3-scale'

/** Left margin wide enough for the widest tick label. */
export function yAxisMargin(scale: ScaleLinear<number, number> | ScaleLogarithmic<number, number>, format: (v: number) => string, min: number, ticks = 4): number {
  return Math.max(min, ...scale.ticks(ticks).map((v) => format(v).length * geo.axis.glyphWidth + geo.axis.labelPad))
}
