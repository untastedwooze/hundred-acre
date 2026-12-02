import type { Range } from './zoom'

export const RANGE_PRESETS = ['1M', '6M', 'YTD', '1Y', '5Y', 'Max'] as const
export type RangePreset = (typeof RANGE_PRESETS)[number]

/** `time` moved back by whole months (UTC), clamped to the target month's last day (31 Mar - 1 month = 28/29 Feb). */
function monthsBack(time: number, months: number): number {
  const d = new Date(time)
  const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 1)
  const lastDay = new Date(Date.UTC(new Date(first).getUTCFullYear(), new Date(first).getUTCMonth() + 1, 0)).getUTCDate()
  return first + (Math.min(d.getUTCDate(), lastDay) - 1) * 86_400_000
}

/**
 * The time range a preset shows, counted back from the last Bar (epoch ms), or null for the whole extent
 * (Max, or a preset reaching back past the first Bar).
 */
export function presetRange(preset: RangePreset, first: number, last: number): Range | null {
  if (preset === 'Max') return null
  const start =
    preset === 'YTD' ? Date.UTC(new Date(last).getUTCFullYear(), 0, 1)
    : monthsBack(last, { '1M': 1, '6M': 6, '1Y': 12, '5Y': 60 }[preset])
  return start <= first ? null : [start, last]
}
