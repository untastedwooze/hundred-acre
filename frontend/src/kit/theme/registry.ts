import { dark } from './themes/dark.ts'
import { light } from './themes/light.ts'
import type { Theme } from './tokens.ts'

/** Every registered theme. Adding a theme means adding it here; validation and the switcher read this list. */
export const themes: Theme[] = [light, dark]

/** System mode: the first registered theme matching the OS colour scheme. */
export function themeForScheme(prefersDark: boolean): Theme {
  const scheme = prefersDark ? 'dark' : 'light'
  return themes.find((t) => t.scheme === scheme) ?? themes[0]
}
