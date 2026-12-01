import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { TimeSeriesChart } from '@/kit/charts'
import { setCanvasThresholdForTests } from './canvasThreshold'
import { installTheme, setThemeChoice, themes } from '@/kit/theme'

type Call = { fn: string; strokeStyle: unknown; fillStyle: unknown }
let calls: Call[]

beforeEach(() => {
  calls = []
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  installTheme()
  setThemeChoice('light')
  // A recording stand-in for the 2D context: jsdom has no canvas.
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : () => calls.push({ fn: k, strokeStyle: t.strokeStyle, fillStyle: t.fillStyle })),
    set: (t, k: string, v) => ((t[k] = v), true),
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
})
afterEach(() => {
  vi.restoreAllMocks()
  setCanvasThresholdForTests(null)
})

const DAY = 86_400_000
const dense = (n: number, id = 'd') => ({
  id,
  label: 'Dense',
  tone: 'gain' as const,
  points: Array.from({ length: n }, (_, i) => ({ time: i * DAY, value: 10 + (i % 7) })),
})
const light = themes.find((t) => t.id === 'light')!
const dark = themes.find((t) => t.id === 'dark')!

test('past the kit threshold in total visible points, the series are drawn on canvas', () => {
  const { container } = render(<TimeSeriesChart label="T" unit="count" series={[dense(1500, 'a'), dense(1500, 'b')]} />)
  expect(container.querySelector('path[data-mark="line"]')).toBeNull()
  expect(container.querySelectorAll('canvas')).toHaveLength(1)
  expect(calls.some((c) => c.fn === 'stroke')).toBe(true)
})

test('hiding a series drops the total back under the threshold and returns to SVG', () => {
  const { container } = render(<TimeSeriesChart label="T" unit="count" series={[dense(1500, 'a'), dense(1500, 'b')]} />)
  fireEvent.click(screen.getAllByRole('button', { name: 'Dense' })[1])
  expect(container.querySelector('canvas')).toBeNull()
  expect(container.querySelector('[data-series="a"] path[data-mark="line"]')).not.toBeNull()
})

test('no canvas is added when every series is below the threshold', () => {
  const { container } = render(<TimeSeriesChart label="T" unit="count" series={[dense(50)]} />)
  expect(container.querySelector('canvas')).toBeNull()
})

test('canvas marks use theme values and redraw when the theme switches', () => {
  setCanvasThresholdForTests(100)
  render(<TimeSeriesChart label="T" unit="count" series={[dense(3000)]} />)
  const strokes = () => calls.filter((c) => c.fn === 'stroke').map((c) => c.strokeStyle)
  expect(strokes().at(-1)).toBe(light.tone.gain)
  act(() => setThemeChoice('dark'))
  expect(strokes().at(-1)).toBe(dark.tone.gain)
})

test('tooltip and crosshair behave the same with canvas marks', () => {
  setCanvasThresholdForTests(100)
  const { container } = render(<TimeSeriesChart label="T" unit="money" series={[dense(3000)]} />)
  fireEvent.mouseMove(container.firstElementChild!, { clientX: 0 })
  expect(screen.getByRole('tooltip').textContent).toContain('Dense: $10.00')
  expect(container.querySelectorAll('[data-crosshair] circle')).toHaveLength(1)
})
