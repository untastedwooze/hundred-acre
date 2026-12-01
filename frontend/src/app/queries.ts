import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/kit/api/client'

export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: () => apiGet('/api/health') })
