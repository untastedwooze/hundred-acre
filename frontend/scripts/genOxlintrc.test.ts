import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
// @ts-expect-error plain ESM script, run by node without a TS loader
import { buildConfig } from './genOxlintrc.mjs'

it('.oxlintrc.json is the generated config (run `npm run gen:lint` after adding a feature)', () => {
  const onDisk = JSON.parse(readFileSync('.oxlintrc.json', 'utf8'))
  expect(onDisk).toEqual(JSON.parse(JSON.stringify(buildConfig())))
})
