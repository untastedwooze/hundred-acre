import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatMoney } from '@/kit/formatters'
import { Table, type Column } from '@/kit/Table'

type Feature = {
  issue: number
  title: string
  state: string
  dollars: string
  build_dollars: string
  maintenance_dollars: string
  sessions: number
  low_confidence_sessions: number
}
type Report = {
  github_available: boolean
  features: Feature[]
  overhead_dollars: string
  unresolved_dollars: string
  unpriced_messages: number
}
type State = { status: 'loading' } | { status: 'unavailable' } | { status: 'ok'; report: Report }

const columns: Column<Feature>[] = [
  {
    id: 'feature',
    header: 'Feature',
    unit: 'text',
    get: (f) => `#${f.issue} ${f.title}`,
    cell: (f) => <Link to={`/spend/features/${f.issue}`}>{`#${f.issue} ${f.title}`}</Link>,
  },
  { id: 'state', header: 'State', unit: 'text', get: (f) => f.state },
  { id: 'spend', header: 'Spend', unit: 'money', get: (f) => f.dollars },
  { id: 'build', header: 'Build', unit: 'money', get: (f) => f.build_dollars },
  { id: 'maintenance', header: 'Maintenance', unit: 'money', get: (f) => f.maintenance_dollars },
]

export default function FeatureTable() {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    fetch('/api/spend/features')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('bad response'))))
      .then((report: Report) => setState({ status: 'ok', report }))
      .catch(() => setState({ status: 'unavailable' }))
  }, [])

  if (state.status === 'loading') return <p>Loading Feature Spend...</p>
  if (state.status === 'unavailable') return <p>Feature breakdown unavailable</p>

  const { report } = state
  if (!report.github_available && report.features.length === 0) {
    return (
      <p>
        Feature breakdown unavailable: GitHub is unreachable ({formatMoney(report.unresolved_dollars)} of Spend is waiting to be
        attributed).
      </p>
    )
  }

  return (
    <section>
      {!report.github_available && (
        <p>
          Feature breakdown incomplete: GitHub is unreachable ({formatMoney(report.unresolved_dollars)} of Spend is waiting to be
          attributed).
        </p>
      )}
      {report.unpriced_messages > 0 && <p>Warning: {report.unpriced_messages} unpriced messages are not included.</p>}
      <Table
        name="Spend by Feature"
        rows={report.features}
        getRowId={(f) => String(f.issue)}
        columns={columns}
        defaultSort={{ id: 'spend', desc: true }}
        footerRows={[
          ...(report.unpriced_messages > 0
            ? [{ feature: 'Unpriced usage', spend: `${report.unpriced_messages} messages not priced` }]
            : []),
          { feature: 'Overhead', spend: formatMoney(report.overhead_dollars) },
        ]}
      />
    </section>
  )
}
