import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from '@/app/App'
import { AppProviders } from '@/kit/testing'

afterEach(() => vi.unstubAllGlobals())

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const detail = {
  security_id: 7, ticker: 'META', name: 'Meta Platforms', type: 'common_stock', issuer: null, active: true, provisional: false, ticker_history: [], delisting: null,
}
const bar = (date: string, close: number) => ({ date, open: close, high: close, low: close, close, volume: 1000, vwap: close })

function stub(bars: ReturnType<typeof bar>[], barsStatus = 200) {
  const fetchMock = vi.fn((url: string) => {
    if (url.startsWith('/api/market/securities/7/daily-bars'))
      return Promise.resolve(barsStatus === 200 ? json({ bars, gaps: [] }) : { ok: false, status: barsStatus, json: async () => ({}) })
    if (url.endsWith('/corporate-actions')) return Promise.resolve(json([]))
    if (url.startsWith('/api/market/securities/')) return Promise.resolve(json(detail))
    if (url.startsWith('/api/spend/surfaces/'))
      return Promise.resolve(json({ github_available: true, surface: 'security', feature: { issue: 116, title: 'Security page', state: 'open', dollars: '3.5' } }))
    return Promise.resolve(json({ dollars: '1', unpriced_messages: 0 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const renderPage = () =>
  render(
    <AppProviders initialEntries={['/securities/7']}>
      <App />
    </AppProviders>,
  )
const requested = (fetchMock: ReturnType<typeof stub>) => fetchMock.mock.calls.map(([u]) => u).filter((u) => u.includes('daily-bars'))

test('the price chart opens on Split-adjusted and each Price Basis is fetched once', async () => {
  const fetchMock = stub([bar('2026-01-02', 10), bar('2026-01-05', 11)])
  renderPage()
  const split = await screen.findByRole('radio', { name: 'Split-adjusted' })
  expect((split as HTMLInputElement).checked).toBe(true)
  expect(await screen.findByRole('img', { name: /price history/i })).toBeTruthy()
  expect(requested(fetchMock)).toEqual(['/api/market/securities/7/daily-bars?basis=split'])

  fireEvent.click(screen.getByRole('radio', { name: 'Total return' }))
  await waitFor(() => expect(requested(fetchMock)).toContain('/api/market/securities/7/daily-bars?basis=total_return'))
  fireEvent.click(screen.getByRole('radio', { name: 'Unadjusted' }))
  await waitFor(() => expect(requested(fetchMock)).toContain('/api/market/securities/7/daily-bars?basis=unadjusted'))

  fireEvent.click(screen.getByRole('radio', { name: 'Split-adjusted' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Total return' }))
  expect(requested(fetchMock)).toHaveLength(3)
})

test('a Security with no Daily Bars says so', async () => {
  stub([])
  renderPage()
  expect(await screen.findByText('No Daily Bars yet')).toBeTruthy()
})

test('the chart has its own error state without blanking the page', async () => {
  stub([], 500)
  renderPage()
  expect(await screen.findByText(/price history unavailable/i)).toBeTruthy()
  expect(screen.getByRole('heading', { name: /META/ })).toBeTruthy()
})
