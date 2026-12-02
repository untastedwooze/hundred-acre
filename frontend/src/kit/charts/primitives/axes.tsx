import type { ScaleLinear, ScaleLogarithmic, ScaleTime } from 'd3-scale'
import { chartGeometry as geo } from './geometry'

export type Margin = { top: number; right: number; bottom: number; left: number }
const label = { fill: 'var(--chart-axis-label)', style: { fontSize: 'var(--font-size-sm)' } } as const

export function YAxis({ scale, margin, width, format, ticks = 4 }: { scale: ScaleLinear<number, number> | ScaleLogarithmic<number, number>; margin: Margin; width: number; format: (v: number) => string; ticks?: number }) {
  return (
    <g data-axis="y">
      {scale.ticks(ticks).map((v) => (
        <g key={v}>
          <line x1={margin.left} x2={width - margin.right} y1={scale(v)} y2={scale(v)} stroke="var(--chart-grid)" />
          <text x={margin.left - geo.axis.yLabelGap} y={scale(v)} textAnchor="end" dominantBaseline="middle" {...label}>
            {format(v)}
          </text>
        </g>
      ))}
    </g>
  )
}

const DAY = 86_400_000

/** One date format for the whole axis, chosen from the visible span, so ticks never mix styles. */
function dateFormat(spanMs: number): (t: Date) => string {
  const opts: Intl.DateTimeFormatOptions =
    spanMs <= 2 * DAY
      ? { hour: '2-digit', minute: '2-digit' }
      : spanMs <= 540 * DAY
        ? { month: 'short', day: '2-digit' }
        : spanMs <= 3 * 365 * DAY
          ? { month: 'short', year: 'numeric' }
          : { year: 'numeric' }
  return (t) => t.toLocaleString('en-US', opts)
}

export function XAxis({ scale, margin, height, width }: { scale: ScaleTime<number, number>; margin: Margin; height: number; width: number }) {
  const ticks = scale.ticks(Math.max(2, Math.floor(width / 120)))
  const [d0, d1] = scale.domain()
  const format = dateFormat(+d1 - +d0)
  return (
    <g data-axis="x">
      <line x1={margin.left} x2={width - margin.right} y1={height - margin.bottom} y2={height - margin.bottom} stroke="var(--chart-axis)" />
      {ticks.map((t) => {
        const text = format(t)
        const x = scale(t)
        const half = (text.length * geo.axis.glyphWidth) / 2
        // Labels near an edge anchor inward instead of being clipped by it.
        const anchor = x + half > width ? 'end' : x - half < 0 ? 'start' : 'middle'
        return (
          <text key={+t} x={x} y={height - margin.bottom + geo.axis.xLabelOffset} textAnchor={anchor} {...label}>
            {text}
          </text>
        )
      })}
    </g>
  )
}
