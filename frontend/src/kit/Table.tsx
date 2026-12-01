import { useState, type CSSProperties, type ReactNode } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import { formatBps, formatCount, formatDate, formatMoney, formatPercent, formatTicker } from './formatters'
import './Table.css'

/** The unit type of a column's values. It decides formatting, alignment and sort order. */
export type Unit = 'text' | 'money' | 'percent' | 'bps' | 'count' | 'date' | 'ticker'

export type Column<R> = {
  id: string
  header: string
  unit: Unit
  /** The raw value in the unit's input form (money as a decimal string, percent as a fraction, ...). */
  get: (row: R) => string | number
  /** Custom cell content (e.g. a link); alignment still follows the unit. */
  cell?: (row: R) => ReactNode
  /** Default true. */
  sortable?: boolean
}

const numeric: Unit[] = ['money', 'percent', 'bps', 'count']

function format(unit: Unit, value: string | number): string {
  switch (unit) {
    case 'money': return formatMoney(value)
    case 'percent': return formatPercent(Number(value))
    case 'bps': return formatBps(Number(value))
    case 'count': return formatCount(Number(value))
    case 'date': return formatDate(String(value))
    case 'ticker': return formatTicker(String(value))
    case 'text': return String(value)
  }
}

/** Numeric units sort by number; everything else (ISO dates included) by string. */
function sortValue(unit: Unit, value: string | number): string | number {
  return numeric.includes(unit) ? Number(value) : String(value)
}

const align = (unit: Unit): CSSProperties => ({ textAlign: numeric.includes(unit) ? 'right' : 'left' })
const numericClass = (unit: Unit) => (numeric.includes(unit) ? 'kit-table-numeric' : undefined)

export type TableProps<R> = {
  /** Accessible name; makes this a named table. */
  name: string
  rows: R[]
  columns: Column<R>[]
  getRowId: (row: R) => string
  defaultSort?: { id: string; desc: boolean }
  /** Rows pinned below the sorted rows, as column id -> content. Never sorted. */
  footerRows?: Record<string, ReactNode>[]
}

export function Table<R>({ name, rows, columns, getRowId, defaultSort, footerRows = [] }: TableProps<R>) {
  const [sorting, setSorting] = useState<SortingState>(defaultSort ? [defaultSort] : [])
  const defs: ColumnDef<R>[] = columns.map((c) => ({
    id: c.id,
    header: c.header,
    accessorFn: (r) => sortValue(c.unit, c.get(r)),
    enableSorting: c.sortable !== false,
    cell: (ctx) => c.cell?.(ctx.row.original) ?? format(c.unit, c.get(ctx.row.original)),
  }))
  const table = useReactTable({
    data: rows,
    columns: defs,
    state: { sorting },
    onSortingChange: setSorting,
    getRowId,
    enableSortingRemoval: false,
    sortDescFirst: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })
  const unitOf = new Map(columns.map((c) => [c.id, c.unit]))

  return (
    <div className="kit-table-scroll">
      <table className="kit-table" aria-label={name}>
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((h) => {
                const unit = unitOf.get(h.column.id)!
                const dir = h.column.getIsSorted()
                return (
                  <th
                    key={h.id}
                    scope="col"
                    className={numericClass(unit)}
                    style={align(unit)}
                    aria-sort={dir ? (dir === 'desc' ? 'descending' : 'ascending') : undefined}
                  >
                    {h.column.getCanSort() ? (
                      <button type="button" onClick={h.column.getToggleSortingHandler()}>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {dir ? (dir === 'desc' ? ' ▼' : ' ▲') : ''}
                      </button>
                    ) : (
                      flexRender(h.column.columnDef.header, h.getContext())
                    )}
                  </th>
                )
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getVisibleCells().map((cell) => {
                const unit = unitOf.get(cell.column.id)!
                return (
                  <td key={cell.id} className={numericClass(unit)} style={align(unit)}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
        {footerRows.length > 0 && (
          <tfoot>
            {footerRows.map((fr, i) => (
              <tr key={i}>
                {columns.map((c) => (
                  <td key={c.id} className={numericClass(c.unit)} style={align(c.unit)}>
                    {fr[c.id]}
                  </td>
                ))}
              </tr>
            ))}
          </tfoot>
        )}
      </table>
    </div>
  )
}
