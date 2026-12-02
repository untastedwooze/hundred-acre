import { formatValue, type NumericUnit } from '@/kit/formatters'

type Exportable = { label: string; points: { time: number; value: number }[] }

const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)

/**
 * CSV of the series' points inside `timeRange`: a Time column (ISO 8601 UTC) and one
 * column per series, values formatted by unit. A series with no point at a moment leaves the cell empty.
 */
export function seriesToCsv(series: Exportable[], unit: NumericUnit, timeRange?: readonly [number, number]): string {
  const [from, to] = timeRange ?? [-Infinity, Infinity]
  const format = (v: number) => formatValue(unit, v)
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

/** CSV of a diverging chart: a Label and a Value column, one row per datum in the order drawn, values formatted by unit. */
export function divergingToCsv(data: { id: string; label: string; value: number }[], unit: NumericUnit): string {
  const lines = [['Label', 'Value'], ...data.map((d) => [d.label, formatValue(unit, d.value)])]
  return lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n'
}

export type Bar = { date: string; open: number; high: number; low: number; close: number; volume: number; vwap: number }

/** CSV of Bars, one row per day: a Date column, then prices formatted by unit and volume as a count. */
export function barsToCsv(bars: Bar[], unit: NumericUnit): string {
  const lines = [['Date', 'Open', 'High', 'Low', 'Close', 'Volume', 'VWAP']]
  for (const b of bars) {
    lines.push([b.date, ...[b.open, b.high, b.low, b.close].map((v) => formatValue(unit, v)), formatValue('count', b.volume), formatValue(unit, b.vwap)])
  }
  return lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n'
}
