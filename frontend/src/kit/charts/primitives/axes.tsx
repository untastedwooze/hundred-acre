import type { ScaleLinear, ScaleLogarithmic, ScaleTime } from 'd3-scale'

export type Margin = { top: number; right: number; bottom: number; left: number }
const label = { fill: 'var(--chart-axis-label)', style: { fontSize: 'var(--font-size-sm)' } } as const

export function YAxis({ scale, margin, width, format }: { scale: ScaleLinear<number, number> | ScaleLogarithmic<number, number>; margin: Margin; width: number; format: (v: number) => string }) {
  return (
    <g data-axis="y">
      {scale.ticks(4).map((v) => (
        <g key={v}>
          <line x1={margin.left} x2={width - margin.right} y1={scale(v)} y2={scale(v)} stroke="var(--chart-grid)" />
          <text x={margin.left - 8} y={scale(v)} textAnchor="end" dominantBaseline="middle" {...label}>
            {format(v)}
          </text>
        </g>
      ))}
    </g>
  )
}

export function XAxis({ scale, margin, height, width }: { scale: ScaleTime<number, number>; margin: Margin; height: number; width: number }) {
  const ticks = scale.ticks(Math.max(2, Math.floor(width / 120)))
  const format = scale.tickFormat()
  return (
    <g data-axis="x">
      <line x1={margin.left} x2={width - margin.right} y1={height - margin.bottom} y2={height - margin.bottom} stroke="var(--chart-axis)" />
      {ticks.map((t) => (
        <text key={+t} x={scale(t)} y={height - margin.bottom + 16} textAnchor="middle" {...label}>
          {format(t)}
        </text>
      ))}
    </g>
  )
}
