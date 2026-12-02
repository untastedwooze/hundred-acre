import { useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChartGroup } from '@/kit/charts'
import SpendBadge from '@/kit/SpendBadge'
import { useFactorExposures, type Model } from './queries'
import { AlphaChart, FactorExposureChart, LatestExposuresChart, RSquaredChart } from './RollingCharts'

const MODELS: Model[] = ['ff6', 'ff3', 'capm']

/** Rolling Factor Exposures of one Security: each coefficient, alpha (daily) and R² over time. */
export default function FactorExposuresPage() {
  const [params, setParams] = useSearchParams()
  const ticker = params.get('ticker')?.trim().toUpperCase() || null
  const [input, setInput] = useState(ticker ?? '')
  // Back/forward changes the URL's ticker: the input follows it.
  const [seen, setSeen] = useState(ticker)
  if (seen !== ticker) {
    setSeen(ticker)
    setInput(ticker ?? '')
  }
  const [model, setModel] = useState<Model>('ff6')
  const query = useFactorExposures(ticker, model)

  function submit(e: FormEvent) {
    e.preventDefault()
    const t = input.trim().toUpperCase()
    if (!t) return
    setParams({ ticker: t })
  }

  const data = query.data ?? null
  const latest = data?.series.at(-1)
  const factors = data?.series[0]?.betas.map((b) => b.factor) ?? []

  return (
    <>
      <h1>Factor Exposures</h1>
      <SpendBadge surface="factor-exposures" />
      <form onSubmit={submit}>
        <label>
          Ticker <input value={input} onChange={(e) => setInput(e.target.value)} />
        </label>
        <button type="submit">Show</button>
        <fieldset>
          <legend>Model</legend>
          {MODELS.map((m) => (
            <label key={m}>
              <input type="radio" name="model" checked={model === m} onChange={() => setModel(m)} /> {m === 'capm' ? 'CAPM' : m.toUpperCase()}
            </label>
          ))}
        </fieldset>
      </form>
      {query.isFetching && <p>Loading…</p>}
      {query.isError &&<p>Could not load Factor Exposures.</p>}
      {data?.vintage && (
        <p>
          Factor Return vintage {data.vintage.vintage}, through {data.vintage.through_date}
        </p>
      )}
      {data && data.series.length === 0 && <p>{data.message}</p>}
      {latest && <LatestExposuresChart windowEnd={latest.window_end} exposures={latest.betas.map((b) => ({ factor: b.factor, value: b.value }))} />}
      {data && data.series.length > 0 && (
        <ChartGroup>
        <section className="columns">
          {factors.map((f, i) => (
            <FactorExposureChart
              key={f}
              factor={f}
              points={data.series.map((p) => ({ date: p.window_end, value: p.betas[i].value }))}
            />
          ))}
          <AlphaChart points={data.series.map((p) => ({ date: p.window_end, value: p.alpha }))} />
          <RSquaredChart points={data.series.map((p) => ({ date: p.window_end, value: p.r_squared }))} />
        </section>
        </ChartGroup>
      )}
      {data && <p>{data.attribution}</p>}
    </>
  )
}
