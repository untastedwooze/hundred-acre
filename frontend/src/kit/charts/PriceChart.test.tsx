import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PriceChart, type Bar } from '@/kit/charts'
import { setCanvasThresholdForTests } from './canvasThreshold'
import { installTheme, setThemeChoice } from '@/kit/theme'

const DAY = 86_400_000
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

/** n consecutive calendar days ending on `end` (UTC), deterministic values. */
function bars(n: number, end = '2025-06-30'): Bar[] {
  const last = Date.parse(end)
  return Array.from({ length: n }, (_, i) => {
    const t = last - (n - 1 - i) * DAY
    const close = 100 + (i % 10)
    return { date: iso(t), open: close - 1, high: close + 2, low: close - 2, close, volume: 1_000 + i, vwap: close + 0.5 }
  })
}
const T = (date: string) => Date.parse(date)
const from = (c: HTMLElement) => Number(c.firstElementChild!.getAttribute('data-range-from'))
const to = (c: HTMLElement) => Number(c.firstElementChild!.getAttribute('data-range-to'))
const pressed = () => screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  installTheme()
  setThemeChoice('light')
})
afterEach(() => {
  vi.restoreAllMocks()
  setCanvasThresholdForTests(null)
})

test('draws the close line and a volume bar per visible day', () => {
  const { container } = render(<PriceChart label="P" bars={bars(10)} defaultRange="Max" />)
  expect(container.querySelectorAll('[data-series="close"] path[data-mark="line"]')).toHaveLength(1)
  expect(container.querySelectorAll('[data-volume] rect')).toHaveLength(10)
})

test('hovering a day shows the whole Bar, prices in the unit and volume as a count', () => {
  const { container } = render(<PriceChart label="P" bars={bars(3)} defaultRange="Max" />)
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 0 })
  const tip = screen.getByRole('tooltip').textContent!
  expect(tip).toContain('Jun 28, 2025')
  expect(tip).toContain('Open: $99.00')
  expect(tip).toContain('High: $102.00')
  expect(tip).toContain('Low: $98.00')
  expect(tip).toContain('Close: $100.00')
  expect(tip).toContain('Volume: 1,000')
  expect(tip).toContain('VWAP: $100.50')
  fireEvent.mouseLeave(container.firstElementChild!)
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('the price unit formats prices', () => {
  const { container } = render(<PriceChart label="P" bars={bars(3)} unit="number" defaultRange="Max" />)
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 0 })
  expect(screen.getByRole('tooltip').textContent).toContain('Close: 100.00')
})

test('one crosshair spans the price and the volume panes', () => {
  const { container } = render(<PriceChart label="P" bars={bars(5)} defaultRange="Max" />)
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 0 })
  const line = container.querySelector('[data-crosshair] line')!
  const priceBottom = Number(container.querySelector('[data-pane="price"]')!.getAttribute('data-bottom'))
  const volumeBottom = Number(container.querySelector('[data-pane="volume"]')!.getAttribute('data-bottom'))
  expect(Number(line.getAttribute('y2'))).toBe(volumeBottom)
  expect(volumeBottom).toBeGreaterThan(priceBottom)
  expect(container.querySelectorAll('[data-crosshair]')).toHaveLength(1)
})

test('arrow keys move the crosshair day by day', () => {
  render(<PriceChart label="P" bars={bars(3)} defaultRange="Max" />)
  const chart = screen.getByRole('img', { name: 'P' })
  fireEvent.keyDown(chart, { key: 'ArrowRight' })
  expect(screen.getByRole('tooltip').textContent).toContain('Jun 28, 2025')
  fireEvent.keyDown(chart, { key: 'End' })
  expect(screen.getByRole('tooltip').textContent).toContain('Jun 30, 2025')
  fireEvent.keyDown(chart, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('shows the six range presets and defaults to 1Y, relative to the last Bar', () => {
  const { container } = render(<PriceChart label="P" bars={bars(1000)} />)
  expect(screen.getByRole('group', { name: 'P range' }).querySelectorAll('button')).toHaveLength(6)
  expect(['1M', '6M', 'YTD', '1Y', '5Y', 'Max'].every((n) => screen.getByRole('button', { name: n }))).toBe(true)
  expect(pressed()).toEqual(['1Y'])
  expect(to(container)).toBe(T('2025-06-30'))
  expect(from(container)).toBe(T('2024-06-30'))
})

test('the default range is a prop', () => {
  render(<PriceChart label="P" bars={bars(1000)} defaultRange="6M" />)
  expect(pressed()).toEqual(['6M'])
})

test('presets zoom the loaded data: 1M, 6M, YTD, 5Y, Max', () => {
  const { container } = render(<PriceChart label="P" bars={bars(3000)} />)
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('1M')
  expect(from(container)).toBe(T('2025-05-30'))
  click('6M')
  expect(from(container)).toBe(T('2024-12-30'))
  click('YTD')
  expect(from(container)).toBe(T('2025-01-01'))
  click('5Y')
  expect(from(container)).toBe(T('2020-06-30'))
  click('Max')
  expect(from(container)).toBe(T(bars(3000)[0].date))
  expect(pressed()).toEqual(['Max'])
})

test('a preset longer than the data shows everything', () => {
  const { container } = render(<PriceChart label="P" bars={bars(30)} />)
  expect(from(container)).toBe(T(bars(30)[0].date))
})

test('manual zoom clears the preset highlight; double-click resets to Max', () => {
  const { container } = render(<PriceChart label="P" bars={bars(1000)} />)
  fireEvent.wheel(container.firstElementChild!, { deltaY: -200, clientX: 300 })
  expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
  fireEvent.doubleClick(container.firstElementChild!)
  expect(pressed()).toEqual(['Max'])
  expect(from(container)).toBe(T(bars(1000)[0].date))
})

test('the line breaks at gap dates instead of joining the days either side', () => {
  const all = bars(6)
  const withHole = all.filter((b) => b.date !== '2025-06-27')
  const joined = render(<PriceChart label="J" bars={withHole} defaultRange="Max" />)
  expect(joined.container.querySelectorAll('[data-series="close"] path[data-mark="line"]')).toHaveLength(1)
  joined.unmount()
  const { container } = render(<PriceChart label="G" bars={withHole} gaps={['2025-06-27']} defaultRange="Max" />)
  expect(container.querySelectorAll('[data-series="close"] path[data-mark="line"]')).toHaveLength(2)
})

test('past the canvas threshold the marks move to canvas and the tooltip still works', () => {
  setCanvasThresholdForTests(100)
  const calls: string[] = []
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : () => calls.push(k)),
    set: (t, k: string, v) => ((t[k] = v), true),
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  const { container } = render(<PriceChart label="P" bars={bars(300)} defaultRange="Max" />)
  expect(container.querySelectorAll('canvas')).toHaveLength(1)
  expect(container.querySelector('path[data-mark="line"]')).toBeNull()
  expect(container.querySelector('[data-volume] rect')).toBeNull()
  expect(calls).toContain('stroke')
  expect(calls).toContain('fillRect')
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 0 })
  expect(screen.getByRole('tooltip').textContent).toContain('Close:')
})

test('no canvas below the threshold', () => {
  const { container } = render(<PriceChart label="P" bars={bars(50)} defaultRange="Max" />)
  expect(container.querySelector('canvas')).toBeNull()
})

test('no Bars renders the standard empty state', () => {
  const { container } = render(<PriceChart label="P" bars={[]} />)
  expect(screen.getByRole('status').textContent).toContain('No data')
  expect(container.querySelector('svg')).toBeNull()
})
