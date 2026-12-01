import { resolveChoice, SYSTEM_CHOICE } from './registry.ts'
import { themeToCssVars } from './cssvars.ts'
import type { Theme } from './tokens.ts'
export { divergingRamp, themeToCssVars } from './cssvars.ts'
export type ThemeSync = {
  /** The active theme, readable from JS (e.g. canvas rendering). */
  getTheme(): Theme
  /** Whether reduced motion is in effect. */
  getReducedMotion(): boolean
  /** Switches to a theme id, or 'system' to follow the OS. */
  setChoice(choice: string): void
  subscribe(listener: () => void): () => void
  stop(): void
}

const DARK = '(prefers-color-scheme: dark)'
const REDUCED = '(prefers-reduced-motion: reduce)'

/**
 * Applies the theme matching the OS colour scheme to `root` as CSS custom properties
 * and keeps it in sync as the OS preference changes.
 */
export function startThemeSync(root: HTMLElement, matchMedia: (q: string) => MediaQueryList, initialChoice: string = SYSTEM_CHOICE): ThemeSync {
  const darkQuery = matchMedia(DARK)
  const reducedQuery = matchMedia(REDUCED)
  const listeners = new Set<() => void>()
  let choice = initialChoice
  let theme = resolveChoice(choice, darkQuery.matches)
  let reducedMotion = reducedQuery.matches

  const apply = () => {
    for (const [name, value] of Object.entries(themeToCssVars(theme, { reducedMotion }))) {
      root.style.setProperty(name, value)
    }
    root.style.colorScheme = theme.scheme
  }
  const onChange = () => {
    theme = resolveChoice(choice, darkQuery.matches)
    reducedMotion = reducedQuery.matches
    apply()
    listeners.forEach((l) => l())
  }

  apply()
  darkQuery.addEventListener('change', onChange)
  reducedQuery.addEventListener('change', onChange)

  return {
    getTheme: () => theme,
    getReducedMotion: () => reducedMotion,
    setChoice(next) {
      choice = next
      onChange()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    stop() {
      darkQuery.removeEventListener('change', onChange)
      reducedQuery.removeEventListener('change', onChange)
    },
  }
}
