import { describe, expect, it } from 'vitest'
import { themeChoices, resolveChoice, themes } from './registry'
import { loadChoice, saveChoice } from './choice'

describe('themeChoices', () => {
  it('lists System first, then every registered theme', () => {
    expect(themeChoices().map((c) => c.id)).toEqual(['system', ...themes.map((t) => t.id)])
    expect(themeChoices().map((c) => c.label).slice(0, 3)).toEqual(['System', 'Light', 'Dark'])
  })

  it('picks up an added theme with no other change', () => {
    const extra = { ...themes[0], id: 'sepia', label: 'Sepia' }
    expect(themeChoices([...themes, extra]).map((c) => c.id)).toContain('sepia')
  })
})

describe('resolveChoice', () => {
  it('System follows the OS scheme', () => {
    expect(resolveChoice('system', true).id).toBe('dark')
    expect(resolveChoice('system', false).id).toBe('light')
  })
  it('a manual choice ignores the OS scheme', () => {
    expect(resolveChoice('light', true).id).toBe('light')
    expect(resolveChoice('dark', false).id).toBe('dark')
  })
  it('an unknown choice falls back to System', () => {
    expect(resolveChoice('gone', true).id).toBe('dark')
  })
})

describe('choice storage', () => {
  const memory = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as Storage
  }
  const broken = {
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('blocked')
    },
  } as unknown as Storage

  it('round-trips a choice', () => {
    const s = memory()
    saveChoice('dark', s)
    expect(loadChoice(s)).toBe('dark')
  })
  it('defaults to system when empty, unknown or broken', () => {
    expect(loadChoice(memory())).toBe('system')
    const s = memory()
    s.setItem('theme-choice', 'nope')
    expect(loadChoice(s)).toBe('system')
    expect(loadChoice(broken)).toBe('system')
    expect(() => saveChoice('dark', broken)).not.toThrow()
  })
})
