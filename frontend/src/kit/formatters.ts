/**
 * One formatter per unit type. A value of a given unit renders the same in every
 * table, tooltip and axis. Negatives use a real minus sign (U+2212), and a value
 * that rounds to zero never shows a sign.
 */
const MINUS = '−'

function signed(value: number, digits: number, suffix = '', prefix = ''): string {
  const text = Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const isZero = Number(text.replace(/,/g, '')) === 0
  return `${value < 0 && !isZero ? MINUS : ''}${prefix}${text}${suffix}`
}

/** Dollars. API money arrives as decimal strings. */
export function formatMoney(dollars: string | number): string {
  return signed(Number(dollars), 2, '', '$')
}

/** Takes a fraction: 0.1234 -> "12.34%". */
export function formatPercent(fraction: number): string {
  return signed(fraction * 100, 2, '%')
}

/** Takes basis points: 25 -> "25 bps". */
export function formatBps(bps: number): string {
  return signed(bps, Number.isInteger(bps) ? 0 : 1, ' bps')
}

/** Date-only strings render as that calendar day; timestamps (UTC ISO from the API) render in the viewer's zone with a time. */
export function formatDate(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
  }
  return new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
}

/** A Security type for display: "common_stock" -> "common stock". */
export function formatSecurityType(type: string | null): string {
  return type ? type.replace(/_/g, ' ') : 'unknown type'
}

export function formatTicker(ticker: string): string {
  return ticker.trim().toUpperCase()
}

export function formatCount(count: number): string {
  return signed(count, 0)
}

/** A plain unitless number (coefficients, ratios) to two decimals. */
export function formatNumber(value: number): string {
  return signed(value, 2)
}

/** The one unit vocabulary shared by formatters, charts and tables. It decides formatting, alignment and sort order. */
export type Unit = 'text' | 'money' | 'percent' | 'bps' | 'count' | 'number' | 'date' | 'ticker'
/** Units a chart can plot: those whose values are numbers. */
export type NumericUnit = 'money' | 'percent' | 'bps' | 'count' | 'number'

const numericUnits: readonly Unit[] = ['money', 'percent', 'bps', 'count', 'number']
export const isNumericUnit = (unit: Unit): unit is NumericUnit => numericUnits.includes(unit)

/** Formats a raw value (in the unit's input form) with the unit's formatter. */
export function formatValue(unit: Unit, value: string | number): string {
  switch (unit) {
    case 'money':
      return formatMoney(value)
    case 'percent':
      return formatPercent(Number(value))
    case 'bps':
      return formatBps(Number(value))
    case 'count':
      return formatCount(Number(value))
    case 'number':
      return formatNumber(Number(value))
    case 'date':
      return formatDate(String(value))
    case 'ticker':
      return formatTicker(String(value))
    case 'text':
      return String(value)
  }
}
