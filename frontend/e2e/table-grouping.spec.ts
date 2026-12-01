import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (r) => r.fulfill({ json: {} }))
  await page.goto('/gallery')
})

test('group rows collapse and expand with subtotals', async ({ page }) => {
  const t = page.getByRole('table', { name: 'Sample grouped table' })
  const tech = t.getByRole('button', { name: /Technology/ })
  await expect(tech).toHaveAttribute('aria-expanded', 'true')
  const before = await t.getByRole('row').count()
  await tech.click()
  expect(await t.getByRole('row').count()).toBe(before - 3)
  await expect(tech).toHaveAttribute('aria-expanded', 'false')
  await tech.click()
  expect(await t.getByRole('row').count()).toBe(before)
})

test('factor pivot has one column per month', async ({ page }) => {
  const t = page.getByRole('table', { name: 'Sample factor pivot' })
  await expect(t.getByRole('columnheader')).toHaveText(['Factor', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'])
})
