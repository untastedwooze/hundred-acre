import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'

/** One shape for every page's loading and error states: renders `children(data)` once the query succeeds. */
export default function QueryStatus<T>({
  query,
  loading,
  unavailable,
  children,
}: {
  query: UseQueryResult<T>
  loading: string
  unavailable: ReactNode
  children: (data: T) => ReactNode
}) {
  if (query.isPending) return <p role="status">{loading}</p>
  if (query.isError) return <p role="status">{unavailable}</p>
  return <>{children(query.data)}</>
}
