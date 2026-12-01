import { scaleLinear } from 'd3-scale'
import { formatBps, formatCount, formatMoney, formatNumber, formatPercent } from '@/kit/formatters'
import { useContainerWidth } from '../primitives/useContainerWidth'
import type { Tone, Unit } from './TimeSeriesChart'

/** One labelled signed value. */
export type DivergingDatum = { id: string; label: string; value: number }

export type DivergingChartProps = {
  /** Accessible name of the chart. */
  label: string
  /** One horizontal bar per datum, in the order given. */
  data: DivergingDatum[]
  /** Unit of the values; formats the value labels. */
  unit: Unit
  /** Semantic colours by sign. Default gain for positive, loss for negative. Zero is always neutral. */
  tone?: { positive?: Tone; negative?: Tone }
}

const formatters: Record<Unit, (v: number) => string> = {
  money: formatMoney,
  percent: formatPercent,
  bps: formatBps,
  count: formatCount,
  number: formatNumber,
}

const ROW = 28
const BAR = 16
const PAD = 8
const CHAR = 8 // generous glyph width of the small numeric font

const labelStyle = { fill: 'var(--chart-axis-label)', style: { fontSize: 'var(--font-size-sm)' } } as const

/** Horizontal bars either side of a zero line. Sign is shown by tone and by an explicit +/- in the value label. */
export default function DivergingChart({ label, data, unit, tone = {} }: DivergingChartProps) {
  const { ref, width } = useContainerWidth()
  const format = formatters[unit]
  const text = (v: number) => (v > 0 ? `+${format(v)}` : format(v))

  const labelWidth = Math.max(0, ...data.map((d) => d.label.length)) * CHAR + PAD * 2
  const valueWidth = Math.max(0, ...data.map((d) => text(d.value).length)) * CHAR + PAD * 2
  const left = labelWidth + valueWidth
  const right = width - valueWidth
  const max = Math.max(0, ...data.map((d) => Math.abs(d.value))) || 1
  const x = scaleLinear().domain([-max, max]).range([left, right])
  const zero = x(0)
  const height = PAD * 2 + Math.max(1, data.length) * ROW

  const colorOf = (v: number) =>
    v > 0 ? `var(--tone-${tone.positive ?? 'gain'})` : v < 0 ? `var(--tone-${tone.negative ?? 'loss'})` : 'var(--tone-neutral)'

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
        {data.map((d, i) => {
          const cy = PAD + i * ROW + ROW / 2
          const end = x(d.value)
          return (
            <g key={d.id}>
              <text x={labelWidth - PAD} y={cy} textAnchor="end" dominantBaseline="middle" {...labelStyle}>
                {d.label}
              </text>
              <rect
                data-bar={d.id}
                x={Math.min(zero, end)}
                y={cy - BAR / 2}
                width={Math.abs(end - zero)}
                height={BAR}
                fill={colorOf(d.value)}
              />
              <text
                x={d.value < 0 ? end - 6 : end + 6}
                y={cy}
                textAnchor={d.value < 0 ? 'end' : 'start'}
                dominantBaseline="middle"
                fill="currentColor"
                style={{ fontSize: 'var(--font-size-sm)' }}
              >
                {text(d.value)}
              </text>
            </g>
          )
        })}
        <line data-zero-line x1={zero} x2={zero} y1={PAD / 2} y2={height - PAD / 2} stroke="var(--chart-axis)" strokeWidth={1.5} />
      </svg>
    </div>
  )
}
