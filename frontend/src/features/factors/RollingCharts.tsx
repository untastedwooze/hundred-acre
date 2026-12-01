import { TimeSeriesChart } from "@/kit/charts";
import type { Unit } from "@/kit/charts";

export type RollingPoint = { date: string; value: number };

function Rolling({
  label,
  caption = label,
  unit,
  points,
}: {
  label: string;
  caption?: string;
  unit: Unit;
  points: RollingPoint[];
}) {
  return (
    <figure style={{ margin: 0 }}>
      <TimeSeriesChart
        label={`${label} over time`}
        unit={unit}
        series={[
          {
            id: label,
            label,
            tone: "accent",
            points: points.map((p) => ({
              time: Date.parse(p.date),
              value: p.value,
            })),
          },
        ]}
      />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** One Factor's rolling coefficient (exposure) over time. */
export const FactorExposureChart = ({
  factor,
  points,
}: {
  factor: string;
  points: RollingPoint[];
}) => <Rolling label={factor} unit="number" points={points} />;

/** Rolling daily alpha over time. */
export const AlphaChart = ({ points }: { points: RollingPoint[] }) => (
  <Rolling
    label="Alpha"
    caption="Alpha (daily)"
    unit="percent"
    points={points}
  />
);

/** Rolling R² over time. */
export const RSquaredChart = ({ points }: { points: RollingPoint[] }) => (
  <Rolling label="R²" unit="number" points={points} />
);
