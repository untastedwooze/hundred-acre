import FeatureTable from './FeatureTable'
import SessionAttributions from './SessionAttributions'
import CoverageNote from './CoverageNote'
import CumulativeSpendChart, { type FeatureMarker } from './CumulativeSpendChart'
import { useFeatures, useSpendSeries } from './queries'
import { formatDollars, formatLocal } from '@/kit/format'
import QueryStatus from '@/kit/QueryStatus'
import SpendBadge from '@/kit/SpendBadge'

function CumulativeSection() {
  const series = useSpendSeries()
  // Completion markers are optional: if Feature data (GitHub) is unavailable the chart simply has none.
  const features = useFeatures()
  const markers = (features.data?.features ?? []).filter((f): f is typeof f & FeatureMarker => f.completed_at !== null)

  return (
    <QueryStatus query={series} loading="Loading…" unavailable="Spend unavailable">
      {({ points, unpriced_messages }) => {
        const first = points[0]
        const last = points[points.length - 1]
        return (
        <section aria-labelledby="cumulative-heading">
          <h2 id="cumulative-heading">Cumulative Spend</h2>
          {unpriced_messages > 0 && <p role="alert">{unpriced_messages} unpriced messages are not included in this series.</p>}
          {points.length === 0 ? (
            <p>No Spend recorded yet.</p>
          ) : (
            <>
              <p>
                <strong>{formatDollars(last.dollars)}</strong>
              </p>
              <CumulativeSpendChart points={points} markers={markers} />
              <p>
                <time dateTime={first.timestamp}>{formatLocal(first.timestamp)}</time> to{' '}
                <time dateTime={last.timestamp}>{formatLocal(last.timestamp)}</time>
              </p>
            </>
          )}
        </section>
        )
      }}
    </QueryStatus>
  )
}

/**
 * The Spend page. Each section is self-contained and reads its own queries, so later Features
 * (Feature table, drill-down, needs-review) add a section here without touching the others.
 */
export default function SpendPage() {
  return (
    <>
      <h1>Spend</h1>
      <SpendBadge surface="spend" />
      <CumulativeSection />
      <h2>Features</h2>
      <FeatureTable />
      <SessionAttributions />
      <CoverageNote />
    </>
  )
}
