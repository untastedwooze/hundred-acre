import '../charts.css'

/** The kit's standard empty state for a chart given nothing to draw. */
export function ChartEmpty({ label }: { label: string }) {
  return (
    <div role="status" className="kit-chart-empty" aria-label={label}>
      No data
    </div>
  )
}
