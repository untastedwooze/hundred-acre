import { formatBps, formatCount, formatMoney, formatNumber, formatPercent } from '@/kit/formatters'

type Unit = 'money' | 'percent' | 'bps' | 'count' | 'number'
type Exportable = { label: string; points: { time: number; value: number }[] }

const formatters: Record<Unit, (v: number) => string> = {
  money: formatMoney,
  percent: formatPercent,
  bps: formatBps,
  count: formatCount,
  number: formatNumber,
}

const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)

/**
 * CSV of the series' points inside `timeRange`: a Time column (ISO 8601 UTC) and one
 * column per series, values formatted by unit. A series with no point at a moment leaves the cell empty.
 */
export function seriesToCsv(series: Exportable[], unit: Unit, timeRange?: readonly [number, number]): string {
  const [from, to] = timeRange ?? [-Infinity, Infinity]
  const format = formatters[unit]
  const byTime = new Map<number, Map<number, string>>()
  series.forEach((s, i) => {
    for (const p of s.points) {
      if (p.time < from || p.time > to) continue
      if (!byTime.has(p.time)) byTime.set(p.time, new Map())
      byTime.get(p.time)!.set(i, format(p.value))
    }
  })
  const lines = [['Time', ...series.map((s) => s.label)].map(cell).join(',')]
  for (const time of [...byTime.keys()].sort((a, b) => a - b)) {
    const values = byTime.get(time)!
    lines.push([new Date(time).toISOString(), ...series.map((_, i) => values.get(i) ?? '')].map(cell).join(','))
  }
  return lines.join('\r\n') + '\r\n'
}
