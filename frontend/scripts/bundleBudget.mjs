// Bundle budget logic. Pure functions over "chunks" (see the stats plugin in vite.config.ts), plus a CLI at the bottom.
// Plain ESM so CI can run it with node and no TypeScript loader.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

/** The npm package a module id belongs to, or "app: src/<dir>" for our own source. */
export function packageOf(id) {
  const i = id.lastIndexOf('node_modules/')
  if (i !== -1) {
    const parts = id.slice(i + 'node_modules/'.length).split('/')
    return parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]
  }
  const s = id.indexOf('/src/')
  const rel = s === -1 ? id : id.slice(s + 5)
  const dir = rel.split('/').slice(0, 2).filter((p) => !p.includes('.')).join('/')
  return `app: src/${dir}`.replace(/\/$/, '')
}

function staticClosure(roots, byName, exclude = new Set()) {
  const seen = new Set()
  const walk = (f) => {
    if (seen.has(f) || exclude.has(f) || !byName.has(f)) return
    seen.add(f)
    byName.get(f).imports.forEach(walk)
  }
  roots.forEach(walk)
  return [...seen].map((f) => byName.get(f))
}

const sum = (cs) => cs.reduce((n, c) => n + c.gzipBytes, 0)

/**
 * "shell" is the entry chunk plus everything it statically imports (shell + kit). Each lazy feature is its dynamic entry plus
 * the static imports not already in the shell: what visiting that feature downloads on top of the shell.
 */
export function groupChunks(chunks) {
  const byName = new Map(chunks.map((c) => [c.fileName, c]))
  const shellChunks = staticClosure(chunks.filter((c) => c.isEntry).map((c) => c.fileName), byName)
  const shellNames = new Set(shellChunks.map((c) => c.fileName))
  const groups = [{ name: 'shell', chunks: shellChunks, gzipBytes: sum(shellChunks) }]
  for (const c of chunks) {
    if (!c.isDynamicEntry) continue
    const name = /\/src\/features\/([^/]+)\//.exec(c.facadeModuleId ?? '')?.[1] ?? c.fileName
    const cs = staticClosure([c.fileName], byName, shellNames)
    groups.push({ name, chunks: cs, gzipBytes: sum(cs) })
  }
  return groups
}

/** Rendered (pre-gzip) bytes per package across chunks, heaviest first. */
export function attribute(chunks) {
  const totals = new Map()
  for (const c of chunks)
    for (const [id, bytes] of Object.entries(c.modules)) {
      const name = packageOf(id)
      totals.set(name, (totals.get(name) ?? 0) + bytes)
    }
  return [...totals].map(([name, bytes]) => ({ name, bytes })).sort((a, b) => b.bytes - a.bytes)
}

const kb = (n) => `${(n / 1024).toFixed(1)} KiB`

/** One failure per group that is over budget or has none; over-budget messages name the heaviest dependencies. */
export function checkBudgets(groups, budgets) {
  const failures = []
  for (const g of groups) {
    const budget = budgets[g.name]
    if (budget === undefined) {
      failures.push({ group: g.name, over: g.gzipBytes, message: `${g.name}: no budget set (currently ${kb(g.gzipBytes)} gzip). Add it to bundle-budgets.json.` })
    } else if (g.gzipBytes > budget) {
      const top = attribute(g.chunks).slice(0, 5).map((p) => `${p.name} (${kb(p.bytes)} raw)`).join(', ')
      failures.push({
        group: g.name,
        over: g.gzipBytes - budget,
        message: `${g.name}: ${kb(g.gzipBytes)} gzip exceeds budget ${kb(budget)} by ${kb(g.gzipBytes - budget)}. Heaviest dependencies: ${top}`,
      })
    }
  }
  return failures
}

/** Reads dist/bundle-stats.json (written by the build) and gzips each emitted chunk. */
export function loadChunks(dist) {
  const stats = JSON.parse(readFileSync(join(dist, 'bundle-stats.json'), 'utf8'))
  return stats.map((c) => ({ ...c, gzipBytes: gzipSync(readFileSync(join(dist, c.fileName))).length }))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const dist = join(root, 'dist')
  if (!existsSync(join(dist, 'bundle-stats.json'))) {
    console.error('dist/bundle-stats.json missing: run `npm run build` first')
    process.exit(2)
  }
  const groups = groupChunks(loadChunks(dist))
  const { budgets } = JSON.parse(readFileSync(join(root, 'bundle-budgets.json'), 'utf8'))
  for (const g of groups) console.log(`${g.name.padEnd(10)} ${kb(g.gzipBytes).padStart(10)} gzip   budget ${budgets[g.name] === undefined ? '-' : kb(budgets[g.name])}`)
  if (process.argv.includes('--json')) console.log(JSON.stringify(Object.fromEntries(groups.map((g) => [g.name, g.gzipBytes]))))
  const failures = checkBudgets(groups, budgets)
  failures.forEach((f) => console.error(`FAIL ${f.message}`))
  process.exit(failures.length ? 1 : 0)
}
