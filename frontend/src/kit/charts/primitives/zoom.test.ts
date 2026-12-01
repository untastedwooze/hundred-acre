import { describe, expect, it } from 'vitest'
import { clampRange, panRange, zoomRange } from './zoom'

const full = [0, 1000] as const

describe('zoom ranges', () => {
  it('zooms in around the anchor, keeping it fixed in the view', () => {
    // anchor at 25% of the view stays at 25%
    expect(zoomRange([0, 1000], 0.5, 0.25, full)).toEqual([125, 625])
  })
  it('zooms out and clamps to the full extent', () => {
    expect(zoomRange([100, 200], 100, 0.5, full)).toEqual([0, 1000])
  })
  it('pans by a fraction of the span and stops at the edge', () => {
    expect(panRange([100, 300], 0.5, full)).toEqual([200, 400])
    expect(panRange([800, 1000], 0.5, full)).toEqual([800, 1000])
  })
  it('clamps a selection to the data and refuses a collapsed one', () => {
    expect(clampRange([-50, 400], full)).toEqual([0, 400])
    expect(clampRange([500, 500], full)).toBeNull()
  })
})
