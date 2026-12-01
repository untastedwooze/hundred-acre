import { DivergingChart, TimeSeriesChart } from '@/kit/charts'
import type { NumericUnit } from '@/kit/formatters'

export type RollingPoint = { date: string; value: number }

function Rolling({
  label,
  caption = label,
  unit,
  points,
}: {
  label: string
  caption?: string
  unit: NumericUnit
  points: RollingPoint[]
}) {
  return (
    <figure className="kit-figure">
      <TimeSeriesChart
        label={`${label} over time`}
        unit={unit}
        linked
        series={[
          {
            id: label,
            label,
            tone: 'accent',
            points: points.map((p) => ({
              time: Date.parse(p.date),
              value: p.value,
            })),
          },
        ]}
      />
      <figcaption>{caption}</figcaption>
    </figure>
  )
}

/** One Factor's rolling coefficient (exposure) over time. */
export const FactorExposureChart = ({
  factor,
  points,
}: {
  factor: string
  points: RollingPoint[]
}) => <Rolling label={factor} unit="number" points={points} />

/** Rolling daily alpha over time. */
export const AlphaChart = ({ points }: { points: RollingPoint[] }) => (
  <Rolling
    label="Alpha"
    caption="Alpha (daily)"
    unit="percent"
    points={points}
  />
)

/** The Factor coefficients of the most recent rolling window, signed either side of zero. */
export const LatestExposuresChart = ({
  exposures,
  windowEnd,
}: {
  exposures: { factor: string; value: number }[]
  windowEnd: string
}) => (
  <figure className="kit-figure">
    <DivergingChart
      label="Latest Factor Exposures"
      unit="number"
      data={exposures.map((e) => ({ id: e.factor, label: e.factor, value: e.value }))}
    />
    <figcaption>Latest Factor Exposures (window ending {windowEnd})</figcaption>
  </figure>
)

/** Rolling R² over time. */
export const RSquaredChart = ({ points }: { points: RollingPoint[] }) => (
  <Rolling label="R²" unit="number" points={points} />
)
