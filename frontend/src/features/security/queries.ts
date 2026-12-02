import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/kit/api/client'

/** Who one Security is (current Ticker, name, type, Issuer, status). A 404 means no such Security. */
export const useSecurity = (securityId: number) =>
  useQuery({
    queryKey: ['security', securityId],
    queryFn: () => apiGet('/api/market/securities/{security_id}', { path: { security_id: securityId } }),
    retry: false,
  })

export type PriceBasis = "split" | "total_return" | "unadjusted"

/** A Security's full Daily Bar history on one Price Basis. Each basis is fetched once and kept. */
export const useDailyBars = (securityId: number, basis: PriceBasis) =>
  useQuery({
    queryKey: ["security", securityId, "daily-bars", basis],
    queryFn: () =>
      apiGet("/api/market/securities/{security_id}/daily-bars", { path: { security_id: securityId }, query: { basis } }),
    staleTime: Infinity,
    retry: false,
  })

/** A Security's current Corporate Actions, newest first. */
export const useCorporateActions = (securityId: number) =>
  useQuery({
    queryKey: ['security', securityId, 'corporate-actions'],
    queryFn: () => apiGet('/api/market/securities/{security_id}/corporate-actions', { path: { security_id: securityId } }),
    enabled: Number.isInteger(securityId),
  })
