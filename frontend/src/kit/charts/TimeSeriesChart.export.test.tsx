import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { TimeSeriesChart } from '@/kit/charts'

const DAY = 86_400_000
const series = [
  { id: 'a', label: 'Alpha', points: [{ time: 0, value: 10 }, { time: DAY, value: 20 }, { time: 2 * DAY, value: 15 }] },
  { id: 'b', label: 'Beta', points: [{ time: 0, value: 1 }, { time: 2 * DAY, value: 3 }] },
]

test('CSV export downloads the visible series', async () => {
  let blob: Blob | undefined
  Object.assign(URL, {
    createObjectURL: (b: Blob) => {
      blob = b
      return 'blob:x'
    },
    revokeObjectURL: () => {},
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  render(<TimeSeriesChart label="Cumulative Spend" unit="count" series={series} timeRange={[DAY, 2 * DAY]} />)
  fireEvent.click(screen.getByRole('button', { name: 'CSV' }))
  expect(click).toHaveBeenCalled()
  expect(await blob!.text()).toBe('Time,Alpha,Beta\r\n1970-01-02T00:00:00.000Z,20,\r\n1970-01-03T00:00:00.000Z,15,3\r\n')
  click.mockRestore()
})

test('CSV export leaves out series hidden by the legend', async () => {
  let blob: Blob | undefined
  Object.assign(URL, {
    createObjectURL: (b: Blob) => {
      blob = b
      return 'blob:x'
    },
    revokeObjectURL: () => {},
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  render(<TimeSeriesChart label="Cumulative Spend" unit="count" series={series} />)
  fireEvent.click(screen.getByRole('button', { name: 'Alpha' }))
  fireEvent.click(screen.getByRole('button', { name: 'CSV' }))
  expect((await blob!.text()).split('\r\n')[0]).toBe('Time,Beta')
  click.mockRestore()
})
