import { useMemo, type ReactNode } from 'react'
import QueryStatus from '@/kit/QueryStatus'
import { formatMoney } from '@/kit/formatters'
import { Table, type Column } from '@/kit/Table'
import DelistingOutcome, { SecurityLink } from './DelistingOutcome'
import { useCorporateActions } from './queries'

type Action = NonNullable<ReturnType<typeof useCorporateActions>['data']>[number]

/** Massive's dividend type codes (see MarketDataSource: CD regular, SC special, LT/ST capital gains). */
const DIVIDEND_TYPES: Record<string, string> = { CD: 'regular', SC: 'special', LT: 'long-term capital gain', ST: 'short-term capital gain' }

interface Description {
  kind: string // the Action column
  summary: string // sort key for the Details column
  details: ReactNode
}

/** How one Corporate Action reads in the table. */
function describe(action: Action): Description {
  switch (action.kind) {
    case 'split': {
      const ratio = `${action.split_to}-for-${action.split_from}`
      return { kind: 'Split', summary: ratio, details: ratio }
    }
    case 'dividend': {
      const type = action.dividend_type ? ` (${DIVIDEND_TYPES[action.dividend_type] ?? action.dividend_type})` : ''
      return { kind: 'Dividend', summary: String(action.cash_amount), details: `${formatMoney(action.cash_amount)}${type}` }
    }
    case 'spinoff': {
      const other = <SecurityLink id={action.other_security_id} ticker={action.other_ticker} />
      return {
        kind: 'Spinoff',
        summary: action.other_ticker ?? String(action.other_security_id),
        details:
          action.role === 'parent' ? (
            <>Spun off {other} ({action.ratio} per share)</>
          ) : (
            <>Spun off from {other} ({action.ratio} per parent share)</>
          ),
      }
    }
    case 'delisting':
      return { kind: 'Delisting', summary: action.outcome, details: <DelistingOutcome delisting={action} /> }
  }
}

/** An action with an id that stays unique when a day has two alike (e.g. two dividends of the same amount). */
interface Entry {
  id: string
  action: Action
  description: Description
}

const toEntries = (actions: Action[]): Entry[] => {
  const seen = new Map<string, number>()
  return actions.map((action) => {
    const base = `${action.kind}:${action.date}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return { id: `${base}:${n}`, action, description: describe(action) }
  })
}

const columns: Column<Entry>[] = [
  { id: 'date', header: 'Date', unit: 'date', get: (e) => e.action.date },
  { id: 'action', header: 'Action', unit: 'text', get: (e) => e.description.kind },
  { id: 'details', header: 'Details', unit: 'text', get: (e) => e.description.summary, cell: (e) => e.description.details, sortable: false },
]

function ActionsTable({ actions }: { actions: Action[] }) {
  const rows = useMemo(() => toEntries(actions), [actions])
  return <Table name="Corporate Actions" rows={rows} columns={columns} getRowId={(e) => e.id} defaultSort={{ id: 'date', desc: true }} />
}

/** A Security's Corporate Actions, newest first, with its own loading, error and empty states. */
export default function CorporateActions({ securityId }: { securityId: number }) {
  const query = useCorporateActions(securityId)
  return (
    <section aria-labelledby="corporate-actions-heading">
      <h2 id="corporate-actions-heading">Corporate Actions</h2>
      <QueryStatus query={query} loading="Loading Corporate Actions…" unavailable="Corporate Actions unavailable.">
        {(actions) =>
          actions.length === 0 ? (
            <p>No Corporate Actions.</p>
          ) : (
            <ActionsTable actions={actions} />
          )
        }
      </QueryStatus>
    </section>
  )
}
