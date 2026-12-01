import { Link, useParams } from 'react-router-dom'
import { ApiError } from '@/kit/api/client'
import QueryStatus from '@/kit/QueryStatus'
import SpendBadge from '@/kit/SpendBadge'
import CorporateActions from './CorporateActions'
import { useSecurity } from './queries'

const label = (type: string | null) => (type ? type.replace(/_/g, ' ') : 'unknown type')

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
            {s.provisional ? <p role="note">Provisional: not yet matched to a Reference Record.</p> : null}
            {s.ticker ? <Link to={`/factors?ticker=${encodeURIComponent(s.ticker)}`}>Factor Exposures</Link> : null}
          </header>
        )}
      </QueryStatus>
      <CorporateActions securityId={id} />
      <SpendBadge surface="security" />
    </>
  )
}
