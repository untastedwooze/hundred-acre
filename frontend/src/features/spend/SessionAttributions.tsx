import { Table, type Column } from '@/kit/Table'
import { useState } from 'react'
import { useFeatures, useReattribute, useSessions } from './queries'
import QueryStatus from '@/kit/QueryStatus'

type Session = NonNullable<ReturnType<typeof useSessions>['data']>['sessions'][number]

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

  const columns: Column<Session>[] = [
    {
      id: 'session',
      header: 'Session',
      unit: 'text',
      pinned: true,
      width: '7rem',
      get: (s) => s.session_id,
    },
    {
      id: 'spend',
      header: 'Spend',
      unit: 'money',
      pinned: true,
      width: '6rem',
      get: (s) => s.dollars,
    },
    {
      id: 'last_seen',
      header: 'Last active',
      unit: 'date',
      get: (s) => s.last_seen,
    },
    {
      id: 'feature',
      header: 'Feature',
      unit: 'text',
      get: (s) => (s.target_issue === null ? 'Overhead' : `#${s.target_issue} ${s.target_title}`),
      cell: (s) => (
        <>
          {s.target_issue === null ? 'Overhead' : `#${s.target_issue} ${s.target_title}`}
          {s.low_confidence && <strong> (needs review)</strong>}
        </>
      ),
    },
    { id: 'source', header: 'Source', unit: 'text', get: (s) => s.source },
    {
      id: 'reattribute',
      header: 'Re-attribute',
      unit: 'text',
      sortable: false,
      get: () => '',
      cell: (s) => (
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
      ),
    },
  ]

  return (
    <section aria-labelledby="sessions-heading">
      <h2 id="sessions-heading">Sessions</h2>
      <label>
        <input type="checkbox" checked={needsReview} onChange={(e) => setNeedsReview(e.target.checked)} /> Needs review
        only
      </label>
      {failedSession && <p role="alert">Could not re-attribute session {failedSession}.</p>}
      <QueryStatus query={sessions} loading="Loading Sessions..." unavailable="Sessions unavailable">
        {(body) => {
          if (!body.github_available) return <p role="status">Sessions unavailable</p>
          if (body.sessions.length === 0)
            return <p>{needsReview ? 'Nothing needs review.' : 'No Sessions recorded yet.'}</p>
          return <Table name="Sessions" rows={body.sessions} columns={columns} getRowId={(s) => s.session_id} />
        }}
      </QueryStatus>
    </section>
  )
}
