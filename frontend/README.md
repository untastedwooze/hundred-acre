# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Design gallery and visual snapshots

`/gallery` renders every catalog chart form with fixed sample data (`src/features/gallery/sections.tsx`; append a section to add a form). Playwright screenshots it in every registered theme at desktop and phone widths and compares against baselines in `e2e/__screenshots__/`.

- `npm run e2e` runs the snapshot tests (builds and previews the app; first run needs `npx playwright install chromium`).
- `npm run e2e:update` regenerates the baselines after an intended theme or primitive change. Commit the changed PNGs.
- CI (`visual` job) fails on any unapproved diff and uploads the diffs as an artifact. Baselines are rendered on Linux; regenerate them on Linux (or in CI) to avoid font differences.
