import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import ScrollRegion from './ScrollRegion'

test('wraps wide content in a labelled, keyboard-focusable scroll container', () => {
  render(
    <ScrollRegion label="Features">
      <table />
    </ScrollRegion>,
  )
  const region = screen.getByRole('group', { name: 'Features' })
  expect(region.tabIndex).toBe(0)
  expect(region.querySelector('table')).not.toBeNull()
})
