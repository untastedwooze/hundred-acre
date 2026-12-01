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

export const SYSTEM_CHOICE = 'system'

export type ThemeChoice = { id: string; label: string }

/** What the switcher offers: System, then every registered theme. */
export function themeChoices(list: Theme[] = themes): ThemeChoice[] {
  return [{ id: SYSTEM_CHOICE, label: 'System' }, ...list.map((t) => ({ id: t.id, label: t.label }))]
}

/** The theme for a choice id; System (or an unknown id) follows the OS colour scheme. */
export function resolveChoice(choice: string, prefersDark: boolean): Theme {
  return themes.find((t) => t.id === choice) ?? themeForScheme(prefersDark)
}
