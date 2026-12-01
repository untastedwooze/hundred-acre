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
