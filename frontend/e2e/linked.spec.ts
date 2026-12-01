import { expect, test, type Locator, type Page } from '@playwright/test'

const range = async (chart: Locator) => ({
  from: Number(await chart.getAttribute('data-range-from')),
  to: Number(await chart.getAttribute('data-range-to')),
})

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (r) =>
    r.fulfill({ json: { github_available: true, feature: { issue: 88, dollars: '1' }, dollars: '1', unpriced_messages: 0, status: 'ok' } }),
  )
  await page.goto('/gallery')
})

async function setup(page: Page) {
  const a = page.getByRole('img', { name: 'Linked chart A' })
  const b = page.getByRole('img', { name: 'Linked chart B' })
  const alone = page.getByRole('img', { name: 'Unlinked chart' })
  await a.scrollIntoViewIfNeeded()
  const box = (await a.boundingBox())!
  const at = (fx: number) => ({ x: box.x + 64 + fx * (box.width - 80), y: box.y + 100 })
  return {
    a,
    b,
    alone,
    chartA: a.locator('xpath=..'),
    chartB: b.locator('xpath=..'),
    chartAlone: alone.locator('xpath=..'),
    at,
  }
}

test('hovering a linked chart moves the crosshair in the others, not in unlinked charts', async ({ page }) => {
  const { a, b, alone, at } = await setup(page)
  const p = at(0.5)
  await page.mouse.move(p.x, p.y)
  await expect(a.locator('[data-crosshair]')).toHaveCount(1)
  await expect(b.locator('[data-crosshair]')).toHaveCount(1)
  await expect(alone.locator('[data-crosshair]')).toHaveCount(0)
})

test('zooming one linked chart zooms the others; double-click resets all', async ({ page }) => {
  const { chartA, chartB, chartAlone, at } = await setup(page)
  const full = await range(chartA)
  const p = at(0.5)
  await page.mouse.move(p.x, p.y)
  await page.mouse.wheel(0, -300)
  await expect.poll(async () => (await range(chartB)).to - (await range(chartB)).from).toBeLessThan(full.to - full.from)
  expect(await range(chartB)).toEqual(await range(chartA))
  expect(await range(chartAlone)).toEqual(full)
  await page.mouse.dblclick(p.x, p.y)
  await expect.poll(() => range(chartB)).toEqual(full)
})
