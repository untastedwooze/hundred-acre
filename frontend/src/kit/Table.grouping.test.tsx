import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Table, pivot, weightedMean, type Column } from './Table'

type H = { id: string; sector: string; name: string; value: number; weight: number; yld: number }
const holdings: H[] = [
  { id: '1', sector: 'Tech', name: 'A', value: 100, weight: 1, yld: 0.1 },
  { id: '2', sector: 'Energy', name: 'B', value: 50, weight: 1, yld: 0.02 },
  { id: '3', sector: 'Tech', name: 'C', value: 300, weight: 3, yld: 0.2 },
]
const cols: Column<H>[] = [
  { id: 'sector', header: 'Sector', unit: 'text', get: (r) => r.sector },
  { id: 'name', header: 'Name', unit: 'text', get: (r) => r.name },
  { id: 'value', header: 'Value', unit: 'money', get: (r) => r.value, aggregate: 'sum' },
  { id: 'yld', header: 'Yield', unit: 'percent', get: (r) => r.yld, aggregate: weightedMean((r: H) => r.yld, (r: H) => r.weight) },
]
const grouped = () => <Table name="G" rows={holdings} columns={cols} getRowId={(r) => r.id} groupBy="sector" />
const rowTexts = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))

test('groups rows under group rows carrying subtotals from built-in and custom aggregations', () => {
  render(grouped())
  const texts = rowTexts()
  expect(texts.map((t) => t[0])).toEqual(['▾ Tech (2)', 'Tech', 'Tech', '▾ Energy (1)', 'Energy'])
  expect(texts[0].slice(2)).toEqual(['$400.00', '17.50%'])
  expect(texts[3].slice(2)).toEqual(['$50.00', '2.00%'])
})

test('collapsing a group hides its rows and keeps the subtotal', () => {
  render(grouped())
  const btn = screen.getByRole('button', { name: /Tech/ })
  expect(btn.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(btn)
  expect(rowTexts().map((t) => t[0])).toEqual(['▸ Tech (2)', '▾ Energy (1)', 'Energy'])
  expect(screen.getByRole('button', { name: /Tech/ }).getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(screen.getByRole('button', { name: /Tech/ }))
  expect(rowTexts()).toHaveLength(5)
})

test('sorting orders rows within groups', () => {
  render(grouped())
  fireEvent.click(screen.getByRole('button', { name: /^Value/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Value/ }))
  expect(rowTexts().map((t) => t[1])).toEqual(['', 'C', 'A', '', 'B'])
})

test('built-in aggregations', () => {
  const rows = [{ v: 1 }, { v: 2 }, { v: 6 }]
  const mk = (aggregate: 'sum' | 'mean' | 'min' | 'max' | 'count'): Column<{ v: number }>[] => [
    { id: 'k', header: 'K', unit: 'text', get: () => 'g' },
    { id: 'v', header: 'V', unit: 'count', get: (r) => r.v, aggregate },
  ]
  const out: Record<string, string | null> = {}
  for (const a of ['sum', 'mean', 'min', 'max', 'count'] as const) {
    const { unmount } = render(<Table name="T" rows={rows} columns={mk(a)} getRowId={(r) => String(r.v)} groupBy="k" />)
    out[a] = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[1].textContent
    unmount()
  }
  expect(out).toEqual({ sum: '9', mean: '3', min: '1', max: '6', count: '3' })
})

test('groups work with virtualization: group rows are real rows in the windowed list', () => {
  const rows: H[] = Array.from({ length: 600 }, (_, i) => ({
    id: String(i),
    sector: `S${String(i % 30).padStart(2, '0')}`,
    name: `n${i}`,
    value: 1,
    weight: 1,
    yld: 0,
  }))
  render(<Table name="V" rows={rows} columns={cols} getRowId={(r) => r.id} groupBy="sector" />)
  const table = screen.getByRole('table', { name: 'V' })
  expect(Number(table.getAttribute('aria-rowcount'))).toBe(631)
  expect(screen.getAllByRole('row').length).toBeLessThan(60)
  expect(screen.getByRole('button', { name: /S00/ })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /S00/ }))
  expect(Number(table.getAttribute('aria-rowcount'))).toBe(631 - 20)
})

test('pivot derives columns from the distinct values of a field', () => {
  const data = [
    { f: 'Mkt', m: '2024-02', r: 0.02 },
    { f: 'Mkt', m: '2024-01', r: 0.01 },
    { f: 'SMB', m: '2024-01', r: -0.005 },
  ]
  const p = pivot(data, { row: (d) => d.f, rowHeader: 'Factor', column: (d) => d.m, value: (d) => d.r, unit: 'percent' })
  expect(p.columns.map((c) => c.header)).toEqual(['Factor', '2024-01', '2024-02'])
  expect(p.columns.map((c) => c.id)).toEqual(['row', 'col:2024-01', 'col:2024-02'])
  render(<Table name="P" rows={p.rows} columns={p.columns} getRowId={p.getRowId} />)
  expect(rowTexts()).toEqual([
    ['Mkt', '1.00%', '2.00%'],
    ['SMB', '−0.50%', ''],
  ])
})
