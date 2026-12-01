import { interpolate } from './color.ts'
import type { Theme } from './tokens.ts'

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

