#!/usr/bin/env node
// Lists every open source part that ships, with the text of its licence. The lock files say
// what there is; the texts come from the packages themselves. The physics engine arrives as
// finished WebAssembly: ./rapier has the lock file of what was compiled into it.
//
//   node tools/notices/notices.mjs           writes web/src/data/notices.json (about dialog)
//                                            and crates/loadplan-server/NOTICES.txt
//   node tools/notices/notices.mjs --check   fails when they are out of date
//
// Both fail when a part comes under a licence that is not on the list below.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
/** Licences that let the parts go along with the program. The first one wins where a part offers several. */
const FINE = ['MIT', 'MIT-0', '0BSD', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Zlib', 'Unlicense', 'CC0-1.0', 'BSL-1.0', 'Apache-2.0', 'Unicode-3.0', 'OFL-1.1']
/** Tools for building only, except that a few lines of these run in every page. */
const HELPERS = ['vite', 'rolldown']
/** The type the program is set in. The files lie in web/src/styles/fonts. */
const FONTS = { '@fontsource-variable/sofia-sans': 'Sofia Sans', '@fontsource-variable/sofia-sans-condensed': 'Sofia Sans Condensed' }

const read = file => readFileSync(join(ROOT, file), 'utf8')
const run = (...args) => execFileSync('cargo', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] })

/** Picks licences from an expression like "(MIT OR Apache-2.0) AND Unicode-3.0"; null when none will do. */
function choose(expression) {
  const words = expression.replaceAll('/', ' OR ').match(/[()]|[^\s()]+/g)
  const one = () => {
    if (words[0] === '(') { words.shift(); const inner = any(); words.shift(); return inner }
    const id = words.shift()
    return FINE.includes(id) ? [id] : null
  }
  const all = () => {
    let got = one()
    while (words[0] === 'AND') { words.shift(); const more = one(); got = got && more && [...new Set([...got, ...more])] }
    return got
  }
  const any = () => {
    const offers = [all()]
    while (words[0] === 'OR') { words.shift(); offers.push(all()) }
    const worst = o => Math.max(...o.map(id => FINE.indexOf(id)))
    return offers.filter(Boolean).sort((a, b) => worst(a) - worst(b))[0] ?? null
  }
  return any()
}

const tidy = text => text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()

/** The licence files of a package that belong to the chosen licences, and its notices. */
function textOf(folder, ids) {
  const names = readdirSync(folder).filter(n => /^(licen[cs]e|copying|unlicense|notice)/i.test(n)).sort()
  const notices = names.filter(n => /^notice/i.test(n))
  const rest = names.filter(n => !notices.includes(n))
  const fits = { MIT: /mit/i, 'Apache-2.0': /apache/i, 'Unicode-3.0': /unicode/i, Unlicense: /unlicen/i, '0BSD': /0bsd/i, Zlib: /zlib/i, 'BSD-3-Clause': /bsd/i, 'OFL-1.1': /ofl/i }
  const own = ids.flatMap(id => rest.filter(n => fits[id]?.test(n)))
  const general = rest.filter(n => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(n))
  return [...new Set([...(own.length ? own : general), ...notices])].map(n => tidy(readFileSync(join(folder, n), 'utf8'))).join('\n\n')
}

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`

const problems = []

function part(name, version, expression, folder, authors = []) {
  const ids = choose(expression ?? '')
  if (!ids) { problems.push(`${name} ${version}: ${expression || 'no licence given'}`); return null }
  let text = textOf(folder, ids)
  if (!text) {
    const by = authors.map(a => a.replace(/\s*<.*>/, '')).join(', ')
    if (ids.join() === 'MIT') text = `Copyright (c) ${by || `the authors of ${name}`}\n\n${MIT}`
    // The geometry library of the physics engine: same author, same licence, but the text is only in the engine's package.
    else if (ids.join() === 'Apache-2.0' && by === 'Sébastien Crozet') text = tidy(read('web/node_modules/@dimforge/rapier3d/LICENSE'))
    else { problems.push(`${name} ${version}: no licence text in the package`); return null }
  }
  return { name, version, licence: ids.join(' AND '), text }
}

function npm() {
  const lock = JSON.parse(read('web/package-lock.json')).packages
  const wanted = Object.entries(lock).filter(([path, p]) => path && (!p.dev || [...HELPERS, ...Object.keys(FONTS)].some(n => path === `node_modules/${n}`)))
  return wanted.map(([path, p]) => {
    const name = path.replace(/^.*node_modules\//, '')
    const folder = join(ROOT, 'web', path)
    if (!existsSync(folder)) throw new Error(`${path} is not installed. Run "npm ci" in web/ first.`)
    const found = part(FONTS[name] ?? name, p.version, p.license, folder)
    // Vite adds the licences of its own parts, which stay on the build machine.
    if (found && HELPERS.includes(name)) found.text = found.text.split(/\n#+ Licenses of bundled/)[0].trim()
    if (found && FONTS[name]) found.text = tidy(read('web/src/styles/fonts/OFL.txt'))
    return found
  })
}

function crates(root, target, workspace = '.') {
  const from = ['--locked', '--manifest-path', join(workspace, 'Cargo.toml')]
  const meta = new Map(JSON.parse(run('metadata', ...from, '--format-version', '1')).packages.map(p => [`${p.name} ${p.version}`, p]))
  const tree = run('tree', ...from, '-p', root, '-e', 'normal,no-proc-macro', '--target', target, '--prefix', 'none', '-f', '{p}')
  const names = new Set(tree.split('\n').map(l => l.split(' ').slice(0, 2).join(' ').replace(' v', ' ')).filter(Boolean))
  return [...names].map(n => meta.get(n)).filter(p => p.source).map(p => part(p.name, p.version, p.license, dirname(p.manifest_path), p.authors))
}

/** What was compiled into the physics engine. Its file still names those parts that can fail, so an update cannot go unnoticed. */
function rapier() {
  const parts = crates('inside-rapier', 'wasm32-unknown-unknown', 'tools/notices/rapier')
  const file = readFileSync(join(ROOT, 'web/node_modules/@dimforge/rapier3d/rapier_wasm3d_bg.wasm'), 'latin1')
  for (const [, name, version] of new Map([...file.matchAll(/registry\/src\/[^/]+\/([\w-]+)-(\d+\.\d+\.\d+[\w.+-]*)\//g)].map(m => [m[0], m])).values()) {
    if (!parts.some(p => p?.name === name && p.version === version)) problems.push(`${name} ${version}: inside @dimforge/rapier3d, but not in tools/notices/rapier/Cargo.lock`)
  }
  // The engine itself is the npm package.
  return parts.filter(p => p?.name !== 'rapier3d')
}

const std = { name: 'Rust standard library', version: '', licence: 'MIT', text: `Copyright (c) The Rust Project Developers (see https://thanks.rust-lang.org)\n\n${MIT}` }

function merge(...lists) {
  const all = new Map(lists.flat().filter(Boolean).map(p => [`${p.name} ${p.version}`, p]))
  return [...all.values()].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'en') || a.version.localeCompare(b.version, 'en'))
}

const web = merge(npm(), crates('loadplan-wasm', 'wasm32-unknown-unknown'), rapier(), [std])
const server = merge(web, crates('loadplan-server', 'x86_64-unknown-linux-gnu'))

/** Joins lines that were broken at a fixed width, so that the text flows on a phone. */
function flow(text) {
  return text.split('\n\n').map(paragraph => {
    const lines = paragraph.split('\n').map(l => l.trim())
    const width = Math.max(...lines.map(l => l.length))
    return lines.reduce((all, line, i) => {
      const full = i > 0 && lines[i - 1].length > 40 && lines[i - 1].length + 1 + line.split(' ')[0].length > width
      const apart = /^([-*]|\(?\w{1,2}[.)])\s|copyright (\(c\)|\d{4})|^\W*$/i
      return all + (!i ? '' : full && !apart.test(line) && !/^\W*$/.test(lines[i - 1]) ? ' ' : '\n') + line
    }, '')
  }).join('\n\n')
}

function asJson(parts) {
  const texts = [...new Set(parts.map(p => p.text))]
  return JSON.stringify({ parts: parts.map(p => ({ ...p, text: texts.indexOf(p.text) })), texts: texts.map(flow) }, null, 1) + '\n'
}

function asText(parts) {
  const label = p => `${p.name}${p.version && ` ${p.version}`}`
  const groups = Map.groupBy(parts, p => p.text)
  const line = '-'.repeat(78)
  return [
    'Open source parts of this program and of the web app inside it.\n',
    ...parts.map(p => `  ${label(p)} (${p.licence})`),
    ...[...groups].map(([text, g]) => `\n${line}\n${g.map(label).join(', ')}\n${line}\n\n${text}`),
  ].join('\n') + '\n'
}

if (problems.length) {
  console.error(`These parts cannot ship as they are:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}
const files = { 'web/src/data/notices.json': asJson(web), 'crates/loadplan-server/NOTICES.txt': asText(server) }
let old = 0
for (const [file, now] of Object.entries(files)) {
  const same = existsSync(join(ROOT, file)) && read(file) === now
  if (process.argv.includes('--check')) { if (!same) { old++; console.error(`${file} is out of date. Run: node tools/notices/notices.mjs`) } } else if (!same) writeFileSync(join(ROOT, file), now)
}
console.log(`${web.length} parts in the web app, ${server.length} with the server`)
process.exitCode = old ? 1 : 0
