import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { DivergingChart } from '@/kit/charts'

const data = [
  { id: 'smb', label: 'SMB', value: 0.4 },
  { id: 'hml', label: 'HML', value: -0.25 },
  { id: 'rmw', label: 'RMW', value: 0 },
]

test('draws one bar per datum and a visible zero line', () => {
  const { container } = render(<DivergingChart label="Test" unit="number" data={data} />)
  expect(container.querySelectorAll('[data-bar]')).toHaveLength(3)
  expect(container.querySelector('[data-zero-line]')).not.toBeNull()
})

test('sign shows by tone and by +/- in the value label', () => {
  const { container } = render(<DivergingChart label="Test" unit="number" data={data} />)
  const bar = (id: string) => container.querySelector(`[data-bar="${id}"]`)!
  expect(bar('smb').getAttribute('fill')).toBe('var(--tone-gain)')
  expect(bar('hml').getAttribute('fill')).toBe('var(--tone-loss)')
  expect(bar('rmw').getAttribute('fill')).toBe('var(--tone-neutral)')
  expect(screen.getByText('+0.40')).toBeTruthy()
  expect(screen.getByText('−0.25')).toBeTruthy()
  expect(screen.getByText('0.00')).toBeTruthy()
})

test('negative bars extend left of the zero line and positive bars right', () => {
  const { container } = render(<DivergingChart label="Test" unit="number" data={data} />)
  const zero = Number(container.querySelector('[data-zero-line]')!.getAttribute('x1'))
  const smb = container.querySelector('[data-bar="smb"]')!
  const hml = container.querySelector('[data-bar="hml"]')!
  expect(Number(smb.getAttribute('x'))).toBeCloseTo(zero)
  expect(Number(hml.getAttribute('x')) + Number(hml.getAttribute('width'))).toBeCloseTo(zero)
})

test('tones can be overridden and values follow the unit', () => {
  const { container } = render(
    <DivergingChart label="Test" unit="percent" data={data} tone={{ positive: 'accent', negative: 'warning' }} />,
  )
  expect(container.querySelector('[data-bar="smb"]')!.getAttribute('fill')).toBe('var(--tone-accent)')
  expect(container.querySelector('[data-bar="hml"]')!.getAttribute('fill')).toBe('var(--tone-warning)')
  expect(screen.getByText('+40.00%')).toBeTruthy()
})

test('is an image with an accessible name', () => {
  render(<DivergingChart label="Exposure" unit="number" data={data} />)
  expect(screen.getByRole('img', { name: 'Exposure' })).toBeTruthy()
})

test('empty data still renders the zero line', () => {
  const { container } = render(<DivergingChart label="Empty" unit="number" data={[]} />)
  expect(container.querySelector('[data-zero-line]')).not.toBeNull()
})
