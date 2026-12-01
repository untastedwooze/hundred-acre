import type { ReactNode } from 'react'
import { ChartGroup, DivergingChart, PriceChart, TimeSeriesChart } from '@/kit/charts'
import { Table, pivot, weightedMean, type Column } from '@/kit/Table'
import { DAY, START, denseWave, priceBars, wave } from './samples'

type SampleRow = {
  id: string
  name: string
  money: string
  percent: number
  bps: number
  count: number
  date: string
  ticker: string
}

const sampleRows: SampleRow[] = [
  { id: '1', name: 'Alpha Holdings', money: '12345.67', percent: 0.1234, bps: 25, count: 1200, date: '2026-01-15', ticker: 'AAPL' },
  { id: '2', name: 'Beta Partners', money: '-980.5', percent: -0.0456, bps: -12.5, count: 45, date: '2026-02-03', ticker: 'MSFT' },
  { id: '3', name: 'Gamma Fund', money: '250000', percent: 0.0089, bps: 0, count: 98765, date: '2026-03-21', ticker: 'BRK.B' },
]

const sampleColumns: Column<SampleRow>[] = [
  { id: 'name', header: 'Text', unit: 'text', get: (r) => r.name, pinned: true, width: '9rem' },
  { id: 'money', header: 'Money', unit: 'money', get: (r) => r.money },
  { id: 'percent', header: 'Percent', unit: 'percent', get: (r) => r.percent },
  { id: 'bps', header: 'Bps', unit: 'bps', get: (r) => r.bps },
  { id: 'count', header: 'Count', unit: 'count', get: (r) => r.count },
  { id: 'date', header: 'Date', unit: 'date', get: (r) => r.date },
  { id: 'ticker', header: 'Ticker', unit: 'ticker', get: (r) => r.ticker },
]

const TICKERS = ['AAPL', 'MSFT', 'BRK.B', 'NVDA', 'KO']
/** Deterministic thousands of rows, so the virtualized table is stable in snapshots. */
const largeRows: SampleRow[] = Array.from({ length: 5000 }, (_, i) => ({
  id: String(i),
  name: `Holding ${String(i + 1).padStart(4, '0')}`,
  money: String(((i * 7919) % 100000) / 100 - 200),
  percent: (((i * 31) % 2000) - 1000) / 10000,
  bps: ((i * 13) % 200) - 100,
  count: (i * 17) % 100000,
  date: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
  ticker: TICKERS[i % TICKERS.length],
}))

const FACTORS = ['Mkt-RF', 'SMB', 'HML', 'RMW', 'CMA', 'UMD']
const MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']
/** Deterministic factor returns, one record per factor and month. */
const factorMonths = FACTORS.flatMap((f, fi) =>
  MONTHS.map((m, mi) => ({ factor: f, month: m, ret: (((fi * 7 + mi * 5) % 13) - 6) / 400 })),
)
const factorPivot = pivot(factorMonths, {
  row: (d) => d.factor,
  rowHeader: 'Factor',
  column: (d) => d.month,
  value: (d) => d.ret,
  unit: 'percent',
})

type Holding = { id: string; sector: string; name: string; value: number; weight: number; yld: number }
const SECTORS = ['Technology', 'Energy', 'Utilities']
const holdings: Holding[] = Array.from({ length: 9 }, (_, i) => ({
  id: String(i),
  sector: SECTORS[i % 3],
  name: `Holding ${i + 1}`,
  value: 1000 * (i + 1) + 250,
  weight: i + 1,
  yld: (i % 4) / 100 + 0.01,
}))
const holdingColumns: Column<Holding>[] = [
  { id: 'sector', header: 'Sector', unit: 'text', get: (r) => r.sector, pinned: true, width: '10rem' },
  { id: 'name', header: 'Name', unit: 'text', get: (r) => r.name },
  { id: 'value', header: 'Value', unit: 'money', get: (r) => r.value, aggregate: 'sum' },
  { id: 'yld', header: 'Weighted yield', unit: 'percent', get: (r) => r.yld, aggregate: weightedMean((r: Holding) => r.yld, (r: Holding) => r.weight) },
]

export type GallerySection = { id: string; title: string; render: () => ReactNode }

/**
 * The gallery's catalog. To show a new chart form or primitive, append a section here: it appears on
 * /gallery and in every Playwright snapshot (one per theme and width) automatically.
 */
export const sections: GallerySection[] = [
  {
    id: 'timeseries',
    title: 'TimeSeriesChart',
    render: () => (
      <>
        <h3>Categorical lines</h3>
        <TimeSeriesChart
          label="Sample categorical lines"
          unit="money"
          series={[
            wave('a', 'Alpha', 100, 20, 0),
            wave('b', 'Beta', 120, 15, 1),
            wave('c', 'Gamma', 80, 25, 2),
            wave('d', 'Delta', 140, 10, 3),
          ]}
        />
        <h3>Semantic tones, area and markers</h3>
        <TimeSeriesChart
          label="Sample tones with markers"
          unit="percent"
          zeroBaseline={false}
          series={[
            wave('g', 'Gain', 5, 2, 0, 40, { tone: 'gain', mark: 'area' }),
            wave('l', 'Loss', 2, 1.5, 2, 40, { tone: 'loss' }),
            wave('n', 'Neutral', 3.5, 1, 4, 40, { tone: 'neutral' }),
          ]}
          markers={[
            { id: 'm1', time: START + 10 * DAY, label: 'Rebalance' },
            { id: 'm2', time: START + 28 * DAY, label: 'Earnings' },
          ]}
        />
        <h3>Step curve</h3>
        <TimeSeriesChart
          label="Sample step curve"
          unit="count"
          series={[wave('s', 'Holdings', 10, 4, 0, 20, { curve: 'step', tone: 'accent' })]}
        />
        <h3>Dense series (canvas marks)</h3>
        <TimeSeriesChart
          label="Sample dense canvas"
          unit="money"
          zeroBaseline={false}
          series={[denseWave('p', 'Price', 100, 30000, { tone: 'accent', mark: 'area' }), denseWave('q', 'Benchmark', 90, 30000)]}
        />
      </>
    ),
  },
  {
    id: 'price',
    title: 'PriceChart',
    render: () => (
      <>
        <h3>Close line, volume and range presets (default 1Y, a gap day)</h3>
        <PriceChart label="Sample price chart" bars={priceBars(900, 100, ['2025-07-04'])} gaps={['2025-07-04']} />
        <h3>Dense history (canvas marks)</h3>
        <PriceChart label="Sample price dense canvas" bars={priceBars(10000, 50)} defaultRange="Max" />
        <h3>No Bars</h3>
        <PriceChart label="Sample price empty" bars={[]} />
      </>
    ),
  },
  {
    id: 'linked',
    title: 'Linked charts',
    render: () => (
      <ChartGroup>
        <p>Charts in a ChartGroup that opt in with linked share their crosshair and time range.</p>
        <TimeSeriesChart
          label="Linked chart A"
          unit="money"
          linked
          series={[wave('la', 'Alpha', 100, 20, 0), wave('lb', 'Beta', 120, 15, 1)]}
        />
        <TimeSeriesChart
          label="Linked chart B"
          unit="percent"
          linked
          zeroBaseline={false}
          series={[wave('lg', 'Gain', 5, 2, 0, 40, { tone: 'gain', mark: 'area' })]}
        />
        <TimeSeriesChart
          label="Unlinked chart"
          unit="count"
          series={[wave('ls', 'Holdings', 10, 4, 0, 40, { tone: 'accent' })]}
        />
      </ChartGroup>
    ),
  },
  {
    id: 'diverging',
    title: 'DivergingChart',
    render: () => (
      <>
        <h3>Signed exposures</h3>
        <DivergingChart
          label="Sample diverging exposures"
          unit="number"
          data={[
            { id: 'mkt', label: 'Mkt-RF', value: 1.12 },
            { id: 'smb', label: 'SMB', value: 0.34 },
            { id: 'hml', label: 'HML', value: -0.58 },
            { id: 'rmw', label: 'RMW', value: 0.07 },
            { id: 'cma', label: 'CMA', value: -0.21 },
            { id: 'umd', label: 'UMD', value: 0 },
          ]}
        />
        <h3>Percent with custom tones</h3>
        <DivergingChart
          label="Sample diverging percents"
          unit="percent"
          tone={{ positive: 'accent', negative: 'warning' }}
          data={[
            { id: 'a', label: 'Technology', value: 0.042 },
            { id: 'b', label: 'Energy', value: -0.031 },
            { id: 'c', label: 'Utilities', value: -0.008 },
          ]}
        />
      </>
    ),
  },
  {
    id: 'table',
    title: 'Table',
    render: () => (
      <>
        <Table
          name="Sample table"
          rows={sampleRows}
          columns={sampleColumns}
          getRowId={(r) => r.id}
          defaultSort={{ id: 'money', desc: true }}
        />
        <h3>Thousands of rows (virtualized)</h3>
        <Table name="Sample large table" rows={largeRows} columns={sampleColumns} getRowId={(r) => r.id} />
        <h3>Grouped with subtotals</h3>
        <Table name="Sample grouped table" rows={holdings} columns={holdingColumns} getRowId={(r) => r.id} groupBy="sector" />
        <h3>Factors × months pivot</h3>
        <Table name="Sample factor pivot" rows={factorPivot.rows} columns={factorPivot.columns} getRowId={factorPivot.getRowId} />
      </>
    ),
  },
]
