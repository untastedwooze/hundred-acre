import { expect, test, type Page } from '@playwright/test'

async function openGallery(page: Page) {
  await page.route('**/api/spend/surfaces/**', (r) =>
    r.fulfill({ json: { github_available: true, feature: { issue: 88, dollars: '12.5' } } }),
  )
  await page.route('**/api/spend/total', (r) => r.fulfill({ json: { dollars: '123.45', unpriced_messages: 0 } }))
  await page.route('**/api/health', (r) => r.fulfill({ json: { status: 'ok' } }))
  await page.goto('/gallery')
}

test('arrow keys move the focused point and update the tooltip', async ({ page }) => {
  await openGallery(page)
  const chart = page.getByRole('img', { name: 'Sample categorical lines' })
  await chart.focus()
  await page.keyboard.press('ArrowRight')
  const tip = page.getByRole('tooltip')
  await expect(tip).toBeVisible()
  const first = await tip.textContent()
  await page.keyboard.press('ArrowRight')
  expect(await tip.textContent()).not.toBe(first)
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
})

test('diverging chart: arrow keys show the focused bar value, and it exports CSV', async ({ page }) => {
  await openGallery(page)
  const chart = page.getByRole('img', { name: 'Sample diverging exposures' })
  await chart.focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('tooltip')).toContainText('Mkt-RF')
  await expect(page.getByRole('tooltip')).toContainText('+1.12')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('tooltip')).toContainText('SMB')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('group', { name: 'Export Sample diverging exposures' }).getByRole('button', { name: 'CSV' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('sample-diverging-exposures.csv')
})

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('tapping drives the crosshair and tooltip', async ({ page }) => {
    await openGallery(page)
    const chart = page.getByRole('img', { name: 'Sample categorical lines' })
    await chart.scrollIntoViewIfNeeded()
    // The chart first renders at a fallback width and is resized to its container; tap only once it has settled.
    await expect.poll(async () => (await chart.boundingBox())!.width).toBeLessThanOrEqual(390)
    const box = (await chart.boundingBox())!
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page.getByRole('tooltip')).toBeVisible()
  })
})
