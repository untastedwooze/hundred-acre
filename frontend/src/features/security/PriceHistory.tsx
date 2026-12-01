import { useState } from 'react'
import { PriceChart } from '@/kit/charts'
import QueryStatus from '@/kit/QueryStatus'
import { useDailyBars, type PriceBasis } from './queries'

const BASES: { value: PriceBasis; label: string }[] = [
  { value: 'split', label: 'Split-adjusted' },
  { value: 'total_return', label: 'Total return' },
  { value: 'unadjusted', label: 'Unadjusted' },
]

/** The Security's price chart (close line, volume, range presets) with a Price Basis toggle. */
export default function PriceHistory({ securityId }: { securityId: number }) {
  const [basis, setBasis] = useState<PriceBasis>('split')
  const query = useDailyBars(securityId, basis)
  return (
    <section aria-label="Price history">
      <fieldset>
        <legend>Price Basis</legend>
        {BASES.map((b) => (
          <label key={b.value}>
            <input type="radio" name="price-basis" checked={basis === b.value} onChange={() => setBasis(b.value)} /> {b.label}
          </label>
        ))}
      </fieldset>
      <QueryStatus query={query} loading="Loading price history…" unavailable="Price history unavailable.">
        {({ bars, gaps }) =>
          bars.length === 0 ? <p>No Daily Bars yet</p> : <PriceChart label="Price history" bars={bars} gaps={gaps} />
        }
      </QueryStatus>
    </section>
  )
}
