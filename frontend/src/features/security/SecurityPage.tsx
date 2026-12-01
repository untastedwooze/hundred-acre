import { Link, useParams } from 'react-router-dom'
import { ApiError } from '@/kit/api/client'
import QueryStatus from '@/kit/QueryStatus'
import SpendBadge from '@/kit/SpendBadge'
import PriceHistory from './PriceHistory'
import CorporateActions from './CorporateActions'
import { useSecurity } from './queries'

const label = (type: string | null) => (type ? type.replace(/_/g, ' ') : 'unknown type')

type DelistingDetail = NonNullable<NonNullable<ReturnType<typeof useSecurity>['data']>['delisting']>

/** The Delisting: the day trading ended and what holders got; an unconfirmed outcome is marked assumed. */
function Delisting({ d }: { d: DelistingDetail }) {
  const outcome =
    d.outcome === 'cash' ? (
      <>cash, {d.cash_per_share} per share</>
    ) : d.outcome === 'conversion' ? (
      <>
        converted into{' '}
        {d.target_security_id !== null ? (
          <Link to={`/securities/${d.target_security_id}`}>{d.target_ticker ?? `Security ${d.target_security_id}`}</Link>
        ) : (
          'another Security'
        )}{' '}
        at {d.ratio} shares per share held
      </>
    ) : (
      <>worthless</>
    )
  return (
    <section aria-label="Delisting">
      <p>Delisted {d.day}</p>
      <p>Outcome: {outcome}{d.assumed ? ' (assumed)' : ''}</p>
    </section>
  )
}

/** One Security: who it is, from its stable id (a bookmark survives renames). */
export default function SecurityPage() {
  const { securityId } = useParams()
  const id = Number(securityId)
  const query = useSecurity(id)

  if ((query.error instanceof ApiError && query.error.status === 404) || !Number.isInteger(id))
    return (
      <>
        <h1>Security not found</h1>
        <p>There is no Security with id {securityId}.</p>
      </>
    )

  return (
    <>
      <QueryStatus query={query} loading="Loading Security…" unavailable="Security unavailable.">
        {(s) => (
          <header>
            <h1>{s.ticker ?? `Security ${s.security_id}`}</h1>
            <p>{s.name}</p>
            <p>
              {label(s.type)}
              {s.issuer ? <> · Issuer: {s.issuer}</> : null}
              {' · '}
              {s.active ? 'Active' : 'Delisted'}
            </p>
            {s.provisional ? (
              <p role="note">Provisional and unverified: this Security has not yet been matched to a Reference Record.</p>
            ) : null}
            {s.ticker_history.length > 0 ? (
              <section aria-label="Ticker History">
                <h2>Ticker History</h2>
                <ol>
                  {s.ticker_history.map((h) => (
                    <li key={`${h.ticker}-${h.start}`}>{h.start ? `${h.ticker} from ${h.start}` : `${h.ticker} (earliest known)`}</li>
                  ))}
                </ol>
              </section>
            ) : null}
            {s.delisting ? <Delisting d={s.delisting} /> : null}
            {s.ticker ? <Link to={`/factors?ticker=${encodeURIComponent(s.ticker)}`}>Factor Exposures</Link> : null}
          </header>
        )}
      </QueryStatus>
      <PriceHistory securityId={id} />
      <CorporateActions securityId={id} />
      <SpendBadge surface="security" />
    </>
  )
}
