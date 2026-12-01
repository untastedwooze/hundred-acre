import { useId, useRef, useState } from 'react'
import { bisector, extent, max } from 'd3-array'
import { scaleLinear, scaleTime } from 'd3-scale'
import { formatDate, formatValue, type NumericUnit } from '@/kit/formatters'
import { useTheme } from '@/kit/theme'
import { canvasThreshold } from '../canvasThreshold'
import { CanvasMarks, type CanvasLayer } from '../primitives/CanvasMarks'
import { ChartEmpty } from '../primitives/ChartEmpty'
import { XAxis, YAxis, type Margin } from '../primitives/axes'
import { ExportButtons } from '../primitives/ExportButtons'
import { barsToCsv, type Bar } from '../primitives/exportData'
import { chartGeometry as geo } from '../primitives/geometry'
import { LineMark } from '../primitives/marks'
import { nearestPoint } from '../primitives/nearest'
import { RANGE_PRESETS, presetRange, type RangePreset } from '../primitives/ranges'
import { Tooltip } from '../primitives/Tooltip'
import { useContainerWidth } from '../primitives/useContainerWidth'
import { useZoomPan } from '../primitives/useZoomPan'
import { windowSeries } from '../primitives/window'
import { yAxisMargin } from '../primitives/yAxisMargin'
import type { Range } from '../primitives/zoom'
import '../charts.css'

export type { Bar, RangePreset }

export type PriceChartProps = {
  /** Accessible name of the chart. */
  label: string
  /** Daily Bars, sorted by date. Dates are `YYYY-MM-DD`. */
  bars: Bar[]
  /** Unit of the prices (open, high, low, close, VWAP). Default 'money'. */
  unit?: NumericUnit
  /** Dates (`YYYY-MM-DD`) with no Bar where the line breaks instead of joining the days either side. */
  gaps?: string[]
  /** Range preset shown first. Default '1Y'. */
  defaultRange?: RangePreset
}

const { priceHeight, volumeHeight, paneGap, maxBarWidth } = geo.price
const BASE_MARGIN: Margin = geo.margin
const PRICE_TOP = BASE_MARGIN.top
const PRICE_BOTTOM = PRICE_TOP + priceHeight
const VOLUME_TOP = PRICE_BOTTOM + paneGap
const VOLUME_BOTTOM = VOLUME_TOP + volumeHeight
const HEIGHT = VOLUME_BOTTOM + BASE_MARGIN.bottom
const DAY = 86_400_000

type Timed = { time: number; value: number; bar: Bar }
const byTime = bisector<number, number>((t) => t).left

export default function PriceChart(props: PriceChartProps) {
  return props.bars.length === 0 ? <ChartEmpty label={props.label} /> : <PriceChartBody {...props} />
}

function PriceChartBody({ label, bars, unit = 'money', gaps = [], defaultRange = '1Y' }: PriceChartProps) {
  const { ref, width } = useContainerWidth()
  const svgRef = useRef<SVGSVGElement>(null)
  const touching = useRef(false)
  const theme = useTheme()
  const [cursor, setCursor] = useState<number | null>(null)
  // The zoom is either a preset (derived from the data) or a manual range; manual changes clear the preset.
  const [preset, setPreset] = useState<RangePreset | null>(defaultRange)
  const [manual, setManual] = useState<Range | null>(null)

  const points: Timed[] = bars.map((b) => ({ time: Date.parse(b.date), value: b.close, bar: b }))
  const full: Range = [points[0].time, points[points.length - 1].time]
  const zoom = preset ? presetRange(preset, full[0], full[1]) : manual
  const pick = (name: RangePreset) => {
    setPreset(name)
    setManual(null)
  }
  const setZoom = (r: Range | null) => {
    if (r === null) return pick('Max') // reset (or zooming out to everything) is the Max range
    setPreset(null)
    setManual(r)
  }
  const [from, to] = zoom ?? [-Infinity, Infinity]
  const [t0, t1] = zoom ?? full

  const win = windowSeries(points, from, to, 'linear')
  const visible = win.inside
  const format = (v: number) => formatValue(unit, v)
  const formatVolume = (v: number) => formatValue('count', v)

  const [lo = 0, hi = 1] = extent(win.values)
  const y = scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).range([PRICE_BOTTOM, PRICE_TOP]).nice()
  const vy = scaleLinear().domain([0, max(visible, (p) => p.bar.volume) || 1]).range([VOLUME_BOTTOM, VOLUME_TOP]).nice()
  const VOLUME_TICKS = 2
  const left = Math.max(yAxisMargin(y, format, BASE_MARGIN.left), yAxisMargin(vy, formatVolume, BASE_MARGIN.left, VOLUME_TICKS))
  const MARGIN: Margin = { ...BASE_MARGIN, left }
  const x = scaleTime().domain([t0, t1 === t0 ? t0 + 1 : t1]).range([MARGIN.left, width - MARGIN.right])
  const px = (t: number) => (t1 === t0 ? (MARGIN.left + width - MARGIN.right) / 2 : x(t))
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plot = { x: MARGIN.left, y: PRICE_TOP, width: plotWidth, height: VOLUME_BOTTOM - PRICE_TOP }
  const clipId = `kit-plot-${useId().replace(/[^\w-]/g, '')}`
  const barWidth = Math.max(1, Math.min(maxBarWidth, t1 === t0 ? maxBarWidth : (plotWidth * DAY * 0.8) / (t1 - t0)))

  // The line breaks between the Bar before and the Bar after a gap date.
  const gapTimes = gaps.map((g) => Date.parse(g)).sort((a, b) => a - b)
  const segments: Timed[][] = []
  for (const p of win.drawn) {
    const prev = segments.at(-1)?.at(-1)
    const i = prev ? byTime(gapTimes, prev.time + 1) : 0
    if (prev && i < gapTimes.length && gapTimes[i] < p.time) segments.push([p])
    else if (prev) segments.at(-1)!.push(p)
    else segments.push([p])
  }

  const times = visible.map((p) => ({ time: p.time }))
  const snapped = cursor === null ? undefined : nearestPoint(times, cursor)
  const hit = snapped && visible.find((p) => p.time === snapped.time)

  const { selection, handlers } = useZoomPan(ref, {
    plotLeft: MARGIN.left,
    plotWidth: Math.max(1, plotWidth),
    range: zoom ?? full,
    full,
    invert: (v) => x.invert(v).getTime(),
    onChange: setZoom,
  })

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const t = t1 === t0 ? t0 : x.invert(e.clientX - box.left).getTime()
    const near = nearestPoint(times, t)
    if (near) setCursor(near.time)
  }
  // As in the other kit charts: touch drives the crosshair at full extent, and pans once zoomed in.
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

  const onCanvas = win.drawn.length > canvasThreshold()
  const layers: CanvasLayer[] = onCanvas
    ? [
        ...segments.map((s, i): CanvasLayer => ({ id: `close-${i}`, points: s.map((p) => ({ x: px(p.time), y: y(p.value) })), color: theme.tone.accent, mark: 'line', curve: 'linear' })),
        { id: 'volume', points: visible.map((p) => ({ x: px(p.time), y: vy(p.bar.volume) })), color: theme.tone.muted, mark: 'bars', barWidth, baseline: VOLUME_BOTTOM },
      ]
    : []

  const rows = hit
    ? [
        { key: 'open', label: 'Open', value: format(hit.bar.open) },
        { key: 'high', label: 'High', value: format(hit.bar.high) },
        { key: 'low', label: 'Low', value: format(hit.bar.low) },
        { key: 'close', label: 'Close', color: 'var(--tone-accent)', value: format(hit.bar.close) },
        { key: 'volume', label: 'Volume', color: 'var(--tone-muted)', value: formatVolume(hit.bar.volume) },
        { key: 'vwap', label: 'VWAP', value: format(hit.bar.vwap) },
      ]
    : []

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
        if (!touching.current) setCursor(null)
      }}
    >
      {layers.length > 0 && <CanvasMarks layers={layers} width={width} height={HEIGHT} baseline={VOLUME_BOTTOM} clip={plot} />}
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
        <g data-pane="price" data-bottom={PRICE_BOTTOM}>
          <YAxis scale={y} margin={MARGIN} width={width} format={format} />
        </g>
        <g data-pane="volume" data-bottom={VOLUME_BOTTOM}>
          <YAxis scale={vy} margin={MARGIN} width={width} format={formatVolume} ticks={VOLUME_TICKS} />
        </g>
        <XAxis scale={x} margin={MARGIN} height={HEIGHT} width={width} />
        <defs>
          <clipPath id={clipId}>
            <rect {...plot} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} data-plot-clip>
          <g data-series="close">
            {!onCanvas && segments.map((s) => <LineMark key={s[0].time} points={s.map((p) => ({ x: px(p.time), y: y(p.value) }))} color="var(--tone-accent)" curve="linear" />)}
          </g>
          <g data-volume>
            {!onCanvas &&
              visible.map((p) => (
                <rect key={p.time} x={px(p.time) - barWidth / 2} y={vy(p.bar.volume)} width={barWidth} height={VOLUME_BOTTOM - vy(p.bar.volume)} fill="var(--tone-muted)" />
              ))}
          </g>
        </g>
        {selection && (
          <rect data-selection x={selection.from} y={PRICE_TOP} width={selection.to - selection.from} height={VOLUME_BOTTOM - PRICE_TOP} fill="var(--chart-crosshair)" opacity="var(--opacity-selection)" />
        )}
        {hit && (
          <g data-crosshair>
            <line x1={px(hit.time)} x2={px(hit.time)} y1={PRICE_TOP} y2={VOLUME_BOTTOM} stroke="var(--chart-crosshair)" />
            <circle cx={px(hit.time)} cy={y(hit.value)} r={geo.crosshairDotRadius} fill="var(--tone-accent)" />
          </g>
        )}
      </svg>
      {hit && <Tooltip x={px(hit.time)} containerWidth={width} heading={formatDate(hit.bar.date)} rows={rows} />}
      <div className="kit-chart-footer">
        <div role="group" aria-label={`${label} range`} className="kit-chart-presets">
          {RANGE_PRESETS.map((name) => (
            <button key={name} type="button" aria-pressed={preset === name} onClick={() => pick(name)}>
              {name}
            </button>
          ))}
        </div>
        <ExportButtons label={label} csv={() => barsToCsv(visible.map((p) => p.bar), unit)} getSvg={() => svgRef.current} />
      </div>
    </div>
  )
}
