import { expect, test } from 'vitest'
import { divergingToCsv, seriesToCsv } from './exportData'

const DAY = 86_400_000
const series = [
  { id: 'a', label: 'Alpha', points: [{ time: 0, value: 10 }, { time: DAY, value: 20.5 }] },
  { id: 'b', label: 'Be"ta, B', points: [{ time: DAY, value: -3 }, { time: 2 * DAY, value: 4 }] },
]

test('CSV has a header and one row per moment, values formatted by unit', () => {
  expect(seriesToCsv(series, 'money')).toBe(
    [
      'Time,Alpha,"Be""ta, B"',
      '1970-01-01T00:00:00.000Z,$10.00,',
      '1970-01-02T00:00:00.000Z,$20.50,−$3.00',
      '1970-01-03T00:00:00.000Z,,$4.00',
      '',
    ].join('\r\n'),
  )
})

test('CSV holds only the points inside the time range', () => {
  expect(seriesToCsv(series, 'bps', [DAY, DAY])).toBe(
    'Time,Alpha,"Be""ta, B"\r\n1970-01-02T00:00:00.000Z,20.5 bps,−3 bps\r\n',
  )
})

test('CSV of no series is just the header', () => {
  expect(seriesToCsv([], 'count')).toBe('Time\r\n')
})

test('diverging CSV has a Label and Value column, values formatted by unit and quoted when needed', () => {
  expect(divergingToCsv([{ id: 'a', label: 'Mkt, RF', value: 1.5 }, { id: 'b', label: 'HML', value: -0.25 }], 'number')).toBe(
    ['Label,Value', '"Mkt, RF",1.50', 'HML,−0.25', ''].join('\r\n'),
  )
})
