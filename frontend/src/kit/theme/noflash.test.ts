import { afterEach, expect, it } from 'vitest'
import { noFlashScript } from './noflash'
import { dark } from './themes/dark'
import { light } from './themes/light'

afterEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('style')
})

const run = () => new Function(noFlashScript())()
const bg = () => document.documentElement.style.getPropertyValue('--surface-bg')

it('applies the stored choice before the app loads', () => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as typeof window.matchMedia
  localStorage.setItem('theme-choice', 'dark')
  run()
  expect(bg()).toBe(dark.surface.bg)
})

it('falls back to the OS scheme without a stored choice', () => {
  window.matchMedia = ((q: string) => ({ matches: q.includes('dark') })) as typeof window.matchMedia
  run()
  expect(bg()).toBe(dark.surface.bg)
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as typeof window.matchMedia
  localStorage.setItem('theme-choice', 'system')
  run()
  expect(bg()).toBe(light.surface.bg)
})

it('zeroes the motion duration before first paint under reduced motion', () => {
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as typeof window.matchMedia
  run()
  expect(document.documentElement.style.getPropertyValue('--motion-duration')).toBe('0ms')
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as typeof window.matchMedia
  run()
  expect(document.documentElement.style.getPropertyValue('--motion-duration')).toBe(light.motionDuration)
})
