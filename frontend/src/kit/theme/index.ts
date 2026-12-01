import { useSyncExternalStore } from 'react'
import { loadChoice, saveChoice } from './choice'
import { themeForScheme } from './registry'
import { startThemeSync, type ThemeSync } from './runtime'
import type { Theme } from './tokens'

export type { Theme } from './tokens'
export { themes, themeChoices } from './registry'
export { divergingRamp } from './runtime'

let sync: ThemeSync | undefined

/** Applies the OS-matching theme to the document root as CSS custom properties. Call once at startup. */
export function installTheme(root: HTMLElement = document.documentElement): void {
  sync?.stop()
  sync = startThemeSync(root, (q) => window.matchMedia(q), loadChoice())
}

/** The active theme as a plain object, for canvas rendering and other non-CSS consumers. */
export function getActiveTheme(): Theme {
  return sync?.getTheme() ?? themeForScheme(false)
}

let choice: string | undefined
const choiceListeners = new Set<() => void>()

/** The current switcher choice id ('system' or a theme id). */
export function getThemeChoice(): string {
  return (choice ??= loadChoice())
}

/** Switches theme, remembers the choice in this browser, and re-renders subscribers. */
export function setThemeChoice(next: string): void {
  choice = next
  saveChoice(next)
  sync?.setChoice(next)
  choiceListeners.forEach((l) => l())
}

export function useThemeChoice(): string {
  return useSyncExternalStore((cb) => {
    choiceListeners.add(cb)
    return () => choiceListeners.delete(cb)
  }, getThemeChoice)
}

/** Re-renders when the active theme changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => sync?.subscribe(cb) ?? (() => {}),
    getActiveTheme,
  )
}
