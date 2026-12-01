import ScrollRegion from '@/kit/layout/ScrollRegion'
import { Link, useParams } from 'react-router-dom'
import { useFeatureDetail } from './queries'
import { ApiError } from '@/kit/api/client'
import { formatMoney, formatDate } from '@/kit/formatters'
import QueryStatus from '@/kit/QueryStatus'

function Breakdown({ id, title, headers, rows }: { id: string; title: string; headers: string[]; rows: string[][] }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ScrollRegion label={title}>
<table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells) => (
            <tr key={cells[0]}>
              {cells.map((c, i) => (
                <td key={i}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
</ScrollRegion>
    </section>
  )
}

/** A Feature's Spend broken down by Stage, sub-issue, model and Session. */
export default function FeatureDetailPage() {
  const { issue } = useParams()
  const query = useFeatureDetail(Number(issue))

  const back = <Link to="/spend">Back to Spend</Link>
  const notFound = query.error instanceof ApiError && query.error.status === 404
  return (
    <QueryStatus
      query={query}
      loading="Loading Feature Spend..."
      unavailable={
        <>
          {notFound ? 'Feature not found' : 'Feature breakdown unavailable'} {back}
        </>
      }
    >
      {(d) => {
        if (!d.github_available) return <><p>Feature breakdown unavailable: GitHub is unreachable.</p>{back}</>
        return (
          <>
            {back}
            <h1>{`#${d.issue} ${d.title}`}</h1>
            <p>
              <strong>{formatMoney(d.dollars)}</strong> ({d.state})
            </p>
            <p>
              Build: {formatMoney(d.build_dollars)} | Maintenance: {formatMoney(d.maintenance_dollars)}
            </p>
            {d.unpriced_messages > 0 && <p role="alert">Warning: {d.unpriced_messages} unpriced messages are not included.</p>}
            <Breakdown
              id="by-stage"
              title="By Stage"
              headers={['Stage', 'Spend']}
              rows={d.by_stage.map((s) => [s.stage, formatMoney(s.dollars)])}
            />
            <Breakdown
              id="by-sub-issue"
              title="By sub-issue"
              headers={['Issue', 'Spend']}
              rows={d.by_sub_issue.map((s) => [`#${s.issue} ${s.title}`, formatMoney(s.dollars)])}
            />
            <Breakdown
              id="by-model"
              title="By model"
              headers={['Model', 'Spend']}
              rows={d.by_model.map((m) => [m.model, formatMoney(m.dollars)])}
            />
            <Breakdown
              id="by-session"
              title="By Session"
              headers={['Session', 'Stage', 'Sub-issue', 'Started', 'Spend']}
              rows={d.by_session.map((s) => [s.session_id, s.stage, `#${s.sub_issue}`, formatDate(s.first_seen), formatMoney(s.dollars)])}
            />
          </>
        )
      }}
    </QueryStatus>
  )
}
