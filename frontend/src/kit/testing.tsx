import { QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { createQueryClient } from './api/queryClient'

/** Test wrapper: a Router plus a fresh query client (no retries, so failures show immediately).
 *  Use as `render(ui, { wrapper: AppProviders })` or as an element with `initialEntries`. */
export function AppProviders({ children, initialEntries = ['/'] }: { children: ReactNode; initialEntries?: string[] }) {
  const [client] = useState(() => createQueryClient({ retry: false }))
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}
