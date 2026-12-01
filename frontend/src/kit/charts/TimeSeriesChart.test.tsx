import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { ChartGroup, TimeSeriesChart } from '@/kit/charts'

const DAY = 86_400_000
const series = [
  {
    id: 'a',
    label: 'Alpha',
    mark: 'area' as const,
    points: [
      { time: 0, value: 10 },
      { time: DAY, value: 20 },
      { time: 2 * DAY, value: 15 },
    ],
  },
  { id: 'b', label: 'Beta', points: [{ time: 0, value: 1 }, { time: 2 * DAY, value: 3 }] },
]

test('draws a line per series and an area where asked', () => {
  const { container } = render(<TimeSeriesChart label="Test" unit="count" series={series} />)
  expect(container.querySelectorAll('[data-series]')).toHaveLength(2)
  expect(container.querySelectorAll('[data-mark="area"]')).toHaveLength(1)
})

test('hovering shows a crosshair and a tooltip formatted by unit', () => {
  const { container } = render(<TimeSeriesChart label="Test" unit="money" series={series} />)
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 0 })
  const tip = screen.getByRole('tooltip')
  expect(tip.textContent).toContain('Alpha: $10.00')
  expect(tip.textContent).toContain('Beta: $1.00')
  expect(container.querySelector('[data-crosshair]')).not.toBeNull()
  fireEvent.mouseLeave(container.firstElementChild!)
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('crosshair is controlled from outside and reports hovers', () => {
  const onChange = vi.fn()
  const { container } = render(<TimeSeriesChart label="Test" unit="count" series={series} crosshair={DAY} onCrosshairChange={onChange} />)
  expect(screen.getByRole('tooltip').textContent).toContain('Alpha: 20')
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 0 })
  expect(onChange).toHaveBeenCalledWith(0)
  expect(screen.getByRole('tooltip').textContent).toContain('Alpha: 20') // stays controlled
})

test('time range limits the plotted points', () => {
  const { container } = render(<TimeSeriesChart label="Test" unit="count" series={series} crosshair={2 * DAY} timeRange={[DAY, 2 * DAY]} />)
  expect(container.querySelectorAll('[data-crosshair] circle')).toHaveLength(2)
  expect(screen.getByRole('tooltip').textContent).toContain('Beta: 3')
})

const xLabels = (c: HTMLElement) => [...c.querySelectorAll('[data-axis="x"] text')]

test('x-axis uses one date format for every tick', () => {
  const start = Date.UTC(2025, 0, 1)
  const pts = Array.from({ length: 20 }, (_, i) => ({ time: start + i * DAY, value: i }))
  const { container } = render(<TimeSeriesChart label="Test" unit="count" series={[{ id: 's', label: 'S', points: pts }]} />)
  const shapes = xLabels(container).map((t) => t.textContent!.replace(/\d/g, '9'))
  expect(new Set(shapes).size).toBe(1)
})

test('x-axis labels at the right edge are anchored inward so they are not clipped', () => {
  const { container } = render(<TimeSeriesChart label="Test" unit="count" series={series} />)
  const last = xLabels(container).at(-1)!
  const right = Number(last.getAttribute('x'))
  expect(last.getAttribute('text-anchor') === 'end' || right + 20 <= 640).toBe(true)
})

test('y-axis margin grows to fit wide labels', () => {
  const big = [{ id: 'p', label: 'P', points: [{ time: 0, value: 10 }, { time: DAY, value: 12345.67 }] }]
  const { container } = render(<TimeSeriesChart label="Test" unit="money" series={big} />)
  const left = Number(container.querySelector('[data-axis="y"] line')!.getAttribute('x1'))
  const longest = Math.max(...[...container.querySelectorAll('[data-axis="y"] text')].map((t) => t.textContent!.length))
  expect(left).toBeGreaterThanOrEqual(longest * 7 + 8)
})

test('log scale drops non-positive values', () => {
  const { container } = render(
    <TimeSeriesChart label="Test" unit="count" scale="log" series={[{ id: 'z', label: 'Z', points: [{ time: 0, value: 0 }, { time: 1, value: 5 }, { time: 2, value: 50 }] }]} />,
  )
  expect(container.querySelector('[data-series="z"] path')?.getAttribute('d')?.match(/L/g)).toHaveLength(1)
})

test('double-click asks a controlled chart to reset its time range', () => {
  const onTimeRangeChange = vi.fn()
  const { container } = render(
    <TimeSeriesChart label="Test" unit="count" series={series} timeRange={[0, DAY]} onTimeRangeChange={onTimeRangeChange} />,
  )
  expect(container.firstElementChild!.getAttribute('data-range-to')).toBe(String(DAY))
  fireEvent.doubleClick(container.firstElementChild!)
  expect(onTimeRangeChange).toHaveBeenCalledWith(null)
  // Controlled: the chart does not change its own range.
  expect(container.firstElementChild!.getAttribute('data-range-to')).toBe(String(DAY))
})

test('exposes an accessible name and is focusable', () => {
  render(<TimeSeriesChart label="Equity curve" unit="count" series={series} />)
  const chart = screen.getByRole('img', { name: 'Equity curve' })
  expect(chart.getAttribute('tabindex')).toBe('0')
})

test('arrow keys move the focused point and update the tooltip', () => {
  render(<TimeSeriesChart label="Test" unit="count" series={series} />)
  const chart = screen.getByRole('img', { name: 'Test' })
  fireEvent.keyDown(chart, { key: 'ArrowRight' })
  expect(screen.getByRole('tooltip').textContent).toContain('Alpha: 10')
  fireEvent.keyDown(chart, { key: 'ArrowRight' })
  expect(screen.getByRole('tooltip').textContent).toContain('Alpha: 20')
  fireEvent.keyDown(chart, { key: 'ArrowLeft' })
  expect(screen.getByRole('tooltip').textContent).toContain('Alpha: 10')
  fireEvent.keyDown(chart, { key: 'End' })
  expect(screen.getByRole('tooltip').textContent).toContain('Alpha: 15')
  fireEvent.keyDown(chart, { key: 'ArrowRight' }) // clamps at the end
  expect(screen.getByRole('tooltip').textContent).toContain('Alpha: 15')
  fireEvent.keyDown(chart, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('keyboard moves report through onCrosshairChange', () => {
  const onChange = vi.fn()
  render(<TimeSeriesChart label="Test" unit="count" series={series} onCrosshairChange={onChange} />)
  fireEvent.keyDown(screen.getByRole('img', { name: 'Test' }), { key: 'ArrowRight' })
  expect(onChange).toHaveBeenCalledWith(0)
})

test('multi-series charts show a legend entry per series; single-series charts do not', () => {
  const { rerender } = render(<TimeSeriesChart label="Test" unit="count" series={series} />)
  const group = screen.getByRole('group', { name: 'Test legend' })
  expect(group.querySelectorAll('button')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Alpha' }).getAttribute('aria-pressed')).toBe('true')
  rerender(<TimeSeriesChart label="Test" unit="count" series={[series[0]]} />)
  expect(screen.queryByRole('group', { name: 'Test legend' })).toBeNull()
})

test('clicking a legend entry hides that series and rescales the axis', () => {
  const { container } = render(<TimeSeriesChart label="Test" unit="count" series={series} crosshair={DAY} />)
  const ticks = () => [...container.querySelectorAll('svg text')].map((t) => t.textContent)
  expect(ticks()).toContain('20')
  fireEvent.click(screen.getByRole('button', { name: 'Alpha' }))
  expect(container.querySelector('[data-series="a"]')).toBeNull()
  expect(container.querySelector('[data-series="b"]')).not.toBeNull()
  expect(ticks()).not.toContain('20')
  expect(screen.getByRole('tooltip').textContent).not.toContain('Alpha')
  expect(screen.getByRole('button', { name: 'Alpha' }).getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(screen.getByRole('button', { name: 'Alpha' }))
  expect(container.querySelector('[data-series="a"]')).not.toBeNull()
})

test('the last visible series cannot be hidden', () => {
  render(<TimeSeriesChart label="Test" unit="count" series={series} />)
  fireEvent.click(screen.getByRole('button', { name: 'Alpha' }))
  fireEvent.click(screen.getByRole('button', { name: 'Beta' }))
  expect(screen.getByRole('button', { name: 'Beta' }).getAttribute('aria-pressed')).toBe('true')
})

const ptsOnly = [{ id: 'p', label: 'P', points: [{ time: 0, value: 1 }, { time: DAY, value: 2 }, { time: 2 * DAY, value: 3 }] }]
const chartOf = (name: string) => screen.getByRole('img', { name }).parentElement!

test('linked charts in a group share the crosshair; unlinked ones stay independent', () => {
  render(
    <ChartGroup>
      <TimeSeriesChart label="One" unit="count" series={ptsOnly} linked />
      <TimeSeriesChart label="Two" unit="count" series={ptsOnly} linked />
      <TimeSeriesChart label="Alone" unit="count" series={ptsOnly} />
    </ChartGroup>,
  )
  fireEvent.mouseMove(chartOf('One'), { clientX: 0 })
  expect(chartOf('One').querySelector('[data-crosshair]')).not.toBeNull()
  expect(chartOf('Two').querySelector('[data-crosshair]')).not.toBeNull()
  expect(chartOf('Alone').querySelector('[data-crosshair]')).toBeNull()
  fireEvent.mouseLeave(chartOf('One'))
  expect(chartOf('Two').querySelector('[data-crosshair]')).toBeNull()
})

test('linked charts share the time range; double-click resets all', () => {
  render(
    <ChartGroup>
      <TimeSeriesChart label="One" unit="count" series={ptsOnly} linked />
      <TimeSeriesChart label="Two" unit="count" series={ptsOnly} linked />
    </ChartGroup>,
  )
  fireEvent.wheel(chartOf('One'), { deltaY: -200, clientX: 300 })
  const from = chartOf('Two').getAttribute('data-range-from')
  expect(from).toBe(chartOf('One').getAttribute('data-range-from'))
  expect(Number(from)).toBeGreaterThan(0)
  fireEvent.doubleClick(chartOf('Two'))
  expect(chartOf('One').getAttribute('data-range-from')).toBe('0')
})

test('a linked chart outside any group behaves independently', () => {
  const { container } = render(<TimeSeriesChart label="Test" unit="count" series={ptsOnly} linked />)
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 0 })
  expect(container.querySelector('[data-crosshair]')).not.toBeNull()
})
