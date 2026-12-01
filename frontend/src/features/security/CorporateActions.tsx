import { Link } from 'react-router-dom'
import QueryStatus from '@/kit/QueryStatus'
import { formatMoney } from '@/kit/formatters'
import { Table, type Column } from '@/kit/Table'
import { useCorporateActions } from './queries'

type Row = NonNullable<ReturnType<typeof useCorporateActions>['data']>[number]

const DIVIDEND_TYPES: Record<string, string> = { CD: 'regular', SC: 'special', LT: 'long-term capital gain', ST: 'short-term capital gain' }

const securityLink = (id: number, ticker: string | null) => <Link to={`/securities/${id}`}>{ticker ?? `Security ${id}`}</Link>

const KIND: Record<Row['kind'], string> = { split: 'Split', dividend: 'Dividend', spinoff: 'Spinoff', delisting: 'Delisting' }

function details(r: Row) {
  switch (r.kind) {
    case 'split':
      return <>{r.split_to}-for-{r.split_from}</>
    case 'dividend':
      return <>{formatMoney(r.cash_amount)}{r.dividend_type ? ` (${DIVIDEND_TYPES[r.dividend_type] ?? r.dividend_type})` : ''}</>
    case 'spinoff':
      return r.role === 'parent' ? (
        <>Spun off {securityLink(r.other_security_id, r.other_ticker)} ({r.ratio} per share)</>
      ) : (
        <>Spun off from {securityLink(r.other_security_id, r.other_ticker)} ({r.ratio} per parent share)</>
      )
    case 'delisting': {
      const assumed = r.assumed ? ' (assumed)' : ''
      if (r.outcome === 'worthless') return <>Worthless{assumed}</>
      if (r.outcome === 'conversion')
        return <>Converted into {r.target_security_id != null ? securityLink(r.target_security_id, r.target_ticker) : 'another Security'} at {r.ratio}{assumed}</>
      return <>{r.cash_per_share != null ? formatMoney(r.cash_per_share) : 'Cash'} per share{assumed}</>
    }
  }
}

const text = (r: Row) => {
  switch (r.kind) {
    case 'split': return `${r.split_to}-for-${r.split_from}`
    case 'dividend': return String(r.cash_amount)
    case 'spinoff': return r.other_ticker ?? String(r.other_security_id)
    case 'delisting': return r.outcome
  }
}

const columns: Column<Row>[] = [
  { id: 'date', header: 'Date', unit: 'date', get: (r) => r.date },
  { id: 'action', header: 'Action', unit: 'text', get: (r) => KIND[r.kind] },
  { id: 'details', header: 'Details', unit: 'text', get: text, cell: details, sortable: false },
]

/** A Security's Corporate Actions, newest first, with its own loading, error and empty states. */
export default function CorporateActions({ securityId }: { securityId: number }) {
  const query = useCorporateActions(securityId)
  return (
    <section aria-labelledby="corporate-actions-heading">
      <h2 id="corporate-actions-heading">Corporate Actions</h2>
      <QueryStatus query={query} loading="Loading Corporate Actions…" unavailable="Corporate Actions unavailable.">
        {(rows) =>
          rows.length === 0 ? (
            <p>No Corporate Actions.</p>
          ) : (
            <Table
              name="Corporate Actions"
              rows={rows}
              columns={columns}
              getRowId={(r) => `${r.kind}:${r.date}:${text(r)}`}
              defaultSort={{ id: 'date', desc: true }}
            />
          )
        }
      </QueryStatus>
    </section>
  )
}
