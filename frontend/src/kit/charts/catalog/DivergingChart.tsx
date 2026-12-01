import { useRef, useState } from 'react'
import { scaleLinear } from 'd3-scale'
import { formatValue, type NumericUnit } from '@/kit/formatters'
import { ExportButtons } from '../primitives/ExportButtons'
import { divergingToCsv } from '../primitives/exportData'
import { chartGeometry } from '../primitives/geometry'
import { Tooltip } from '../primitives/Tooltip'
import { useContainerWidth } from '../primitives/useContainerWidth'
import type { Tone } from './TimeSeriesChart'
import '../charts.css'

/** One labelled signed value. */
export type DivergingDatum = { id: string; label: string; value: number }

export type DivergingChartProps = {
  /** Accessible name of the chart. */
  label: string
  /** One horizontal bar per datum, in the order given. */
  data: DivergingDatum[]
  /** Unit of the values; formats the value labels. */
  unit: NumericUnit
  /** Semantic colours by sign. Default gain for positive, loss for negative. Zero is always neutral. */
  tone?: { positive?: Tone; negative?: Tone }
}

const { row: ROW, bar: BAR, pad: PAD, glyphWidth: CHAR, valueGap, zeroLineWidth } = chartGeometry.diverging

const labelStyle = { fill: 'var(--chart-axis-label)', style: { fontSize: 'var(--font-size-sm)' } } as const

/**
 * Horizontal bars either side of a zero line. Sign is shown by tone and by an explicit +/- in the value label.
 * Hover, touch and the arrow keys (Up/Down or Left/Right, Home, End, Escape) pick a bar and show its value.
 */
export default function DivergingChart({ label, data, unit, tone = {} }: DivergingChartProps) {
  const { ref, width } = useContainerWidth()
  const svgRef = useRef<SVGSVGElement>(null)
  const touching = useRef(false)
  const [active, setActive] = useState<number | null>(null)
  const format = (v: number) => formatValue(unit, v)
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

  const pick = (e: { clientY: number }) => {
    if (data.length === 0 || !ref.current) return
    const i = Math.floor((e.clientY - ref.current.getBoundingClientRect().top - PAD) / ROW)
    setActive(Math.min(data.length - 1, Math.max(0, i)))
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') return setActive(null)
    if (data.length === 0) return
    const last = data.length - 1
    const next =
      e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (active === null ? 0 : Math.min(last, active + 1))
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (active === null ? 0 : Math.max(0, active - 1))
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : null
    if (next === null) return
    e.preventDefault()
    setActive(next)
  }

  const shown = active === null ? undefined : data[active]

  return (
    <div
      ref={ref}
      className="kit-chart"
      onMouseMove={pick}
      onPointerDown={(e) => {
        touching.current = e.pointerType === 'touch'
        if (touching.current) pick(e)
      }}
      onMouseLeave={() => {
        // Browsers fire mouseleave after a tap; touch has no hover, so keep the row the tap picked.
        if (!touching.current) setActive(null)
      }}
    >
      <svg
        ref={svgRef}
        role="img"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="kit-chart-svg"
      >
        {shown && (
          <rect data-active-row x={0} y={PAD + active! * ROW} width={width} height={ROW} fill="var(--chart-crosshair)" opacity="var(--opacity-selection)" />
        )}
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
                x={d.value < 0 ? end - valueGap : end + valueGap}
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
        <line data-zero-line x1={zero} x2={zero} y1={PAD / 2} y2={height - PAD / 2} stroke="var(--chart-axis)" strokeWidth={zeroLineWidth} />
      </svg>
      {shown && (
        <Tooltip
          x={x(shown.value)}
          top={PAD + (active! + 1) * ROW}
          containerWidth={width}
          heading={shown.label}
          rows={[{ key: shown.id, label: 'Value', color: colorOf(shown.value), value: text(shown.value) }]}
        />
      )}
      <div className="kit-chart-footer">
        <span />
        <ExportButtons label={label} csv={() => divergingToCsv(data, unit)} getSvg={() => svgRef.current} />
      </div>
    </div>
  )
}
