import { render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from '@/app/App'
import { AppProviders } from '@/kit/testing'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const body = url.includes('/api/spend/surfaces/')
        ? { github_available: true, feature: { issue: 88, dollars: '12.5' } }
        : { dollars: '0', unpriced_messages: 0 }
      return Promise.resolve({ ok: true, json: async () => body })
    }),
  )
}

test('the shell links to the gallery', async () => {
  stubApi()
  render(<AppProviders><App /></AppProviders>)
  expect((await screen.findByRole('link', { name: 'Gallery' })).getAttribute('href')).toBe('/gallery')
})

test('/gallery shows TimeSeriesChart samples and the gallery SpendBadge', async () => {
  stubApi()
  // jsdom has no canvas; the dense sample only needs a context to exist.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  render(<AppProviders initialEntries={['/gallery']}><App /></AppProviders>)
  // The dense sample holds tens of thousands of points, slow to prepare in jsdom under load.
  expect(await screen.findByRole('heading', { name: 'Gallery' }, { timeout: 8000 })).toBeTruthy()
  expect((await screen.findAllByRole('img', { name: /sample/i })).length).toBeGreaterThan(1)
  expect(screen.getByRole('heading', { name: 'TimeSeriesChart' })).toBeTruthy()
  expect(await screen.findByRole('link', { name: /Built for \$12\.50/ })).toBeTruthy()
})

test('/gallery shows a sample table with every unit type', async () => {
  stubApi()
  render(<AppProviders initialEntries={['/gallery']}><App /></AppProviders>)
  const table = await screen.findByRole('table', { name: /sample table/i })
  for (const unit of ['text', 'money', 'percent', 'bps', 'count', 'date', 'ticker']) {
    expect(within(table).getByRole('columnheader', { name: new RegExp(`^${unit}`, 'i') })).toBeTruthy()
  }
  expect(screen.getByRole('heading', { name: 'Table' })).toBeTruthy()
})
