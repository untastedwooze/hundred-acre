import type { ReactNode } from 'react'
import { TimeSeriesChart } from '@/kit/charts'
import { DAY, START, denseWave, wave } from './samples'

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
]
