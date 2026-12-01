import { expect, test, type Locator, type Page } from '@playwright/test'

// Gestures run against the first (uncontrolled) chart in the gallery. The chart publishes its visible range as data attributes.
const range = async (chart: Locator) => ({
  from: Number(await chart.getAttribute('data-range-from')),
  to: Number(await chart.getAttribute('data-range-to')),
})
const spanOf = (r: { from: number; to: number }) => r.to - r.from

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (r) =>
    r.fulfill({ json: { github_available: true, feature: { issue: 88, dollars: '1' }, dollars: '1', unpriced_messages: 0, status: 'ok' } }),
  )
  await page.goto('/gallery')
})

async function setup(page: Page) {
  const svg = page.getByRole('img', { name: 'Sample categorical lines' })
  const chart = svg.locator('xpath=..')
  await svg.scrollIntoViewIfNeeded()
  const box = (await svg.boundingBox())!
  // The plot spans x 64..width-16 and y 16..212 inside the chart.
  const at = (fx: number, fy = 0.5) => ({ x: box.x + 64 + fx * (box.width - 80), y: box.y + 16 + fy * 196 })
  return { chart, at, full: await range(chart) }
}

test('dragging selects a range to zoom to', async ({ page }) => {
  const { chart, at, full } = await setup(page)
  const a = at(0.25)
  const b = at(0.5)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 5 })
  await page.mouse.up()
  const r = await range(chart)
  const day = 86_400_000
  expect(Math.abs(r.from - (full.from + 0.25 * spanOf(full)))).toBeLessThan(day)
  expect(Math.abs(r.to - (full.from + 0.5 * spanOf(full)))).toBeLessThan(day)
})

test('wheel zooms around the pointer and shift+wheel pans', async ({ page }) => {
  const { chart, at, full } = await setup(page)
  const p = at(0.5)
  await page.mouse.move(p.x, p.y)
  await page.mouse.wheel(0, -200)
  await expect.poll(async () => spanOf(await range(chart))).toBeLessThan(spanOf(full))
  const zoomed = await range(chart)
  expect(zoomed.from).toBeGreaterThan(full.from)
  expect(zoomed.to).toBeLessThan(full.to)

  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, 100)
  await page.keyboard.up('Shift')
  await expect.poll(async () => (await range(chart)).from).toBeGreaterThan(zoomed.from)
  expect(spanOf(await range(chart))).toBeCloseTo(spanOf(zoomed), -3)
})

test('double-click resets the zoom', async ({ page }) => {
  const { chart, at, full } = await setup(page)
  const p = at(0.5)
  await page.mouse.move(p.x, p.y)
  await page.mouse.wheel(0, -300)
  await expect.poll(async () => spanOf(await range(chart))).toBeLessThan(spanOf(full))
  await page.mouse.dblclick(p.x, p.y)
  await expect.poll(() => range(chart)).toEqual(full)
})

test('zooming out never leaves the data', async ({ page }) => {
  const { chart, at, full } = await setup(page)
  const p = at(0.5)
  await page.mouse.move(p.x, p.y)
  await page.mouse.wheel(0, 2000)
  expect(await range(chart)).toEqual(full)
})

test('zoomed in, lines and areas run to both plot edges and are clipped there', async ({ page }) => {
  const svg = page.getByRole('img', { name: 'Sample tones with markers' })
  await svg.scrollIntoViewIfNeeded()
  const box = (await svg.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 100)
  await page.mouse.wheel(0, -400)
  await expect.poll(async () => Number(await svg.locator('xpath=..').getAttribute('data-range-from'))).toBeGreaterThan(0)
  const r = await svg.evaluate((el) => {
    // SVG user coordinates: the clip rect's attributes against each mark's unclipped geometry.
    const rect = el.querySelector('clipPath rect')!
    const left = Number(rect.getAttribute('x'))
    const group = el.querySelector('[data-plot-clip]')!
    const marks = [...group.querySelectorAll('[data-mark]')].map((m) => (m as unknown as { getBBox(): { x: number; width: number } }).getBBox())
    return {
      clip: { left, right: left + Number(rect.getAttribute('width')) },
      clipped: group.getAttribute('clip-path') === `url(#${rect.parentElement!.id})`,
      marks: marks.map((b) => ({ left: b.x, right: b.x + b.width })),
    }
  })
  expect(r.clipped).toBe(true)
  expect(r.marks.length).toBeGreaterThan(0)
  for (const m of r.marks) {
    expect(m.left).toBeLessThanOrEqual(r.clip.left)
    expect(m.right).toBeGreaterThanOrEqual(r.clip.right)
  }
})
