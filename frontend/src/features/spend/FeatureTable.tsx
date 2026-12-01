import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useFeatures } from './queries'
import { formatDollars } from '@/kit/format'
import QueryStatus from '@/kit/QueryStatus'

export default function FeatureTable() {
  const features = useFeatures()
  const [descending, setDescending] = useState(true)

  return (
    <QueryStatus query={features} loading="Loading Feature Spend..." unavailable="Feature breakdown unavailable">
      {(report) => {
        if (!report.github_available && report.features.length === 0) {
          return (
            <p>
              Feature breakdown unavailable: GitHub is unreachable ({formatDollars(report.unresolved_dollars)} of Spend is
              waiting to be attributed).
            </p>
          )
        }

        const sorted = [...report.features].sort((a, b) => (Number(a.dollars) - Number(b.dollars)) * (descending ? -1 : 1))
        return (
          <section>
            {!report.github_available && (
              <p>
                Feature breakdown incomplete: GitHub is unreachable ({formatDollars(report.unresolved_dollars)} of Spend is
                waiting to be attributed).
              </p>
            )}
            {report.unpriced_messages > 0 && <p>Warning: {report.unpriced_messages} unpriced messages are not included.</p>}
            <table>
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>State</th>
                  <th aria-sort={descending ? 'descending' : 'ascending'}>
                    <button onClick={() => setDescending(!descending)}>Spend {descending ? '▼' : '▲'}</button>
                  </th>
                  <th>Build</th>
                  <th>Maintenance</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((f) => (
                  <tr key={f.issue}>
                    <td>
                      <Link to={`/spend/features/${f.issue}`}>{`#${f.issue} ${f.title}`}</Link>
                    </td>
                    <td>{f.state}</td>
                    <td>{formatDollars(f.dollars)}</td>
                    <td>{formatDollars(f.build_dollars)}</td>
                    <td>{formatDollars(f.maintenance_dollars)}</td>
                  </tr>
                ))}
                {report.unpriced_messages > 0 && (
                  <tr>
                    <td>Unpriced usage</td>
                    <td></td>
                    <td>{report.unpriced_messages} messages not priced</td>
                    <td></td>
                    <td></td>
                  </tr>
                )}
                <tr>
                  <td>Overhead</td>
                  <td></td>
                  <td>{formatDollars(report.overhead_dollars)}</td>
                  <td></td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </section>
        )
      }}
    </QueryStatus>
  )
}
