// Generates .oxlintrc.json. The import-boundary rules are the same few patterns repeated per scope, so they
// are built here from the directories under src/features instead of being copy-pasted (and drifting).
// Run `npm run gen:lint` after adding a feature; the test in genOxlintrc.test.ts fails if the file is stale.
import { readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const PRIMITIVES = {
  group: ['**/charts/primitives/**'],
  message: 'Chart primitives are private to kit/charts. Use a named chart wrapper.',
}
const APP = '@/app/**'

const restrict = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
})

export function features(dir = join(root, 'src/features')) {
  return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
}

export function buildConfig(featureNames = features()) {
  const otherFeatures = (name) => featureNames.filter((f) => f !== name).flatMap((f) => [`@/features/${f}/**`, `**/features/${f}/**`])
  const featureRule = (name, withApp) => ({
    group: [...otherFeatures(name), '../../**', ...(withApp ? [APP] : [])],
    message: withApp
      ? 'A feature may import only kit and itself, not other features or the app shell.'
      : 'A feature may not import another feature.',
  })
  const kitNoFeatures = {
    group: ['@/features/**', '**/features/**', APP],
    message: 'kit knows nothing about features or the app shell.',
  }
  return {
    $schema: './node_modules/oxlint/configuration_schema.json',
    plugins: ['react', 'typescript', 'oxc'],
    rules: {
      'react/rules-of-hooks': 'error',
      'react/only-export-components': ['warn', { allowConstantExport: true }],
    },
    overrides: [
      { files: ['src/app/**'], rules: restrict(PRIMITIVES) },
      // Everything in kit (theme, api, layout, top-level) except charts: no primitives, no features or app.
      { files: ['src/kit/**'], rules: restrict(PRIMITIVES, kitNoFeatures) },
      // Inside kit/charts the primitives are fair game, but features and the app still are not.
      { files: ['src/kit/charts/**'], rules: restrict(kitNoFeatures) },
      ...featureNames.flatMap((name) => [
        { files: [`src/features/${name}/**`], rules: restrict(PRIMITIVES, featureRule(name, true)) },
        // A feature's tests may render the whole app.
        { files: [`src/features/${name}/**/*.test.tsx`, `src/features/${name}/**/*.test.ts`], rules: restrict(PRIMITIVES, featureRule(name, false)) },
      ]),
    ],
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(join(root, '.oxlintrc.json'), JSON.stringify(buildConfig(), null, 2) + '\n')
}
