import { expect, test } from 'vitest'
import { windowSeries } from './window'

const pts = [0, 10, 20, 30, 40].map((time) => ({ time, value: time / 10 }))

test('draws one point beyond each edge of the window so marks reach the plot edges', () => {
  const w = windowSeries(pts, 15, 25, 'linear')
  expect(w.inside.map((p) => p.time)).toEqual([20])
  expect(w.drawn.map((p) => p.time)).toEqual([10, 20, 30])
  // Fits the value axis to the line where it crosses the edges, not to the off-plot neighbours.
  expect(w.values.sort()).toEqual([1.5, 2, 2.5])
})

test('a step curve holds the earlier value at each edge', () => {
  expect(windowSeries(pts, 15, 25, 'step').values.sort()).toEqual([1, 2, 2])
})

test('without a window every point is inside and drawn', () => {
  const w = windowSeries(pts, -Infinity, Infinity, 'linear')
  expect(w.inside).toEqual(pts)
  expect(w.drawn).toEqual(pts)
  expect(w.values).toEqual([0, 1, 2, 3, 4])
})

test('a window past the data draws nothing beyond it', () => {
  const w = windowSeries(pts, 35, 50, 'linear')
  expect(w.drawn.map((p) => p.time)).toEqual([30, 40])
  expect(w.values.sort()).toEqual([3.5, 4])
})
