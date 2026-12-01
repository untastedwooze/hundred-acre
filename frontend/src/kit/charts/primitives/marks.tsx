import { chartGeometry as geo } from './geometry'
import { area, curveLinear, curveStepAfter, line } from 'd3-shape'

export type Curve = 'linear' | 'step'
type Pt = { x: number; y: number }

const curveOf = (c: Curve) => (c === 'step' ? curveStepAfter : curveLinear)

export function LineMark({ points, color, curve }: { points: Pt[]; color: string; curve: Curve }) {
  const d = line<Pt>().x((p) => p.x).y((p) => p.y).curve(curveOf(curve))(points)
  return <path d={d ?? ''} fill="none" stroke={color} strokeWidth={geo.lineWidth} data-mark="line" />
}

export function AreaMark({ points, color, baseline, curve }: { points: Pt[]; color: string; baseline: number; curve: Curve }) {
  const d = area<Pt>().x((p) => p.x).y0(baseline).y1((p) => p.y).curve(curveOf(curve))(points)
  return <path d={d ?? ''} fill={color} fillOpacity="var(--opacity-area)" stroke="none" data-mark="area" />
}
