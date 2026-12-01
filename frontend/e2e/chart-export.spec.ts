import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { CHOICE_KEY } from '../src/kit/theme/choice.ts'
import { themes } from '../src/kit/theme/registry.ts'

async function openGallery(page: import('@playwright/test').Page, themeId: string) {
  await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [CHOICE_KEY, themeId])
  await page.route('**/api/spend/surfaces/**', (r) => r.fulfill({ json: { github_available: true, feature: { issue: 88, dollars: '12.5' } } }))
  await page.route('**/api/spend/total', (r) => r.fulfill({ json: { dollars: '123.45', unpriced_messages: 0 } }))
  await page.route('**/api/health', (r) => r.fulfill({ json: { status: 'ok' } }))
  await page.goto('/gallery')
}

test('CSV button downloads the chart data', async ({ page }) => {
  await openGallery(page, themes[0].id)
  const group = page.getByRole('group', { name: /^Export Sample/ }).first()
  const [download] = await Promise.all([page.waitForEvent('download'), group.getByRole('button', { name: 'CSV' }).click()])
  expect(download.suggestedFilename()).toMatch(/\.csv$/)
  const text = await readFile((await download.path())!, 'utf8')
  expect(text.split('\r\n')[0]).toMatch(/^Time,/)
})

// The PNG's top-left pixel is the theme background, so each registered theme must produce its own.
for (const theme of themes) {
  test(`PNG button downloads an image in the ${theme.id} theme`, async ({ page }) => {
    await openGallery(page, theme.id)
    const group = page.getByRole('group', { name: /^Export Sample/ }).first()
    const [download] = await Promise.all([page.waitForEvent('download'), group.getByRole('button', { name: 'PNG' }).click()])
    expect(download.suggestedFilename()).toMatch(/\.png$/)
    const bytes = (await readFile((await download.path())!)).toString('base64')
    // A string expression: the e2e tsconfig has no DOM types.
    const pixel = await page.evaluate(`(async () => {
      const img = new Image()
      img.src = 'data:image/png;base64,${bytes}'
      await img.decode()
      const c = document.createElement('canvas')
      c.width = c.height = 1
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      return '#' + [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((n) => n.toString(16).padStart(2, '0')).join('')
    })()`)
    expect(pixel).toBe(theme.surface.bg.toLowerCase())
  })
}

test('PNG export includes marks drawn on canvas', async ({ page }) => {
  await openGallery(page, themes[0].id)
  const group = page.getByRole('group', { name: 'Export Sample dense canvas' })
  const [download] = await Promise.all([page.waitForEvent('download'), group.getByRole('button', { name: 'PNG' }).click()])
  const bytes = (await readFile((await download.path())!)).toString('base64')
  // Count non-background pixels inside the plot: without the canvas layer only thin gridlines remain.
  const result = await page.evaluate<{ n: number }>(`(async () => {
    const img = new Image()
    img.src = 'data:image/png;base64,${bytes}'
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width; c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    const bg = [d[0], d[1], d[2]]
    let n = 0
    for (let i = 0; i < d.length; i += 4) {
      const x = (i / 4) % c.width, y = Math.floor(i / 4 / c.width)
      // Plot interior only (clear of the axes and legend), at 2x.
      if (x < 140 || x > c.width - 40 || y < 40 || y > 440) continue
      if (Math.abs(d[i] - bg[0]) + Math.abs(d[i+1] - bg[1]) + Math.abs(d[i+2] - bg[2]) > 60) n++
    }
    return { n, w: c.width, h: c.height }
  })()`)
  expect(result.n).toBeGreaterThan(20000)
})
