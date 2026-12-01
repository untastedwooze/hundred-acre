import { describe, expect, it } from 'vitest'
import { light } from './themes/light'
import { dark } from './themes/dark'
import type { Theme } from './tokens'
import { assertThemesValid, validateTheme } from './validate'

describe('validateTheme', () => {
  it('accepts the shipped themes', () => {
    expect(validateTheme(light)).toEqual([])
    expect(validateTheme(dark)).toEqual([])
  })

  it('rejects text with too little contrast against the background', () => {
    const bad: Theme = { ...light, text: { ...light.text, body: '#eeeeee' } }
    const issues = validateTheme(bad)
    expect(issues.some((i) => i.token === 'text.body' && i.kind === 'contrast')).toBe(true)
  })

  it('rejects a tone with too little contrast against the background', () => {
    const bad: Theme = { ...light, tone: { ...light.tone, gain: '#f5fff5' } }
    const issues = validateTheme(bad)
    expect(issues.some((i) => i.token === 'tone.gain' && i.kind === 'contrast')).toBe(true)
  })

  it('rejects an opacity outside 0 to 1', () => {
    const issues = validateTheme({ ...light, opacity: { ...light.opacity, dimmed: '45%' } })
    expect(issues.some((i) => i.kind === 'range' && i.token === 'opacity.dimmed')).toBe(true)
    expect(validateTheme({ ...light, opacity: { ...light.opacity, dimmed: '2' } }).some((i) => i.token === 'opacity.dimmed')).toBe(true)
  })

  it('rejects series colours that are too similar', () => {
    const series = [...light.series] as Theme['series']
    series[3] = series[2]
    const issues = validateTheme({ ...light, series })
    expect(issues.some((i) => i.kind === 'distinct' && i.token === 'series.3/series.4')).toBe(true)
  })
})

describe('assertThemesValid', () => {
  it('passes for valid themes and throws naming the failing theme otherwise', () => {
    expect(() => assertThemesValid([light, dark])).not.toThrow()
    const bad: Theme = { ...dark, id: 'murky', text: { ...dark.text, body: '#222222' } }
    expect(() => assertThemesValid([light, bad])).toThrow(/murky: text\.body/)
  })
})
