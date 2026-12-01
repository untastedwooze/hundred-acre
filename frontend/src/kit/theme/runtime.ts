import { interpolate } from './color'
import { themeForScheme } from './registry'
import type { Theme } from './tokens'

const DIVERGING_STEPS = 7

/** Diverging ramp derived from the loss, neutral and gain tones. */
export function divergingRamp(theme: Theme, steps = DIVERGING_STEPS): string[] {
  const stops = [theme.tone.loss, theme.tone.neutral, theme.tone.gain]
  return Array.from({ length: steps }, (_, i) => interpolate(stops, steps === 1 ? 0.5 : i / (steps - 1)))
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())

function flatten(prefix: string, value: unknown, out: Record<string, string>): void {
  if (typeof value === 'string') out[`--${prefix}`] = value
  else if (Array.isArray(value)) value.forEach((v, i) => flatten(`${prefix}-${i + 1}`, v, out))
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) flatten(`${prefix}-${kebab(k)}`, v, out)
  }
}

/** Every token of the theme as a CSS custom property (name to value). */
export function themeToCssVars(theme: Theme, opts: { reducedMotion: boolean }): Record<string, string> {
  const vars: Record<string, string> = {}
  const { id: _id, label: _label, scheme: _scheme, rowDensity, motionDuration, ...tokens } = theme
  for (const [k, v] of Object.entries(tokens)) flatten(kebab(k), v, vars)
  vars['--row-density'] = rowDensity
  vars['--motion-duration'] = opts.reducedMotion ? '0ms' : motionDuration
  divergingRamp(theme).forEach((c, i) => (vars[`--diverging-${i + 1}`] = c))
  return vars
}

export type ThemeSync = {
  /** The active theme, readable from JS (e.g. canvas rendering). */
  getTheme(): Theme
  /** Whether reduced motion is in effect. */
  getReducedMotion(): boolean
  subscribe(listener: () => void): () => void
  stop(): void
}

const DARK = '(prefers-color-scheme: dark)'
const REDUCED = '(prefers-reduced-motion: reduce)'

/**
 * Applies the theme matching the OS colour scheme to `root` as CSS custom properties
 * and keeps it in sync as the OS preference changes.
 */
export function startThemeSync(root: HTMLElement, matchMedia: (q: string) => MediaQueryList): ThemeSync {
  const darkQuery = matchMedia(DARK)
  const reducedQuery = matchMedia(REDUCED)
  const listeners = new Set<() => void>()
  let theme = themeForScheme(darkQuery.matches)
  let reducedMotion = reducedQuery.matches

  const apply = () => {
    for (const [name, value] of Object.entries(themeToCssVars(theme, { reducedMotion }))) {
      root.style.setProperty(name, value)
    }
    root.style.colorScheme = theme.scheme
  }
  const onChange = () => {
    theme = themeForScheme(darkQuery.matches)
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
