import { Link } from 'react-router-dom'
import { useFeatures } from './queries'
import { formatMoney } from '@/kit/formatters'
import QueryStatus from '@/kit/QueryStatus'
import { Table, type Column } from '@/kit/Table'

type Feature = NonNullable<ReturnType<typeof useFeatures>['data']>['features'][number]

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
  const features = useFeatures()

  return (
    <QueryStatus query={features} loading="Loading Feature Spend..." unavailable="Feature breakdown unavailable">
      {(report) => {
        if (!report.github_available && report.features.length === 0) {
          return (
            <p>
              Feature breakdown unavailable: GitHub is unreachable ({formatMoney(report.unresolved_dollars)} of Spend is
              waiting to be attributed).
            </p>
          )
        }

        return (
          <section>
            {!report.github_available && (
              <p>
                Feature breakdown incomplete: GitHub is unreachable ({formatMoney(report.unresolved_dollars)} of Spend is
                waiting to be attributed).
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
      }}
    </QueryStatus>
  )
}
