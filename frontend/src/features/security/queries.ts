import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/kit/api/client'

/** Who one Security is (current Ticker, name, type, Issuer, status). A 404 means no such Security. */
export const useSecurity = (securityId: number) =>
  useQuery({
    queryKey: ['security', securityId],
    queryFn: () => apiGet('/api/market/securities/{security_id}', { path: { security_id: securityId } }),
    retry: false,
  })
