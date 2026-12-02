import { Link, useParams } from 'react-router-dom'
import { ApiError } from '@/kit/api/client'
import type { components } from '@/kit/api/schema'
import { formatSecurityType } from '@/kit/formatters'
import QueryStatus from '@/kit/QueryStatus'
import SpendBadge from '@/kit/SpendBadge'
import DelistingOutcome from './DelistingOutcome'
import PriceHistory from './PriceHistory'
import CorporateActions from './CorporateActions'
import { useSecurity } from './queries'

type SecurityDetail = components['schemas']['SecurityDetail']

/** Delisted follows the Delisting data; a Security that stopped trading with none recorded is only Inactive. */
const status = (security: SecurityDetail) => (security.delisting ? 'Delisted' : security.active ? 'Active' : 'Inactive')

/** The Delisting: the day trading ended and what holders got; an unconfirmed outcome is marked assumed. */
function Delisting({ delisting }: { delisting: NonNullable<SecurityDetail['delisting']> }) {
  return (
    <section aria-label="Delisting">
      <p>Delisted {delisting.day}</p>
      <p>
        Outcome: <DelistingOutcome delisting={delisting} />
      </p>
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
        {(security) => (
          <header>
            <h1>{security.ticker ?? `Security ${security.security_id}`}</h1>
            <p>{security.name}</p>
            <p>
              {formatSecurityType(security.type)}
              {security.issuer ? <> · Issuer: {security.issuer}</> : null}
              {' · '}
              {status(security)}
            </p>
            {security.provisional ? (
              <p role="note">Provisional and unverified: this Security has not yet been matched to a Reference Record.</p>
            ) : null}
            {security.ticker_history.length > 0 ? (
              <section aria-label="Ticker History">
                <h2>Ticker History</h2>
                <ol>
                  {security.ticker_history.map((entry) => (
                    <li key={`${entry.ticker}-${entry.start}`}>
                      {entry.start ? `${entry.ticker} from ${entry.start}` : `${entry.ticker} (earliest known)`}
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
            {security.delisting ? <Delisting delisting={security.delisting} /> : null}
            {security.ticker ? <Link to={`/factors?ticker=${encodeURIComponent(security.ticker)}`}>Factor Exposures</Link> : null}
          </header>
        )}
      </QueryStatus>
      <PriceHistory securityId={id} />
      <CorporateActions securityId={id} />
      <SpendBadge surface="security" />
    </>
  )
}
