import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { failure, renderAt, stubApi } from './testing'
import App from "@/app/App";

afterEach(() => vi.unstubAllGlobals())

const bar = (date: string, close: number) => ({ date, open: close, high: close, low: close, close, volume: 1000, vwap: close })

const requested = (fetchMock: ReturnType<typeof stubApi>) => fetchMock.mock.calls.map(([u]) => u).filter((u) => u.includes('daily-bars'))

test('the price chart opens on Split-adjusted and each Price Basis is fetched once', async () => {
  const fetchMock = stubApi({ bars: { bars: [bar('2026-01-02', 10), bar('2026-01-05', 11)], gaps: [] } })
  renderAt(<App />, '/securities/7')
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
  stubApi()
  renderAt(<App />, '/securities/7')
  expect(await screen.findByText('No Daily Bars yet')).toBeTruthy()
})

test('the chart has its own error state without blanking the page', async () => {
  stubApi({ bars: failure(500) })
  renderAt(<App />, '/securities/7')
  expect(await screen.findByText(/price history unavailable/i)).toBeTruthy()
  expect(screen.getByRole('heading', { name: /META/ })).toBeTruthy()
})
