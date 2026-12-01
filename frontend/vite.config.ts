/// <reference types="vitest/config" />
import babel from '@rolldown/plugin-babel'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { noFlashScript } from './src/kit/theme/noflash.ts'
import { themes } from './src/kit/theme/registry.ts'
import { assertThemesValid } from './src/kit/theme/validate.ts'

/** Fails the build when a registered theme misses the contrast or series-distinctness thresholds. */
function validateThemes(): Plugin {
  return {
    name: 'validate-themes',
    apply: 'build',
    buildStart() {
      assertThemesValid(themes)
    },
  }
}

/** Injects the theme-applying script so the first paint is already in the right theme. */
function themeNoFlash(): Plugin {
  return {
    name: 'theme-no-flash',
    transformIndexHtml: () => [{ tag: 'script', children: noFlashScript(), injectTo: 'head-prepend' }],
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [validateThemes(), themeNoFlash(), react(), babel({ presets: [reactCompilerPreset()] })],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    proxy: {
      '/api': process.env.API_URL ?? 'http://localhost:8000',
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    exclude: ['e2e/**', 'node_modules/**'],
  },
})
