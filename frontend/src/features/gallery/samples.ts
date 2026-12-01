import type { TimeSeries } from '@/kit/charts'

export const DAY = 86_400_000
/** Fixed epoch (2025-01-01 UTC) so snapshots never depend on the clock. */
export const START = Date.UTC(2025, 0, 1)

/** Deterministic pseudo-wave, no randomness. */
export function wave(
  id: string,
  label: string,
  base: number,
  amp: number,
  phase: number,
  n = 40,
  extra: Partial<TimeSeries> = {},
): TimeSeries {
  return {
    id,
    label,
    points: Array.from({ length: n }, (_, i) => ({
      time: START + i * DAY,
      value: base + amp * Math.sin(i / 4 + phase) + i * (amp / 20),
    })),
    ...extra,
  }
}
