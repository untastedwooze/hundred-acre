import type { TimeSeries } from '@/kit/charts'

export const DAY = 86_400_000
/** Fixed epoch (2025-01-01 UTC) so snapshots never depend on the clock. */
export const START = Date.UTC(2025, 0, 1)

/** Deterministic dense series (hourly points, wave plus fast ripple) that is drawn on canvas. */
export function denseWave(id: string, label: string, base: number, n: number, extra: Partial<TimeSeries> = {}): TimeSeries {
  const HOUR = DAY / 24
  return {
    id,
    label,
    points: Array.from({ length: n }, (_, i) => ({
      time: START + i * HOUR,
      value: base + 20 * Math.sin(i / 1500) + 6 * Math.sin(i / 37) + 3 * Math.sin(i / 7),
    })),
    ...extra,
  }
}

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
