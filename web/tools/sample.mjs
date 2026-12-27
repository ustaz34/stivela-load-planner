#!/usr/bin/env node
// Makes the sample report alone, from the shipment in sample-load.json, to look at it after a
// change. The build of the site makes the same files by itself (tools/site.mjs).
//   node tools/sample.mjs [folder]      without one: target/sample/
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'

const web = fileURLToPath(new URL('..', import.meta.url))
const out = resolve(process.argv[2] ?? join(web, '../target/sample'))
process.chdir(web)
await build({ configFile: 'vite.site.config.ts', logLevel: 'warn', build: { ssr: 'src/site/sample.ts', outDir: '../target/sample-code' } })
const { samples } = await import(pathToFileURL(join(web, '../target/sample-code/sample.js')).href)
for (const [name, pdf] of await samples()) {
  mkdirSync(dirname(join(out, name)), { recursive: true })
  writeFileSync(join(out, name), pdf)
  console.log(`${join(out, name)}  ${Math.round(pdf.length / 1000)} kB`)
}
