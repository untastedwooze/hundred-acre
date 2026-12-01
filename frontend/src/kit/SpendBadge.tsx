import { Link } from 'react-router-dom'
import { ApiError } from './api/client'
import { useSurfaceSpend } from './api/surface'
import { formatDollars } from './format'

/**
 * "Built for $X" badge for a UI Surface. `surface` is the name declared by a `ui-surface: <name>` line
 * in the Feature's issue body. Links to the Feature's breakdown. Must be rendered inside a Router and a
 * QueryClientProvider.
 */
export default function SpendBadge({ surface }: { surface: string }) {
  const { data, error, isPending } = useSurfaceSpend(surface)

  if (isPending) return null
  if (error instanceof ApiError && error.status === 404) return <small>Unknown UI Surface: {surface}</small>
  if (error || !data?.github_available || !data.feature) return <small>Spend unavailable</small>
  return (
    <small>
      <Link to={`/spend/features/${data.feature.issue}`}>Built for {formatDollars(data.feature.dollars)}</Link>
    </small>
  )
}
