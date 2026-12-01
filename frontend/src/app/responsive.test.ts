/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { themes } from '@/kit/theme'
import { themeToCssVars } from '@/kit/theme/runtime'

const css = readFileSync('src/app/index.css', 'utf8')

describe('responsive shell', () => {
  it('every theme supplies breakpoint and page-width tokens as CSS variables', () => {
    for (const t of themes) {
      const vars = themeToCssVars(t, { reducedMotion: false })
      expect(vars['--breakpoint-phone']).toMatch(/px$/)
      expect(vars['--layout-page-width']).toMatch(/px$/)
    }
  })

  it('stylesheet has no pixel literals or media-query breakpoints', () => {
    expect(css.replace(/\b1px\b/g, '')).not.toMatch(/\d+px/) // 1px hairlines are allowed
    expect(css).not.toMatch(/@media[^{]*\d/)
  })

  it('collapses its multi-column layout via the breakpoint token', () => {
    expect(css).toContain('var(--breakpoint-phone)')
  })
})
