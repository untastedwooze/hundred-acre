import { useState } from 'react'
import { scaleLinear, scaleLog, scaleTime } from 'd3-scale'
import { extent } from 'd3-array'
import { formatBps, formatCount, formatDate, formatMoney, formatNumber, formatPercent } from '@/kit/formatters'
import { useTheme } from '@/kit/theme'
import { CanvasMarks, type CanvasLayer } from '../primitives/CanvasMarks'
import { XAxis, YAxis, type Margin } from '../primitives/axes'
import { AreaMark, LineMark, type Curve } from '../primitives/marks'
import { nearestPoint } from '../primitives/nearest'
import { Tooltip } from '../primitives/Tooltip'
import { useContainerWidth } from '../primitives/useContainerWidth'

export type Unit = 'money' | 'percent' | 'bps' | 'count' | 'number'
export type Tone = 'gain' | 'loss' | 'neutral' | 'accent' | 'warning' | 'muted'
/** `time` is epoch milliseconds. */
export type TimeSeriesPoint = { time: number; value: number }
export type TimeSeries = {
  id: string
  label: string
  /** Sorted by time. */
  points: TimeSeriesPoint[]
  /** Semantic colour. Without one, series take the categorical palette in order. */
  tone?: Tone
  /** Default 'line'. */
  mark?: 'line' | 'area'
  /** Default 'linear'; 'step' holds each value until the next point. */
  curve?: Curve
}
/** A labelled vertical rule at one moment, e.g. an event. */
export type ChartMarker = { id: string; time: number; label: string }

export type TimeSeriesChartProps = {
  /** Accessible name of the chart. */
  label: string
  series: TimeSeries[]
  /** Unit of the values; formats axis ticks and tooltips. */
  unit: Unit
  /** Value axis scale. 'log' ignores non-positive values and has no zero baseline. Default 'linear'. */
  scale?: 'linear' | 'log'
  /** Linear scale includes zero (default true). */
  zeroBaseline?: boolean
  markers?: ChartMarker[]
  /** Crosshair time (epoch ms), or null for none. Controlled when given; pair with onCrosshairChange. */
  crosshair?: number | null
  onCrosshairChange?: (time: number | null) => void
  /** Visible time range [from, to] in epoch ms. Defaults to the extent of the data. */
  timeRange?: readonly [number, number]
  /** A series with more visible points than this is drawn on canvas instead of SVG. Default 2000. */
  canvasThreshold?: number
}

const formatters: Record<Unit, (v: number) => string> = {
  money: formatMoney,
  percent: formatPercent,
  bps: formatBps,
  count: formatCount,
  number: formatNumber,
}

const HEIGHT = 240
const MARGIN: Margin = { top: 16, right: 16, bottom: 28, left: 64 }

const colorOf = (s: TimeSeries, i: number) => (s.tone ? `var(--tone-${s.tone})` : `var(--series-${(i % 8) + 1})`)

export default function TimeSeriesChart({
  label,
  series,
  unit,
  scale = 'linear',
  zeroBaseline = true,
  markers = [],
  crosshair,
  onCrosshairChange,
  timeRange,
  canvasThreshold = 2000,
}: TimeSeriesChartProps) {
  const { ref, width } = useContainerWidth()
  const theme = useTheme()
  const [innerCrosshair, setInnerCrosshair] = useState<number | null>(null)
  const controlled = crosshair !== undefined
  const cursor = controlled ? crosshair : innerCrosshair
  const setCursor = (t: number | null) => {
    if (!controlled) setInnerCrosshair(t)
    onCrosshairChange?.(t)
  }
  const format = formatters[unit]
  const isLog = scale === 'log'

  const [from, to] = timeRange ?? [-Infinity, Infinity]
  const visible = series.map((s) => ({
    ...s,
    points: s.points.filter((p) => p.time >= from && p.time <= to && (!isLog || p.value > 0)),
  }))

  const allPoints = visible.flatMap((s) => s.points)
  const [t0 = 0, t1 = 1] = timeRange ?? extent(allPoints, (p) => p.time)
  const [lo = 0, hi = 1] = extent(allPoints, (p) => p.value)

  const x = scaleTime()
    .domain([t0, t1 === t0 ? t0 + 1 : t1])
    .range([MARGIN.left, width - MARGIN.right])
  const plotBottom = HEIGHT - MARGIN.bottom
  const y = isLog
    ? scaleLog()
        .domain([lo, hi === lo ? lo * 10 : hi])
        .range([plotBottom, MARGIN.top])
        .nice()
    : scaleLinear()
        .domain(zeroBaseline ? [Math.min(0, lo), Math.max(0, hi) || 1] : [lo, hi === lo ? lo + 1 : hi])
        .range([plotBottom, MARGIN.top])
        .nice()
  const baseline = isLog || !zeroBaseline ? plotBottom : y(0)
  // A single-moment chart sits mid-plot instead of on the left edge.
  const px = (t: number) => (t1 === t0 ? (MARGIN.left + width - MARGIN.right) / 2 : x(t))

  const times = [...new Set(allPoints.map((p) => p.time))].sort((a, b) => a - b).map((time) => ({ time }))
  const snapped = cursor === null ? undefined : nearestPoint(times, cursor)

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const t = t1 === t0 ? t0 : x.invert(e.clientX - box.left).getTime()
    const hit = nearestPoint(times, t)
    if (hit) setCursor(hit.time)
  }

  const dense = visible.map((s) => s.points.length > canvasThreshold)
  // Canvas cannot read CSS variables, so resolve the same tokens from the active theme object.
  const canvasColor = (s: TimeSeries, i: number) => (s.tone ? theme.tone[s.tone] : theme.series[i % 8])
  const layers: CanvasLayer[] = visible.flatMap((s, i) =>
    dense[i]
      ? [{ id: s.id, points: s.points.map((p) => ({ x: px(p.time), y: y(p.value) })), color: canvasColor(s, i), mark: s.mark ?? 'line', curve: s.curve ?? 'linear' }]
      : [],
  )

  const rows =
    snapped === undefined
      ? []
      : visible.flatMap((s, i) => {
          const p = nearestPoint(s.points, snapped.time)
          return p ? [{ key: s.id, label: s.label, color: colorOf(s, i), value: format(p.value) }] : []
        })

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }} onMouseMove={onMove} onMouseLeave={() => setCursor(null)}>
      {layers.length > 0 && <CanvasMarks layers={layers} width={width} height={HEIGHT} baseline={baseline} />}
      <svg role="img" aria-label={label} width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} style={{ display: 'block' }}>
        <YAxis scale={y} margin={MARGIN} width={width} format={format} />
        <XAxis scale={x} margin={MARGIN} height={HEIGHT} width={width} />
        {markers.map((m) => {
          // A marker outside the range is pinned to the nearest edge rather than dropped.
          const mx = px(Math.min(t1, Math.max(t0, m.time)))
          return (
            <g key={m.id} data-chart-marker>
              <line x1={mx} x2={mx} y1={MARGIN.top} y2={plotBottom} stroke="var(--chart-axis-label)" strokeDasharray="4 3" />
              <path d={`M ${mx} ${MARGIN.top} l -4 -6 h 8 z`} fill="var(--chart-axis-label)" />
              <title>{m.label}</title>
            </g>
          )
        })}
        {visible.map((s, i) => {
          if (dense[i]) return <g key={s.id} data-series={s.id} />
          const pts = s.points.map((p) => ({ x: px(p.time), y: y(p.value) }))
          const color = colorOf(s, i)
          return (
            <g key={s.id} data-series={s.id}>
              {s.mark === 'area' && <AreaMark points={pts} color={color} baseline={baseline} curve={s.curve ?? 'linear'} />}
              <LineMark points={pts} color={color} curve={s.curve ?? 'linear'} />
            </g>
          )
        })}
        {snapped && (
          <g data-crosshair>
            <line x1={px(snapped.time)} x2={px(snapped.time)} y1={MARGIN.top} y2={plotBottom} stroke="var(--chart-crosshair)" />
            {visible.map((s, i) => {
              const p = nearestPoint(s.points, snapped.time)
              return p && <circle key={s.id} cx={px(p.time)} cy={y(p.value)} r={4} fill={colorOf(s, i)} />
            })}
          </g>
        )}
      </svg>
      {snapped && (
        <Tooltip x={px(snapped.time)} containerWidth={width} heading={formatDate(new Date(snapped.time).toISOString())} rows={rows} />
      )}
    </div>
  )
}
