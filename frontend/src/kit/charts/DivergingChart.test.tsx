import { fireEvent, render, screen } from '@testing-library/react'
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

const chart = () => screen.getByRole('img', { name: 'Test' })

test('keyboard focus and arrow keys move a tooltip with the formatted value', () => {
  render(<DivergingChart label="Test" unit="number" data={data} />)
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.keyDown(chart(), { key: 'ArrowDown' })
  expect(screen.getByRole('tooltip').textContent).toContain('SMB')
  expect(screen.getByRole('tooltip').textContent).toContain('+0.40')
  fireEvent.keyDown(chart(), { key: 'ArrowDown' })
  expect(screen.getByRole('tooltip').textContent).toContain('−0.25')
  fireEvent.keyDown(chart(), { key: 'End' })
  expect(screen.getByRole('tooltip').textContent).toContain('RMW')
  fireEvent.keyDown(chart(), { key: 'ArrowUp' })
  expect(screen.getByRole('tooltip').textContent).toContain('HML')
  fireEvent.keyDown(chart(), { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('the chart is keyboard focusable', () => {
  render(<DivergingChart label="Test" unit="number" data={data} />)
  expect(chart().getAttribute('tabindex')).toBe('0')
})

test('hovering a row shows its tooltip and leaving clears it', () => {
  const { container } = render(<DivergingChart label="Test" unit="percent" data={data} />)
  const root = container.firstElementChild!
  // jsdom has no layout: rows are 28px tall after 8px padding, so y=45 is the second row.
  fireEvent.mouseMove(root, { clientY: 45 })
  expect(screen.getByRole('tooltip').textContent).toContain('−25.00%')
  fireEvent.mouseLeave(root)
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('touching a row shows its tooltip', () => {
  const { container } = render(<DivergingChart label="Test" unit="number" data={data} />)
  fireEvent.pointerDown(container.firstElementChild!, { pointerType: 'touch', clientY: 17 })
  expect(screen.getByRole('tooltip').textContent).toContain('SMB')
})

test('offers CSV and PNG export', () => {
  render(<DivergingChart label="Test" unit="number" data={data} />)
  const group = screen.getByRole('group', { name: 'Export Test' })
  expect(group.textContent).toContain('CSV')
  expect(group.textContent).toContain('PNG')
})
