import ScrollRegion from '@/kit/layout/ScrollRegion'
import { useState } from 'react'
import { useFeatures, useReattribute, useSessions } from './queries'
import { formatMoney, formatDate } from '@/kit/formatters'
import QueryStatus from '@/kit/QueryStatus'

/** Sessions with their Attribution, a needs-review filter, and a re-attribute control per row. */
export default function SessionAttributions() {
  const [needsReview, setNeedsReview] = useState(false)
  const sessions = useSessions(needsReview)
  const features = useFeatures()
  const reattribute = useReattribute()
  const [failedSession, setFailedSession] = useState<string | null>(null)
  const options = features.data?.features ?? []

  function choose(sessionId: string, choice: string) {
    if (!choice) return
    setFailedSession(null)
    reattribute.mutate(
      { sessionId, targetIssue: choice === 'overhead' ? null : Number(choice) },
      { onError: () => setFailedSession(sessionId) },
    )
  }

  return (
    <section aria-labelledby="sessions-heading">
      <h2 id="sessions-heading">Sessions</h2>
      <label>
        <input type="checkbox" checked={needsReview} onChange={(e) => setNeedsReview(e.target.checked)} /> Needs review only
      </label>
      {failedSession && <p role="alert">Could not re-attribute session {failedSession}.</p>}
      <QueryStatus query={sessions} loading="Loading Sessions..." unavailable="Sessions unavailable">
        {(body) => {
          if (!body.github_available) return <p role="status">Sessions unavailable</p>
          if (body.sessions.length === 0) return <p>{needsReview ? 'Nothing needs review.' : 'No Sessions recorded yet.'}</p>
          return (
            <ScrollRegion label="Sessions">
<table>
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Last active</th>
                  <th>Spend</th>
                  <th>Feature</th>
                  <th>Source</th>
                  <th>Re-attribute</th>
                </tr>
              </thead>
              <tbody>
                {body.sessions.map((s) => (
                  <tr key={s.session_id}>
                    <td>{s.session_id}</td>
                    <td>
                      <time dateTime={s.last_seen}>{formatDate(s.last_seen)}</time>
                    </td>
                    <td>{formatMoney(s.dollars)}</td>
                    <td>
                      {s.target_issue === null ? 'Overhead' : `#${s.target_issue} ${s.target_title}`}
                      {s.low_confidence && <strong> (needs review)</strong>}
                    </td>
                    <td>{s.source}</td>
                    <td>
                      <select
                        aria-label={`Re-attribute ${s.session_id}`}
                        value=""
                        onChange={(e) => choose(s.session_id, e.target.value)}
                      >
                        <option value="">Choose...</option>
                        {options.map((o) => (
                          <option key={o.issue} value={o.issue}>{`#${o.issue} ${o.title}`}</option>
                        ))}
                        <option value="overhead">Overhead</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
</ScrollRegion>
          )
        }}
      </QueryStatus>
    </section>
  )
}
