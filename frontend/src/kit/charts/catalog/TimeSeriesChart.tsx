import { useId, useRef, useState } from 'react'
import { useChartGroup } from '../primitives/chartGroupContext'
import { useZoomPan } from '../primitives/useZoomPan'
import type { Range } from '../primitives/zoom'
import { scaleLinear, scaleLog, scaleTime } from 'd3-scale'
import { extent } from 'd3-array'
import { formatDate, formatValue, type NumericUnit } from '@/kit/formatters'
import { useTheme } from '@/kit/theme'
import { CanvasMarks, type CanvasLayer } from '../primitives/CanvasMarks'
import { XAxis, YAxis, type Margin } from '../primitives/axes'
import { yAxisMargin } from '../primitives/yAxisMargin'
import { AreaMark, LineMark, type Curve } from '../primitives/marks'
import { nearestPoint } from '../primitives/nearest'
import { windowSeries } from '../primitives/window'
import { Legend } from '../primitives/Legend'
import { ExportButtons } from '../primitives/ExportButtons'
import { seriesToCsv } from '../primitives/exportData'
import { Tooltip } from '../primitives/Tooltip'
import { chartGeometry as geo } from '../primitives/geometry'
import { canvasThreshold } from '../canvasThreshold'
import '../charts.css'
import { useContainerWidth } from '../primitives/useContainerWidth'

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
  unit: NumericUnit
  /** Value axis scale. 'log' ignores non-positive values and has no zero baseline. Default 'linear'. */
  scale?: 'linear' | 'log'
  /** Linear scale includes zero (default true). */
  zeroBaseline?: boolean
  markers?: ChartMarker[]
  /** Crosshair time (epoch ms), or null for none. Controlled when given; pair with onCrosshairChange. */
  crosshair?: number | null
  onCrosshairChange?: (time: number | null) => void
  /**
   * Visible time range [from, to] in epoch ms. Controlled when given (null shows the whole extent of the
   * data); pair with onTimeRangeChange. Left out, the chart keeps its own zoom state.
   */
  timeRange?: readonly [number, number] | null
  /** Fired by drag-select, wheel zoom, pan and pinch with the new range, and by double-click with null (reset). */
  onTimeRangeChange?: (range: readonly [number, number] | null) => void
  /**
   * Join the enclosing ChartGroup: share its crosshair and time range with the other linked charts.
   * No effect outside a group; explicit crosshair / timeRange props take precedence.
   */
  linked?: boolean
}

const HEIGHT = geo.height
const BASE_MARGIN: Margin = geo.margin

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
  onTimeRangeChange,
  linked = false,
}: TimeSeriesChartProps) {
  const group = useChartGroup()
  const g = linked ? group : null
  const { ref, width } = useContainerWidth()
  const svgRef = useRef<SVGSVGElement>(null)
  const touching = useRef(false)
  const theme = useTheme()
  const [innerCrosshair, setInnerCrosshair] = useState<number | null>(null)
  const controlled = crosshair !== undefined
  const cursor = controlled ? crosshair : g ? g.crosshair : innerCrosshair
  const setCursor = (t: number | null) => {
    if (!controlled) (g ? g.setCrosshair : setInnerCrosshair)(t)
    onCrosshairChange?.(t)
  }
  const [innerRange, setInnerRange] = useState<Range | null>(null)
  const rangeControlled = timeRange !== undefined
  const zoom = rangeControlled ? timeRange : g ? g.timeRange : innerRange
  const setZoom = (r: Range | null) => {
    if (!rangeControlled) (g ? g.setTimeRange : setInnerRange)(r)
    onTimeRangeChange?.(r)
  }
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) =>
    setHidden((h) => {
      const next = new Set(h)
      if (next.has(id)) next.delete(id)
      else if (series.some((s) => s.id !== id && !next.has(s.id))) next.add(id) // keep one series visible
      return next
    })
  const format = (v: number) => formatValue(unit, v)
  const isLog = scale === 'log'

  // The full extent covers every series, hidden or not, so zoom bounds stay stable when toggling.
  const [dataMin = 0, dataMax = 1] = extent(
    series.flatMap((s) => s.points),
    (p) => p.time,
  )
  const full: Range = [dataMin, dataMax]
  const [from, to] = zoom ?? [-Infinity, Infinity]
  // Colours follow a series' position in `series`, so hiding one never recolours the others.
  const colors = series.map(colorOf)
  const visible = series
    // Canvas cannot read CSS variables, so it gets the same tokens resolved from the active theme object.
    .map((s, i) => ({ ...s, color: colors[i], canvasColor: s.tone ? theme.tone[s.tone] : theme.series[i % 8] }))
    .filter((s) => !hidden.has(s.id))
    .map((s) => {
      const w = windowSeries(isLog ? s.points.filter((p) => p.value > 0) : s.points, from, to, s.curve ?? 'linear')
      // `points` are those inside the range; `drawn` reaches one point past each edge, clipped to the plot.
      return { ...s, points: w.inside, drawn: w.drawn, fit: w.values }
    })

  const allPoints = visible.flatMap((s) => s.points)
  const [t0 = 0, t1 = 1] = zoom ?? extent(allPoints, (p) => p.time)
  const [lo = 0, hi = 1] = extent(visible.flatMap((s) => s.fit))

  const plotBottom = HEIGHT - BASE_MARGIN.bottom
  const y = isLog
    ? scaleLog()
        .domain([lo, hi === lo ? lo * 10 : hi])
        .range([plotBottom, BASE_MARGIN.top])
        .nice()
    : scaleLinear()
        .domain(zeroBaseline ? [Math.min(0, lo), Math.max(0, hi) || 1] : [lo, hi === lo ? lo + 1 : hi])
        .range([plotBottom, BASE_MARGIN.top])
        .nice()
  // The left margin grows with the widest value label so none is clipped.
  const MARGIN: Margin = { ...BASE_MARGIN, left: yAxisMargin(y, format, BASE_MARGIN.left) }
  const x = scaleTime()
    .domain([t0, t1 === t0 ? t0 + 1 : t1])
    .range([MARGIN.left, width - MARGIN.right])
  const baseline = isLog || !zeroBaseline ? plotBottom : y(0)
  const plot = { x: MARGIN.left, y: MARGIN.top, width: Math.max(0, width - MARGIN.left - MARGIN.right), height: plotBottom - MARGIN.top }
  const clipId = `kit-plot-${useId().replace(/[^\w-]/g, '')}`
  // A single-moment chart sits mid-plot instead of on the left edge.
  const px = (t: number) => (t1 === t0 ? (MARGIN.left + width - MARGIN.right) / 2 : x(t))

  const times = [...new Set(allPoints.map((p) => p.time))].sort((a, b) => a - b).map((time) => ({ time }))
  const snapped = cursor === null ? undefined : nearestPoint(times, cursor)

  const { selection, handlers } = useZoomPan(ref, {
    plotLeft: MARGIN.left,
    plotWidth: Math.max(1, width - MARGIN.left - MARGIN.right),
    range: zoom ?? full,
    full,
    invert: (px) => x.invert(px).getTime(),
    onChange: setZoom,
  })

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const t = t1 === t0 ? t0 : x.invert(e.clientX - box.left).getTime()
    const hit = nearestPoint(times, t)
    if (hit) setCursor(hit.time)
  }

  // Touch gestures: a one-finger drag drives the crosshair while the chart shows its full extent (nothing
  // to pan), but pans the chart once zoomed in (useZoomPan handles the pan and two-finger pinch), so the
  // two never fight. Vertical swipes always scroll the page (touch-action: pan-y).
  function onTouch(e: React.PointerEvent<HTMLDivElement>) {
    touching.current = e.pointerType === 'touch'
    if (e.pointerType === 'touch' && zoom === null) onMove(e)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') return setCursor(null)
    if (times.length === 0) return
    const at = snapped ? times.findIndex((p) => p.time === snapped.time) : -1
    const next =
      e.key === 'ArrowRight' ? Math.min(times.length - 1, at + 1)
      : e.key === 'ArrowLeft' ? Math.max(0, at < 0 ? 0 : at - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? times.length - 1
      : null
    if (next === null) return
    e.preventDefault()
    setCursor(times[next].time)
  }

  // Past the threshold in total, every visible series moves to canvas together, so they stay visually consistent.
  const onCanvas = allPoints.length > canvasThreshold()
  const dense = visible.map(() => onCanvas)
  const layers: CanvasLayer[] = visible.flatMap((s, i) =>
    dense[i]
      ? [{ id: s.id, points: s.drawn.map((p) => ({ x: px(p.time), y: y(p.value) })), color: s.canvasColor, mark: s.mark ?? 'line', curve: s.curve ?? 'linear' }]
      : [],
  )

  const rows =
    snapped === undefined
      ? []
      : visible.flatMap((s) => {
          const p = nearestPoint(s.points, snapped.time)
          return p ? [{ key: s.id, label: s.label, color: s.color, value: format(p.value) }] : []
        })

  return (
    <div
      ref={ref}
      data-range-from={t0}
      data-range-to={t1}
      className="kit-chart"
      onMouseDown={handlers.onMouseDown}
      onMouseMove={(e) => {
        handlers.onMouseMove(e)
        onMove(e)
      }}
      onMouseUp={handlers.onMouseUp}
      onDoubleClick={handlers.onDoubleClick}
      onPointerDown={onTouch}
      onPointerMove={onTouch}
      onMouseLeave={() => {
        handlers.onMouseLeave()
        // Browsers fire mouseleave after a tap; touch has no hover, so keep the crosshair the tap placed.
        if (!touching.current) setCursor(null)
      }}
    >
      {layers.length > 0 && <CanvasMarks layers={layers} width={width} height={HEIGHT} baseline={baseline} clip={plot} />}
      <svg
        ref={svgRef}
        role="img"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onBlur={() => setCursor(null)}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="kit-chart-svg"
      >
        <YAxis scale={y} margin={MARGIN} width={width} format={format} />
        <XAxis scale={x} margin={MARGIN} height={HEIGHT} width={width} />
        {markers.map((m) => {
          // A marker outside the range is pinned to the nearest edge rather than dropped.
          const mx = px(Math.min(t1, Math.max(t0, m.time)))
          return (
            <g key={m.id} data-chart-marker>
              <line x1={mx} x2={mx} y1={MARGIN.top} y2={plotBottom} stroke="var(--chart-axis-label)" strokeDasharray={geo.markerDash} />
              <path d={`M ${mx} ${MARGIN.top} l -${geo.markerCapHalf} -${geo.markerCapHeight} h ${geo.markerCapHalf * 2} z`} fill="var(--chart-axis-label)" />
              <title>{m.label}</title>
            </g>
          )
        })}
        <defs>
          <clipPath id={clipId}>
            <rect {...plot} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} data-plot-clip>
        {visible.map((s, i) => {
          if (dense[i]) return <g key={s.id} data-series={s.id} />
          const pts = s.drawn.map((p) => ({ x: px(p.time), y: y(p.value) }))
          const color = s.color
          return (
            <g key={s.id} data-series={s.id}>
              {s.mark === 'area' && <AreaMark points={pts} color={color} baseline={baseline} curve={s.curve ?? 'linear'} />}
              <LineMark points={pts} color={color} curve={s.curve ?? 'linear'} />
            </g>
          )
        })}
        </g>
        {selection && (
          <rect data-selection x={selection.from} y={MARGIN.top} width={selection.to - selection.from} height={plotBottom - MARGIN.top} fill="var(--chart-crosshair)" opacity="var(--opacity-selection)" />
        )}
        {snapped && (
          <g data-crosshair>
            <line x1={px(snapped.time)} x2={px(snapped.time)} y1={MARGIN.top} y2={plotBottom} stroke="var(--chart-crosshair)" />
            {visible.map((s) => {
              const p = nearestPoint(s.points, snapped.time)
              return p && <circle key={s.id} cx={px(p.time)} cy={y(p.value)} r={geo.crosshairDotRadius} fill={s.color} />
            })}
          </g>
        )}
      </svg>
      {snapped && (
        <Tooltip x={px(snapped.time)} containerWidth={width} heading={formatDate(new Date(snapped.time).toISOString())} rows={rows} />
      )}
      {/* Below the plot, so the buttons never sit under the tooltip. */}
      <div className="kit-chart-footer">
        {series.length > 1 ? (
          <Legend
            label={`${label} legend`}
            entries={series.map((s, i) => ({ id: s.id, label: s.label, color: colors[i], hidden: hidden.has(s.id) }))}
            onToggle={toggle}
          />
        ) : (
          <span />
        )}
        <ExportButtons
          label={label}
          // Only series the legend has not hidden, within the visible range.
          csv={() => seriesToCsv(visible, unit, zoom ?? undefined)}
          getSvg={() => svgRef.current}
          legend={series.length > 1 ? visible.map((s) => ({ label: s.label, color: s.color })) : []}
        />
      </div>
    </div>
  )
}
