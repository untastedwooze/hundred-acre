import { Link } from 'react-router-dom'
import type { components } from '@/kit/api/schema'
import { formatMoney } from '@/kit/formatters'

/** What a Delisting did to holders (the fields shared by the Security detail and the Corporate Actions row). */
export type DelistingOutcomeFields = Omit<components['schemas']['DelistingDetail'], 'day'>

export function SecurityLink({ id, ticker }: { id: number; ticker: string | null }) {
  return <Link to={`/securities/${id}`}>{ticker ?? `Security ${id}`}</Link>
}

/** The terminal outcome: cash per share, conversion into another Security, or worthless; an unconfirmed one is marked assumed. */
export default function DelistingOutcome({ delisting }: { delisting: DelistingOutcomeFields }) {
  const assumed = delisting.assumed ? ' (assumed)' : ''
  switch (delisting.outcome) {
    case 'worthless':
      return <>Worthless{assumed}</>
    case 'conversion':
      return (
        <>
          Converted into {delisting.target_security_id !== null ? <SecurityLink id={delisting.target_security_id} ticker={delisting.target_ticker} /> : 'another Security'} at{' '}
          {delisting.ratio} shares per share held{assumed}
        </>
      )
    case 'cash':
      return <>{delisting.cash_per_share !== null ? formatMoney(delisting.cash_per_share) : 'Cash'} per share{assumed}</>
  }
}
