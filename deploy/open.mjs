#!/usr/bin/env node
// Opens the built site on this computer, with the same headers as on the internet:
//   node deploy/open.mjs [folder] [port]
// Only this computer reaches it. A browser does not run the program from a file on the disk.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from './serve.mjs'

const here = path => fileURLToPath(new URL(path, import.meta.url))
const built = ['../web/dist-site', '../web/dist'].map(here), folder = resolve(process.argv[2] ?? built.find(d => existsSync(join(d, 'index.html'))) ?? built[0]), port = Number(process.argv[3] ?? 8080)
if (!existsSync(join(folder, 'index.html'))) {
  console.error(`${folder} içinde index.html yok. Önce siteyi derleyin: docs/kurulum/README.md, "Derlemek".`)
  process.exit(1)
}
/** The site carries the program in a folder; a program built alone is all there is. */
const site = existsSync(join(folder, 'program/index.html'))

const server = serve(folder)
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `${port} numaralı kapıyı başka bir program kullanıyor. Başka bir sayıyla deneyin: node deploy/open.mjs ${process.argv[2] ?? 'web/dist-site'} ${port + 1}` : e.message)
  process.exit(1)
})
server.listen(port, '127.0.0.1', () => {
  const address = `http://localhost:${port}/`
  console.log(`${site ? `Site: ${address}\nProgram: ${address}program/` : `Program: ${address}`}\nKapatmak için Ctrl+C.`)
  if (!process.stdout.isTTY) return
  const [command, ...rest] = { darwin: ['open'], win32: ['cmd', '/c', 'start', ''] }[process.platform] ?? ['xdg-open']
  spawn(command, [...rest, address], { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
})
