import { describe, expect, it } from 'vitest'
import { formatBps, formatCount, formatDate, formatMoney, formatPercent, formatTicker, formatValue } from './formatters'

const MINUS = '−'

describe('formatMoney', () => {
  it('formats dollars with two decimals and grouping, from numbers or API strings', () => {
    expect(formatMoney('12.3')).toBe('$12.30')
    expect(formatMoney(1234567.891)).toBe('$1,234,567.89')
  })
  it('formats zero', () => expect(formatMoney(0)).toBe('$0.00'))
  it('marks negatives with a real minus sign', () => expect(formatMoney(-5.5)).toBe(`${MINUS}$5.50`))
  it('does not show negative zero for tiny values', () => {
    expect(formatMoney(0.001)).toBe('$0.00')
    expect(formatMoney(-0.001)).toBe('$0.00')
  })
  it('handles very large values', () => expect(formatMoney(1e12)).toBe('$1,000,000,000,000.00'))
})

describe('formatPercent', () => {
  it('takes a fraction and shows two decimals', () => expect(formatPercent(0.1234)).toBe('12.34%'))
  it('formats zero and negatives', () => {
    expect(formatPercent(0)).toBe('0.00%')
    expect(formatPercent(-0.05)).toBe(`${MINUS}5.00%`)
  })
  it('handles very small and very large values', () => {
    expect(formatPercent(0.0000001)).toBe('0.00%')
    expect(formatPercent(-0.0000001)).toBe('0.00%')
    expect(formatPercent(250)).toBe('25,000.00%')
  })
})

describe('formatBps', () => {
  it('takes basis points', () => expect(formatBps(25)).toBe('25 bps'))
  it('formats zero, negatives, fractions', () => {
    expect(formatBps(0)).toBe('0 bps')
    expect(formatBps(-12.5)).toBe(`${MINUS}12.5 bps`)
    expect(formatBps(0.04)).toBe('0.0 bps')
  })
  it('handles very large values', () => expect(formatBps(1234567)).toBe('1,234,567 bps'))
})

describe('formatDate', () => {
  it('renders date-only strings without timezone shift', () => {
    expect(formatDate('2024-03-05')).toBe('Mar 5, 2024')
    expect(formatDate('2024-01-01')).toBe('Jan 1, 2024')
  })
  it('renders timestamps with a time in the viewer zone', () => {
    expect(formatDate('2024-03-05T15:30:00Z')).toMatch(/^Mar [45], 2024.*\d{1,2}:\d{2}\s?[AP]M$/)
  })
})

describe('formatTicker', () => {
  it('uppercases and trims', () => expect(formatTicker(' brk.b ')).toBe('BRK.B'))
  it('handles empty', () => expect(formatTicker('')).toBe(''))
})

describe('formatCount', () => {
  it('groups digits', () => expect(formatCount(1234567)).toBe('1,234,567'))
  it('formats zero and negatives', () => {
    expect(formatCount(0)).toBe('0')
    expect(formatCount(-42)).toBe(`${MINUS}42`)
  })
  it('rounds fractions and handles huge values', () => {
    expect(formatCount(2.6)).toBe('3')
    expect(formatCount(1e15)).toBe('1,000,000,000,000,000')
  })
})

describe('formatValue', () => {
  it('formats each unit with its formatter', () => {
    expect(formatValue('money', '1234.5')).toBe('$1,234.50')
    expect(formatValue('percent', 0.1234)).toBe('12.34%')
    expect(formatValue('number', -0.25)).toBe('−0.25')
    expect(formatValue('ticker', ' aapl ')).toBe('AAPL')
    expect(formatValue('text', 'x')).toBe('x')
  })
})
