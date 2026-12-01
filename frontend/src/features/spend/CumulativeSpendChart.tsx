import { TimeSeriesChart } from '@/kit/charts'
import { formatDate } from '@/kit/formatters'

export type SeriesPoint = { timestamp: string; dollars: string }

export type FeatureMarker = { issue: number; title: string; completed_at: string }

/** Step-after chart of cumulative Spend, with a vertical marker where each Feature was completed. */
export default function CumulativeSpendChart({ points, markers = [] }: { points: SeriesPoint[]; markers?: FeatureMarker[] }) {
  return (
    <TimeSeriesChart
      label="Cumulative Spend over time"
      unit="money"
      series={[
        {
          id: 'cumulative-spend',
          label: 'Cumulative Spend',
          tone: 'accent',
          curve: 'step',
          points: points.map((p) => ({ time: Date.parse(p.timestamp), value: Number(p.dollars) })),
        },
      ]}
      markers={markers.map((m) => ({
        id: String(m.issue),
        time: Date.parse(m.completed_at),
        label: `#${m.issue} ${m.title} completed ${formatDate(m.completed_at)}`,
      }))}
    />
  )
}
