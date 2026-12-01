import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (r) => r.fulfill({ json: {} }))
  await page.goto('/gallery')
})

const table = (page: Page) => page.getByRole('table', { name: 'Sample large table' })
const scroller = (page: Page) => page.getByRole('group', { name: 'Sample large table' })

test('large table renders only the visible rows, even after scrolling', async ({ page }) => {
  const t = table(page)
  await expect(t.getByRole('row').nth(1)).toBeVisible()
  expect(await t.getByRole('row').count()).toBeLessThan(120)
  await scroller(page).evaluate((el) => (el.scrollTop = 1e7))
  await expect(t.getByText('Holding 5000')).toBeVisible()
  expect(await t.getByRole('row').count()).toBeLessThan(120)
})

test('sorting, sticky header and pinned column work while virtualized', async ({ page }) => {
  const t = table(page)
  await t.getByRole('button', { name: 'Count' }).click()
  await t.getByRole('button', { name: 'Count' }).click()
  await scroller(page).evaluate((el) => {
    el.scrollTop = 3000
    el.scrollLeft = 40
  })
  const area = (await scroller(page).boundingBox())!
  const header = (await t.getByRole('columnheader', { name: /Count/ }).boundingBox())!
  expect(Math.abs(header.y - area.y)).toBeLessThan(2)
  const pinned = (await t.getByRole('columnheader', { name: 'Text' }).boundingBox())!
  expect(Math.abs(pinned.x - area.x)).toBeLessThan(2)
  await scroller(page).evaluate((el) => (el.scrollTop = 0))
  await expect(t.getByRole('row').nth(1).getByRole('cell').nth(4)).toHaveText('84,983')
})
