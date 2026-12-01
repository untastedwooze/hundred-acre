import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import ThemeSwitcher from './ThemeSwitcher'
import { getThemeChoice } from './theme'

test('offers System, Light and Dark and remembers a manual choice', () => {
  render(<ThemeSwitcher />)
  const select = screen.getByLabelText('Theme') as HTMLSelectElement
  expect([...select.options].map((o) => o.text)).toEqual(['System', 'Light', 'Dark'])
  fireEvent.change(select, { target: { value: 'dark' } })
  expect(getThemeChoice()).toBe('dark')
  expect(localStorage.getItem('theme-choice')).toBe('dark')
})
