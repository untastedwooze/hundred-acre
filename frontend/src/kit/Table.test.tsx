/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Table, pivot, type Column } from './Table'

type Row = { name: string; price: string; share: number; when: string }
const rows: Row[] = [
  { name: 'b', price: '1234.5', share: 0.1, when: '2024-03-05' },
  { name: 'a', price: '-3', share: 0.25, when: '2024-01-01' },
  { name: 'c', price: '20', share: 0.0001, when: '2024-02-01' },
]
const columns: Column<Row>[] = [
  { id: 'name', header: 'Name', unit: 'text', get: (r) => r.name },
  { id: 'price', header: 'Price', unit: 'money', get: (r) => r.price },
  { id: 'share', header: 'Share', unit: 'percent', get: (r) => r.share },
  { id: 'when', header: 'When', unit: 'date', get: (r) => r.when },
]
const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent)

test('formats and aligns cells by the column unit type', () => {
  render(<Table name="Demo" rows={rows} columns={columns} getRowId={(r) => r.name} />)
  const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
  expect(cells.map((c) => c.textContent)).toEqual(['b', '$1,234.50', '10.00%', 'Mar 5, 2024'])
  expect(cells[0].style.textAlign).toBe('left')
  expect(cells[1].style.textAlign).toBe('right')
  expect(screen.getByRole('columnheader', { name: /price/i }).style.textAlign).toBe('right')
  expect(screen.getByText('−$3.00')).toBeTruthy()
})

test('is a named table', () => {
  render(<Table name="Demo" rows={rows} columns={columns} getRowId={(r) => r.name} />)
  expect(screen.getByRole('table', { name: 'Demo' })).toBeTruthy()
})

test('sorts by a column header, toggling direction, numerically by value', () => {
  render(<Table name="Demo" rows={rows} columns={columns} getRowId={(r) => r.name} />)
  expect(names()).toEqual(['b', 'a', 'c'])
  fireEvent.click(screen.getByRole('button', { name: /price/i }))
  expect(names()).toEqual(['a', 'c', 'b'])
  expect(screen.getByRole('columnheader', { name: /price/i }).getAttribute('aria-sort')).toBe('ascending')
  fireEvent.click(screen.getByRole('button', { name: /price/i }))
  expect(names()).toEqual(['b', 'c', 'a'])
  expect(screen.getByRole('columnheader', { name: /price/i }).getAttribute('aria-sort')).toBe('descending')
})

test('honours a default sort and unsortable columns', () => {
  render(
    <Table
      name="Demo"
      rows={rows}
      getRowId={(r) => r.name}
      defaultSort={{ id: 'price', desc: true }}
      columns={columns.map((c) => (c.id === 'when' ? { ...c, sortable: false } : c))}
    />,
  )
  expect(names()).toEqual(['b', 'c', 'a'])
  expect(screen.queryByRole('button', { name: /when/i })).toBeNull()
})

test('pins footer rows below the sorted rows', () => {
  render(
    <Table name="Demo" rows={rows} columns={columns} getRowId={(r) => r.name} footerRows={[{ name: 'Total', price: '$9' }]} />,
  )
  fireEvent.click(screen.getByRole('button', { name: /name/i }))
  expect(names()).toEqual(['a', 'b', 'c', 'Total'])
})

test('its scroll region is keyboard-focusable and named after the table', () => {
  render(<Table name="Demo" rows={rows} columns={columns} getRowId={(r) => r.name} />)
  const region = screen.getByRole('group', { name: 'Demo' })
  expect(region.getAttribute('tabindex')).toBe('0')
  expect(region.contains(screen.getByRole('table', { name: 'Demo' }))).toBe(true)
})

test('pinned columns stay sticky at cumulative left offsets while others scroll', () => {
  const wide = [
    { ...columns[0], pinned: true, width: '6rem' },
    { ...columns[1], pinned: true, width: '5rem' },
    columns[2],
  ]
  render(<Table name="Demo" rows={rows} columns={wide} getRowId={(r) => r.name} />)
  const header = (n: RegExp) => screen.getByRole('columnheader', { name: n })
  expect(header(/name/i).style.position).toBe('sticky')
  expect(header(/name/i).style.left).toBe('0px')
  expect(header(/price/i).style.left).toBe('6rem')
  expect(header(/share/i).style.position).toBe('')
  const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
  expect(cells[1].style.position).toBe('sticky')
  expect(cells[1].style.left).toBe('6rem')
  expect(cells[2].style.position).toBe('')
})

test('uses tokens only: sticky header, row density and stripes come from CSS variables', () => {
  const css = readFileSync('src/kit/Table.css', 'utf8')
  expect(css).toMatch(/position:\s*sticky/)
  expect(css).toContain('var(--row-density)')
  expect(css).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(|hsl\(/i)
})

const many = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    name: `r${String(i).padStart(5, '0')}`,
    price: String(i),
    share: 0.1,
    when: '2024-01-01',
  }))
const bodyRows = () => screen.getAllByRole('row').slice(1)

test('renders every row at or below the virtualization threshold', () => {
  render(<Table name="Demo" rows={many(50)} columns={columns} getRowId={(r) => r.name} virtualizeAbove={50} />)
  expect(bodyRows()).toHaveLength(50)
})

test('above the threshold only the visible rows are rendered', () => {
  render(<Table name="Demo" rows={many(5000)} columns={columns} getRowId={(r) => r.name} />)
  const n = bodyRows().length
  expect(n).toBeGreaterThan(0)
  expect(n).toBeLessThan(100)
  expect(screen.getByRole('table', { name: 'Demo' }).getAttribute('aria-rowcount')).toBe('5001')
})

test('sorting a virtualized table orders the whole data set', () => {
  render(<Table name="Demo" rows={many(5000)} columns={columns} getRowId={(r) => r.name} />)
  expect(names()[0]).toBe('r00000')
  fireEvent.click(screen.getByRole('button', { name: /price/i }))
  fireEvent.click(screen.getByRole('button', { name: /price/i }))
  expect(names()[0]).toBe('r04999')
})

test('virtualized tables keep the sticky header and pinned columns', () => {
  const pinned = [{ ...columns[0], pinned: true, width: '6rem' }, columns[1]]
  render(<Table name="Demo" rows={many(5000)} columns={pinned} getRowId={(r) => r.name} />)
  expect(screen.getByRole('columnheader', { name: /name/i }).style.position).toBe('sticky')
  expect(within(bodyRows()[0]).getAllByRole('cell')[0].style.position).toBe('sticky')
})

test('pivot cells with no value sort last in both directions, never as zero', () => {
  const data = [
    { r: 'neg', c: 'x', v: -5 },
    { r: 'pos', c: 'x', v: 5 },
    { r: 'gap', c: 'y', v: 1 },
  ]
  const p = pivot(data, { row: (d) => d.r, rowHeader: 'Row', column: (d) => d.c, value: (d) => d.v, unit: 'count' })
  render(<Table name="Pivot" rows={p.rows} columns={p.columns} getRowId={p.getRowId} defaultSort={{ id: 'col:x', desc: false }} />)
  expect(names()).toEqual(['neg', 'pos', 'gap'])
  fireEvent.click(within(screen.getByRole('columnheader', { name: /^x/ })).getByRole('button'))
  expect(names()).toEqual(['pos', 'neg', 'gap'])
})
