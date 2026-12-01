import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { divergingRamp, startThemeSync, themeToCssVars } from './runtime'
import { themes } from './registry'
import { dark } from './themes/dark'
import { light } from './themes/light'

type Listener = () => void
function fakeMedia() {
  const state: Record<string, { matches: boolean; listeners: Set<Listener> }> = {}
  const matchMedia = (query: string) => {
    const s = (state[query] ??= { matches: false, listeners: new Set() })
    return {
      get matches() {
        return s.matches
      },
      addEventListener: (_: string, l: Listener) => s.listeners.add(l),
      removeEventListener: (_: string, l: Listener) => s.listeners.delete(l),
    } as unknown as MediaQueryList
  }
  const set = (query: string, matches: boolean) => {
    const s = (state[query] ??= { matches, listeners: new Set() })
    s.matches = matches
    s.listeners.forEach((l) => l())
  }
  return { matchMedia, set }
}

const DARK = '(prefers-color-scheme: dark)'
const REDUCED = '(prefers-reduced-motion: reduce)'

describe('registry', () => {
  it('lists light and dark', () => {
    expect(themes.map((t) => t.id)).toEqual(['light', 'dark'])
  })
})

describe('themeToCssVars', () => {
  it('writes every token, indexing series from 1', () => {
    const vars = themeToCssVars(light, { reducedMotion: false })
    expect(vars['--tone-gain']).toBe(light.tone.gain)
    expect(vars['--series-1']).toBe(light.series[0])
    expect(vars['--series-8']).toBe(light.series[7])
    expect(vars['--surface-bg']).toBe('#ffffff')
    expect(vars['--font-size-md']).toBe('16px')
    expect(vars['--motion-duration']).toBe('150ms')
  })

  it('zeroes motion duration under reduced motion', () => {
    expect(themeToCssVars(light, { reducedMotion: true })['--motion-duration']).toBe('0ms')
  })
})

describe('divergingRamp', () => {
  it('runs loss to neutral to gain', () => {
    const ramp = divergingRamp(light, 5)
    expect(ramp[0]).toBe(light.tone.loss)
    expect(ramp[2]).toBe(light.tone.neutral)
    expect(ramp[4]).toBe(light.tone.gain)
  })

  it('is exposed as CSS variables', () => {
    const vars = themeToCssVars(light, { reducedMotion: false })
    expect(vars['--diverging-1']).toBe(light.tone.loss)
    expect(vars['--diverging-7']).toBe(light.tone.gain)
  })
})

describe('startThemeSync', () => {
  let media: ReturnType<typeof fakeMedia>
  let root: HTMLElement
  beforeEach(() => {
    media = fakeMedia()
    root = document.createElement('div')
  })
  afterEach(() => vi.restoreAllMocks())

  it('applies the light theme by default and exposes it to JS', () => {
    const sync = startThemeSync(root, media.matchMedia)
    expect(sync.getTheme()).toBe(light)
    expect(root.style.getPropertyValue('--surface-bg')).toBe(light.surface.bg)
    sync.stop()
  })

  it('follows the OS colour scheme live', () => {
    media.set(DARK, true)
    const sync = startThemeSync(root, media.matchMedia)
    expect(sync.getTheme()).toBe(dark)
    expect(root.style.getPropertyValue('--surface-bg')).toBe(dark.surface.bg)

    const seen: string[] = []
    sync.subscribe(() => seen.push(sync.getTheme().id))
    media.set(DARK, false)
    expect(root.style.getPropertyValue('--surface-bg')).toBe(light.surface.bg)
    expect(seen).toEqual(['light'])
    sync.stop()
  })

  it('sets motion duration to zero when reduced motion is preferred, live', () => {
    const sync = startThemeSync(root, media.matchMedia)
    expect(root.style.getPropertyValue('--motion-duration')).toBe('150ms')
    media.set(REDUCED, true)
    expect(root.style.getPropertyValue('--motion-duration')).toBe('0ms')
    sync.stop()
  })
})

describe("startThemeSync with a manual choice", () => {
  it("overrides the OS scheme and can be changed live", () => {
    const media = fakeMedia()
    media.set(DARK, true)
    const root = document.createElement("div")
    const sync = startThemeSync(root, media.matchMedia, "light")
    expect(sync.getTheme()).toBe(light)
    sync.setChoice("system")
    expect(sync.getTheme()).toBe(dark)
    expect(root.style.getPropertyValue("--surface-bg")).toBe(dark.surface.bg)
    sync.stop()
  })
})
