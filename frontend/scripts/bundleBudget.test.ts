import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM script, run by node in CI without a TS loader
import { attribute, checkBudgets, groupChunks, packageOf } from './bundleBudget.mjs'

const chunk = (fileName: string, over: Record<string, unknown> = {}) => ({
  fileName,
  isEntry: false,
  isDynamicEntry: false,
  facadeModuleId: null,
  imports: [],
  dynamicImports: [],
  modules: {},
  gzipBytes: 100,
  ...over,
})

const chunks = [
  chunk('assets/index.js', {
    isEntry: true,
    imports: ['assets/react.js'],
    dynamicImports: ['assets/spend.js', 'assets/factors.js'],
    gzipBytes: 1000,
  }),
  chunk('assets/react.js', { gzipBytes: 4000 }),
  chunk('assets/spend.js', {
    isDynamicEntry: true,
    facadeModuleId: '/repo/frontend/src/features/spend/SpendRoutes.tsx',
    imports: ['assets/react.js', 'assets/charts.js'],
    gzipBytes: 300,
  }),
  chunk('assets/factors.js', {
    isDynamicEntry: true,
    facadeModuleId: '/repo/frontend/src/features/factors/FactorExposuresPage.tsx',
    imports: ['assets/charts.js'],
    gzipBytes: 200,
  }),
  chunk('assets/charts.js', { gzipBytes: 2000 }),
]

describe('groupChunks', () => {
  it('sizes the shell from the entry and its static imports, and each feature from what it alone pulls in beyond the shell', () => {
    const groups = groupChunks(chunks)
    expect(groups.map((g: { name: string; gzipBytes: number }) => [g.name, g.gzipBytes])).toEqual([
      ['shell', 5000],
      ['spend', 2300],
      ['factors', 2200],
    ])
  })
})

describe('packageOf', () => {
  it('names the npm package a module belongs to, including scoped and nested ones', () => {
    expect(packageOf('/r/node_modules/d3-scale/src/linear.js')).toBe('d3-scale')
    expect(packageOf('/r/node_modules/.pnpm/x/node_modules/@tanstack/react-table/build/a.js')).toBe('@tanstack/react-table')
    expect(packageOf('/r/frontend/src/kit/Table.tsx')).toBe('app: src/kit')
  })
})

describe('attribute', () => {
  it('ranks packages by rendered bytes within a group', () => {
    const c = [
      chunk('a.js', { modules: { '/n/node_modules/big/i.js': 900, '/n/node_modules/small/i.js': 100, '/r/src/kit/x.ts': 300 } }),
      chunk('b.js', { modules: { '/n/node_modules/big/j.js': 100 } }),
    ]
    expect(attribute(c)).toEqual([
      { name: 'big', bytes: 1000 },
      { name: 'app: src/kit', bytes: 300 },
      { name: 'small', bytes: 100 },
    ])
  })
})

describe('checkBudgets', () => {
  const groups = [
    { name: 'shell', gzipBytes: 5000, chunks: [chunk('a.js', { modules: { '/n/node_modules/moment/m.js': 5000 } })] },
    { name: 'spend', gzipBytes: 2300, chunks: [] },
  ]

  it('passes when every group is within budget', () => {
    expect(checkBudgets(groups, { shell: 5000, spend: 2400 })).toEqual([])
  })

  it('fails an over-budget group and names the heaviest dependency', () => {
    const [f] = checkBudgets(groups, { shell: 4000, spend: 2400 })
    expect(f.group).toBe('shell')
    expect(f.over).toBe(1000)
    expect(f.message).toContain('shell')
    expect(f.message).toContain('moment')
  })

  it('fails a group that has no budget, so new features must set one', () => {
    const [f] = checkBudgets(groups, { shell: 5000 })
    expect(f.group).toBe('spend')
    expect(f.message).toContain('no budget')
  })
})
