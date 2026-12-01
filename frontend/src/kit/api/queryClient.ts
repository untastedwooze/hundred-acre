import { QueryClient } from '@tanstack/react-query'

/** One client for the app: identical requests are cached and deduplicated for a short while. */
export function createQueryClient(defaults: { retry?: number | boolean } = {}) {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false, ...defaults } },
  })
}
