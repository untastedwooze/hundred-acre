import type { Bar, TimeSeries } from '@/kit/charts'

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

/**
 * Deterministic Daily Bars: `n` weekdays starting 2025-01-01, in date order.
 * `skip` dates are left out, as for market holidays.
 */
export function priceBars(n: number, base: number, skip: string[] = []): Bar[] {
  const out: Bar[] = []
  for (let t = START, i = 0; out.length < n; t += DAY, i++) {
    const d = new Date(t)
    const date = d.toISOString().slice(0, 10)
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6 || skip.includes(date)) continue
    const close = base + 25 * Math.sin(i / 90) + 8 * Math.sin(i / 11) + i * 0.02
    out.push({
      date,
      open: close - 1.2 * Math.sin(i),
      high: close + 2 + Math.abs(Math.sin(i / 3)) * 2,
      low: close - 2 - Math.abs(Math.cos(i / 3)) * 2,
      close,
      volume: Math.round(2_000_000 + 900_000 * Math.sin(i / 5) + 600_000 * Math.sin(i / 23)),
      vwap: close + 0.3 * Math.cos(i),
    })
  }
  return out
}
