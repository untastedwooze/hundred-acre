import { expect, test } from 'vitest'
import { nearestPoint } from '@/kit/charts'

const pts = [
  { time: 10, value: 1 },
  { time: 20, value: 2 },
  { time: 40, value: 3 },
]

test('finds the point closest in time', () => {
  expect(nearestPoint(pts, 12)).toBe(pts[0])
  expect(nearestPoint(pts, 18)).toBe(pts[1])
  expect(nearestPoint(pts, 31)).toBe(pts[2])
})

test('clamps beyond either end', () => {
  expect(nearestPoint(pts, -100)).toBe(pts[0])
  expect(nearestPoint(pts, 1000)).toBe(pts[2])
})

test('a tie goes to the earlier point', () => {
  expect(nearestPoint(pts, 15)).toBe(pts[0])
})

test('an empty series has no nearest point', () => {
  expect(nearestPoint([], 5)).toBeUndefined()
})
