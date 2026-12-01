import { useQuery } from '@tanstack/react-query'
import { apiGet } from './client'

/** Spend of the Feature that declares a UI Surface. Lives in kit because SpendBadge (kit) needs it
 *  and kit may not import a feature. */
export function useSurfaceSpend(surface: string) {
  return useQuery({
    queryKey: ['spend', 'surface', surface],
    queryFn: () => apiGet('/api/spend/surfaces/{name}', { path: { name: surface } }),
  })
}
