import { expect, test } from '@playwright/test'

test('clicking a gallery legend entry hides the series and rescales the axis', async ({ page }) => {
  await page.route('**/api/**', (r) => r.fulfill({ json: {} }))
  await page.goto('/gallery')

  const chart = page.getByRole('img', { name: 'Sample categorical lines' })
  const legend = page.getByRole('group', { name: 'Sample categorical lines legend' })
  const axisText = () => chart.locator('text').allTextContents()

  await expect(legend.getByRole('button')).toHaveCount(4)
  await expect(page.locator('[data-series="d"]')).toHaveCount(1)
  const before = await axisText()

  // Gamma peaks lowest, so leaving only it must pull the value axis in.
  for (const name of ['Alpha', 'Beta', 'Delta']) await legend.getByRole('button', { name }).click()
  await expect(legend.getByRole('button', { name: 'Gamma' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-series="a"]')).toHaveCount(0)
  await expect.poll(axisText).not.toEqual(before)

  await legend.getByRole('button', { name: 'Alpha' }).click()
  await expect(page.locator('[data-series="a"]')).toHaveCount(1)
})
