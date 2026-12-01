import { useSyncExternalStore } from 'react'
import { themeForScheme } from './registry'
import { startThemeSync, type ThemeSync } from './runtime'
import type { Theme } from './tokens'

export type { Theme } from './tokens'
export { themes } from './registry'
export { divergingRamp } from './runtime'

let sync: ThemeSync | undefined

/** Applies the OS-matching theme to the document root as CSS custom properties. Call once at startup. */
export function installTheme(root: HTMLElement = document.documentElement): void {
  sync?.stop()
  sync = startThemeSync(root, (q) => window.matchMedia(q))
}

/** The active theme as a plain object, for canvas rendering and other non-CSS consumers. */
export function getActiveTheme(): Theme {
  return sync?.getTheme() ?? themeForScheme(false)
}

/** Re-renders when the active theme changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => sync?.subscribe(cb) ?? (() => {}),
    getActiveTheme,
  )
}
