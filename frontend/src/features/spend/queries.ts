import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiPost } from '@/kit/api/client'

/** The Feature list is shared by the table, chart markers and the re-attribute options: one cached request. */
export const useFeatures = () => useQuery({ queryKey: ['spend', 'features'], queryFn: () => apiGet('/api/spend/features') })

export const useFeatureDetail = (issue: number) =>
  useQuery({
    queryKey: ['spend', 'features', issue],
    queryFn: () => apiGet('/api/spend/features/{issue}', { path: { issue } }),
  })

export const useSpendSeries = () => useQuery({ queryKey: ['spend', 'series'], queryFn: () => apiGet('/api/spend/series') })

export const useSpendTotal = () => useQuery({ queryKey: ['spend', 'total'], queryFn: () => apiGet('/api/spend/total') })

export const useSessions = (needsReview: boolean) =>
  useQuery({
    queryKey: ['spend', 'sessions', { needsReview }],
    queryFn: () => apiGet('/api/spend/sessions', { query: { needs_review: needsReview } }),
  })

/** Re-attribute a Session (`null` target = Overhead), then refresh everything Spend derived from it. */
export function useReattribute() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ sessionId, targetIssue }: { sessionId: string; targetIssue: number | null }) =>
      apiPost('/api/spend/sessions/{session_id}/attribution', {
        path: { session_id: sessionId },
        body: { target_issue: targetIssue },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['spend'] }),
  })
}
