import { colorDistance, contrastRatio } from './color.ts'
import type { Theme } from './tokens.ts'

/** Minimum WCAG contrast of text and tone colours against the background. */
export const MIN_CONTRAST = 4.5
/** Minimum WCAG contrast of series colours (graphical objects) against the background. */
export const MIN_SERIES_CONTRAST = 3
/** Minimum CIE76 distance between any two series colours. */
export const MIN_SERIES_DISTANCE = 20

export type ThemeIssue = { kind: 'contrast' | 'distinct' | 'range'; token: string; message: string }

export function validateTheme(theme: Theme): ThemeIssue[] {
  const issues: ThemeIssue[] = []
  const bg = theme.surface.bg

  const checkContrast = (token: string, color: string, min: number) => {
    const ratio = contrastRatio(color, bg)
    if (ratio < min) {
      issues.push({
        kind: 'contrast',
        token,
        message: `${theme.id}: ${token} ${color} has contrast ${ratio.toFixed(2)} against ${bg}, below ${min}`,
      })
    }
  }

  for (const [k, v] of Object.entries(theme.text)) checkContrast(`text.${k}`, v, MIN_CONTRAST)
  for (const [k, v] of Object.entries(theme.tone)) checkContrast(`tone.${k}`, v, MIN_CONTRAST)
  theme.series.forEach((c, i) => checkContrast(`series.${i + 1}`, c, MIN_SERIES_CONTRAST))

  for (let i = 0; i < theme.series.length; i++) {
    for (let j = i + 1; j < theme.series.length; j++) {
      const d = colorDistance(theme.series[i], theme.series[j])
      if (d < MIN_SERIES_DISTANCE) {
        issues.push({
          kind: 'distinct',
          token: `series.${i + 1}/series.${j + 1}`,
          message: `${theme.id}: series.${i + 1} and series.${j + 1} are too similar (distance ${d.toFixed(1)}, need ${MIN_SERIES_DISTANCE})`,
        })
      }
    }
  }
  for (const [k, v] of Object.entries(theme.opacity)) {
    const n = Number(v)
    if (v.trim() === '' || !Number.isFinite(n) || n < 0 || n > 1) {
      issues.push({ kind: 'range', token: `opacity.${k}`, message: `${theme.id}: opacity.${k} "${v}" must be a number from 0 to 1` })
    }
  }
  return issues
}

/** Throws one error listing every issue across the given themes. Used by the build. */
export function assertThemesValid(themes: Theme[]): void {
  const messages = themes.flatMap(validateTheme).map((i) => i.message)
  if (messages.length > 0) throw new Error(`Theme validation failed:\n${messages.join('\n')}`)
}
