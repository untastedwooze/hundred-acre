import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/kit/api/client'

export type Model = 'ff6' | 'ff3' | 'capm'

/** Rolling Factor Exposures of one Security; idle until a Ticker has been chosen. */
export const useFactorExposures = (ticker: string | null, model: Model) =>
  useQuery({
    queryKey: ['factors', 'exposures', ticker, model],
    queryFn: () => apiGet('/api/market/factors/exposures', { query: { ticker: ticker as string, model } }),
    enabled: ticker !== null,
  })
