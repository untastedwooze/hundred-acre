import { expect, test } from '@playwright/test'
import { CHOICE_KEY } from '../src/kit/theme/choice.ts'
import { themes } from '../src/kit/theme/registry.ts'

const widths = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
]

// One snapshot per registered theme and width: adding a theme to the registry adds its baselines to the run.
for (const theme of themes) {
  for (const w of widths) {
    test(`gallery ${theme.id} ${w.name}`, async ({ page }) => {
      await page.setViewportSize({ width: w.width, height: w.height })
      await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [CHOICE_KEY, theme.id])
      // Fixed API responses keep the header and SpendBadge deterministic.
      await page.route('**/api/spend/surfaces/**', (r) =>
        r.fulfill({ json: { github_available: true, feature: { issue: 88, dollars: '12.5' } } }),
      )
      await page.route('**/api/spend/total', (r) => r.fulfill({ json: { dollars: '123.45', unpriced_messages: 0 } }))
      await page.route('**/api/health', (r) => r.fulfill({ json: { status: 'ok' } }))

      await page.goto('/gallery')
      await expect(page.getByRole('link', { name: /Built for \$12\.50/ })).toBeVisible()
      await expect(page.getByRole('img', { name: /Sample/ })).toHaveCount(3)
      await expect(page).toHaveScreenshot(`${theme.id}-${w.name}.png`, { fullPage: true })
    })
  }
}
