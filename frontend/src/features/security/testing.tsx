import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import type { components } from '@/kit/api/schema'
import { AppProviders } from '@/kit/testing'

/** Shared test helpers for everything that renders `<App>` with the Security page's market API stubbed. */

export type SecurityDetail = components['schemas']['SecurityDetail']
export type DelistingDetail = components['schemas']['DelistingDetail']

export const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })

/** Make a stubbed endpoint answer with this HTTP status instead of a body. */
export class Failure {
  status: number
  constructor(status: number) {
    this.status = status
  }
}
export const failure = (status: number) => new Failure(status)

export const securityDetail: SecurityDetail = {
  security_id: 7, ticker: 'META', name: 'Meta Platforms', type: 'common_stock', issuer: null,
  active: true, provisional: false, ticker_history: [], delisting: null,
}

export const cashDelisting: DelistingDetail = {
  day: '2026-11-03', outcome: 'cash', cash_per_share: 94.5, target_security_id: null, target_ticker: null, ratio: null, assumed: false,
}

type Reply<T> = T | Failure
export interface ApiStubs {
  /** Search results for the query text. */
  search?: (q: string) => unknown[]
  detail?: Reply<SecurityDetail>
  bars?: Reply<{ bars: unknown[]; gaps: string[] }>
  actions?: Reply<unknown[]>
}

const answer = (reply: unknown) =>
  Promise.resolve(reply instanceof Failure ? { ok: false, status: reply.status, json: async () => ({}) } : json(reply))

/** Stub `fetch` for the market API the Security page and Header search use. Returns the mock to inspect calls. */
export function stubApi({ search = () => [], detail = securityDetail, bars = { bars: [], gaps: [] }, actions = [] }: ApiStubs = {}) {
  const fetchMock = vi.fn((url: string) => {
    if (url.startsWith('/api/market/securities?'))
      return answer(search(new URL(url, 'http://x').searchParams.get('q') ?? ''))
    if (url.includes('/daily-bars')) return answer(bars)
    if (url.endsWith('/corporate-actions')) return answer(actions)
    if (url.startsWith('/api/market/securities/')) return answer(detail)
    if (url.startsWith('/api/spend/surfaces/'))
      return answer({ github_available: true, surface: 'security', feature: { issue: 116, title: 'Security page', state: 'open', dollars: '3.5' } })
    return answer({ dollars: '1', unpriced_messages: 0 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Render the app (passed in: a helper may not import the shell) at a route. */
export const renderAt = (app: ReactElement, path: string) => render(<AppProviders initialEntries={[path]}>{app}</AppProviders>)
