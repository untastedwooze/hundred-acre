import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type Row,
  type SortingState,
} from '@tanstack/react-table'
import { observeElementRect, useVirtualizer } from '@tanstack/react-virtual'
import { formatValue as format, isNumericUnit, type Unit } from './formatters'
import './Table.css'

/**
 * A column definition. It is plain data except for these closures:
 *  - `get` (required): row -> raw value. Always a closure.
 *  - `cell` (optional): row -> ReactNode, for links and other custom content.
 *  - `aggregate` when it is a function (the built-in names 'sum' | 'mean' | 'min' | 'max' | 'count' are data).
 * Everything else (`id`, `header`, `unit`, `sortable`, `pinned`, `width`) is serialisable as is.
 *
 * A future Explorer that stores column definitions as JSON would need a registry of named getters per row
 * type, e.g. `{ 'holding.value': (r: Holding) => r.value }`, with a column referring to its getter by name
 * (`get: 'holding.value'`) and resolved at load time. `cell` would need a registry of named renderers the
 * same way, or be dropped in favour of the unit's default formatting, and custom aggregates a registry of
 * named functions (e.g. 'weightedYield'). `pivot()` already returns plain data plus its generated getters.
 */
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
  /** Subtotal shown on group rows: a built-in by name, or a custom function over the group's rows. */
  aggregate?: Aggregate<R>
}

export type BuiltinAggregate = 'sum' | 'mean' | 'min' | 'max' | 'count'
export type Aggregate<R> = BuiltinAggregate | ((rows: R[]) => number | string)

/** Numeric units sort by number (an empty cell is undefined, which sorts last); everything else (ISO dates included) by string. */
function sortValue(unit: Unit, value: string | number): string | number | undefined {
  if (!isNumericUnit(unit)) return String(value)
  return value === '' ? undefined : Number(value)
}

const align = (unit: Unit): CSSProperties => ({
  textAlign: isNumericUnit(unit) ? 'right' : 'left',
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
function aggregateValue<R>(c: Column<R>, rows: R[]): string | number | undefined {
  const agg = c.aggregate
  if (!agg) return undefined
  if (typeof agg === 'function') return agg(rows)
  if (agg === 'count') return rows.length
  const xs = rows.map((r) => Number(c.get(r)))
  switch (agg) {
    case 'sum':
      return xs.reduce((a, b) => a + b, 0)
    case 'mean':
      return xs.reduce((a, b) => a + b, 0) / xs.length
    case 'min':
      return Math.min(...xs)
    case 'max':
      return Math.max(...xs)
  }
}

/** A custom aggregation: the mean of `value` weighted by `weight` (e.g. a holdings-weighted yield). */
export function weightedMean<R>(value: (r: R) => number, weight: (r: R) => number): (rows: R[]) => number {
  return (rows) => {
    const w = rows.reduce((a, r) => a + weight(r), 0)
    return w === 0 ? 0 : rows.reduce((a, r) => a + value(r) * weight(r), 0) / w
  }
}

export type PivotRow = { key: string; cells: Record<string, number> }

export type PivotOptions<D> = {
  row: (d: D) => string
  rowHeader: string
  /** The field whose distinct values become columns. */
  column: (d: D) => string
  value: (d: D) => number
  unit: Unit
  /** Column header for a distinct value. Default: the value itself. */
  columnHeader?: (key: string) => string
}

/**
 * Turns the distinct values of one field into columns. Rows come in first-seen order, columns in sorted
 * order; records sharing a row and column are summed. The result is plain data, so a user-driven Explorer
 * could later build it from serialised definitions.
 */
export function pivot<D>(data: D[], o: PivotOptions<D>) {
  const rows = new Map<string, PivotRow>()
  const colKeys = new Set<string>()
  for (const d of data) {
    const rk = o.row(d)
    const ck = o.column(d)
    colKeys.add(ck)
    const row = rows.get(rk) ?? { key: rk, cells: {} }
    row.cells[ck] = (row.cells[ck] ?? 0) + o.value(d)
    rows.set(rk, row)
  }
  const columns: Column<PivotRow>[] = [
    { id: 'row', header: o.rowHeader, unit: 'text', get: (r) => r.key, pinned: true, width: '9rem' },
    ...[...colKeys].sort().map((ck): Column<PivotRow> => ({
      id: `col:${ck}`,
      header: o.columnHeader?.(ck) ?? ck,
      unit: o.unit,
      get: (r) => r.cells[ck] ?? '',
      cell: (r) => (ck in r.cells ? format(o.unit, r.cells[ck]) : ''),
    })),
  ]
  return { rows: [...rows.values()], columns, getRowId: (r: PivotRow) => r.key }
}

type Entry<R> =
  | { kind: 'group'; key: string; rows: R[]; open: boolean }
  | { kind: 'row'; row: Row<R> }

/** Rows above which the body is virtualized. */
export const VIRTUALIZE_ABOVE = 200
const ROW_ESTIMATE_PX = 37
/** Viewport height assumed when the scroll element reports none (no layout, e.g. jsdom). */
const FALLBACK_VIEWPORT_PX = 512

const numericClass = (unit: Unit) => (isNumericUnit(unit) ? 'kit-table-numeric' : undefined)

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
  /** Column id to group by: collapsible group rows with subtotals from the columns' `aggregate`s. */
  groupBy?: string
}

export function Table<R>({ name, rows, columns, getRowId, defaultSort, footerRows = [], virtualizeAbove = VIRTUALIZE_ABOVE, groupBy }: TableProps<R>) {
  const [sorting, setSorting] = useState<SortingState>(defaultSort ? [defaultSort] : [])
  const defs: ColumnDef<R>[] = columns.map((c) => ({
    id: c.id,
    header: c.header,
    accessorFn: (r) => sortValue(c.unit, c.get(r)),
    enableSorting: c.sortable !== false,
    sortUndefined: 'last',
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
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const groupCol = groupBy ? columns.find((c) => c.id === groupBy) : undefined
  // The flat visible list: group rows are entries like any other, so virtualization counts them.
  const entries: Entry<R>[] = []
  if (groupCol) {
    const groups = new Map<string, Row<R>[]>()
    for (const row of table.getRowModel().rows) {
      const k = String(groupCol.get(row.original))
      groups.set(k, [...(groups.get(k) ?? []), row])
    }
    for (const [key, rs] of groups) {
      const open = !collapsed.has(key)
      entries.push({ kind: 'group', key, rows: rs.map((r) => r.original), open })
      if (open) for (const row of rs) entries.push({ kind: 'row', row })
    }
  } else {
    for (const row of table.getRowModel().rows) entries.push({ kind: 'row', row })
  }
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(key)) next.add(key)
      return next
    })
  const sortedRows = entries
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
  const shown = virtual ? items.map((v) => ({ entry: sortedRows[v.index], index: v.index })) : sortedRows.map((entry, index) => ({ entry, index }))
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
          {shown.map(({ entry, index }) => {
            const common = {
              'data-index': virtual ? index : undefined,
              'aria-rowindex': virtual ? index + 2 : undefined,
              ref: virtual ? virtualizer.measureElement : undefined,
            }
            if (entry.kind === 'group') {
              return (
                <tr key={`group:${entry.key}`} {...common} className="kit-table-group">
                  {columns.map((c) => {
                    const agg = aggregateValue(c, entry.rows)
                    return (
                      <td key={c.id} className={classOf(c.id, c.unit)} style={styleOf(c.id, c.unit)}>
                        {c.id === groupCol!.id ? (
                          <button type="button" aria-expanded={entry.open} onClick={() => toggle(entry.key)}>
                            {entry.open ? '▾' : '▸'} {format(c.unit, c.get(entry.rows[0]))} ({entry.rows.length})
                          </button>
                        ) : agg === undefined ? null : (
                          format(c.unit, agg)
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            }
            const { row } = entry
            return (
              <tr key={row.id} {...common} className={index % 2 === 1 ? 'kit-table-even' : undefined}>
                {row.getVisibleCells().map((cell) => {
                  const unit = unitOf.get(cell.column.id)!
                  return (
                    <td key={cell.id} className={classOf(cell.column.id, unit)} style={styleOf(cell.column.id, unit)}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  )
                })}
              </tr>
            )
          })}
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
