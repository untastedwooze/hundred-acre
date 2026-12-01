import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import { observeElementRect, useVirtualizer } from '@tanstack/react-virtual'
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
  /** Stays in view while the other columns scroll sideways. Pinned columns must lead and give a `width`. */
  pinned?: boolean
  /** CSS width (e.g. '7rem'). Required on pinned columns: it fixes the offset of the next pinned column. */
  width?: string
}

const numeric: Unit[] = ['money', 'percent', 'bps', 'count']

function format(unit: Unit, value: string | number): string {
  switch (unit) {
    case 'money':
      return formatMoney(value)
    case 'percent':
      return formatPercent(Number(value))
    case 'bps':
      return formatBps(Number(value))
    case 'count':
      return formatCount(Number(value))
    case 'date':
      return formatDate(String(value))
    case 'ticker':
      return formatTicker(String(value))
    case 'text':
      return String(value)
  }
}

/** Numeric units sort by number; everything else (ISO dates included) by string. */
function sortValue(unit: Unit, value: string | number): string | number {
  return numeric.includes(unit) ? Number(value) : String(value)
}

const align = (unit: Unit): CSSProperties => ({
  textAlign: numeric.includes(unit) ? 'right' : 'left',
})

/** Sticky-left styles for pinned columns, offset by the widths of the pinned columns before them. */
function pinStyles<R>(columns: Column<R>[]): Map<string, CSSProperties> {
  const out = new Map<string, CSSProperties>()
  const widths: string[] = []
  for (const c of columns) {
    if (!c.pinned) continue
    const left = widths.length === 0 ? '0px' : widths.length === 1 ? widths[0] : `calc(${widths.join(' + ')})`
    out.set(c.id, {
      position: 'sticky',
      left,
      width: c.width,
      minWidth: c.width,
      maxWidth: c.width,
    })
    widths.push(c.width ?? '0px')
  }
  return out
}
/** Rows above which the body is virtualized. */
export const VIRTUALIZE_ABOVE = 200
const ROW_ESTIMATE_PX = 37
/** Viewport height assumed when the scroll element reports none (no layout, e.g. jsdom). */
const FALLBACK_VIEWPORT_PX = 512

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
  /** Row count above which only the visible rows are rendered. Default 200. */
  virtualizeAbove?: number
}

export function Table<R>({ name, rows, columns, getRowId, defaultSort, footerRows = [], virtualizeAbove = VIRTUALIZE_ABOVE }: TableProps<R>) {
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
  const sortedRows = table.getRowModel().rows
  const virtual = sortedRows.length > virtualizeAbove
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: virtual ? sortedRows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE_PX,
    overscan: 10,
    // Without layout (jsdom) elements measure 0; keep the estimate rather than collapsing every row.
    measureElement: (el) => el.getBoundingClientRect().height || ROW_ESTIMATE_PX,
    initialRect: { width: 0, height: FALLBACK_VIEWPORT_PX },
    observeElementRect: (instance, cb) =>
      observeElementRect(instance, (rect) =>
        cb(rect.height > 0 ? rect : { width: rect.width, height: FALLBACK_VIEWPORT_PX }),
      ),
  })
  const items = virtual ? virtualizer.getVirtualItems() : []
  const shown = virtual ? items.map((v) => ({ row: sortedRows[v.index], index: v.index })) : sortedRows.map((row, index) => ({ row, index }))
  const padTop = items.length > 0 ? items[0].start : 0
  const padBottom = items.length > 0 ? virtualizer.getTotalSize() - items[items.length - 1].end : 0
  const unitOf = new Map(columns.map((c) => [c.id, c.unit]))
  const pins = pinStyles(columns)
  const styleOf = (id: string, unit: Unit): CSSProperties => ({
    ...align(unit),
    ...pins.get(id),
  })
  const classOf = (id: string, unit: Unit) =>
    [numericClass(unit), pins.has(id) ? 'kit-table-pinned' : undefined].filter(Boolean).join(' ') || undefined

  return (
    <div ref={scrollRef} role="group" aria-label={name} tabIndex={0} className="kit-table-scroll">
      <table className="kit-table" aria-label={name} aria-rowcount={virtual ? sortedRows.length + 1 : undefined}>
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
                    className={classOf(h.column.id, unit)}
                    style={styleOf(h.column.id, unit)}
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
          {padTop > 0 && (
            <tr role="presentation" aria-hidden="true" style={{ height: padTop }} />
          )}
          {shown.map(({ row, index }) => (
            <tr
              key={row.id}
              data-index={virtual ? index : undefined}
              aria-rowindex={virtual ? index + 2 : undefined}
              ref={virtual ? virtualizer.measureElement : undefined}
              className={index % 2 === 1 ? 'kit-table-even' : undefined}
            >
              {row.getVisibleCells().map((cell) => {
                const unit = unitOf.get(cell.column.id)!
                return (
                  <td key={cell.id} className={classOf(cell.column.id, unit)} style={styleOf(cell.column.id, unit)}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                )
              })}
            </tr>
          ))}
          {padBottom > 0 && (
            <tr role="presentation" aria-hidden="true" style={{ height: padBottom }} />
          )}
        </tbody>
        {footerRows.length > 0 && (
          <tfoot>
            {footerRows.map((fr, i) => (
              <tr key={i}>
                {columns.map((c) => (
                  <td key={c.id} className={classOf(c.id, c.unit)} style={styleOf(c.id, c.unit)}>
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
