// Serves a built folder on this computer the way it is served on the internet: same headers,
// same page for addresses that do not exist. Used by open.mjs and by the tests in web/e2e.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.pdf': 'application/pdf', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
}
const rules = readFileSync(fileURLToPath(new URL('cloudflare/_headers', import.meta.url)), 'utf8').split('/assets/*')[0]
const headers = Object.fromEntries(rules.split('\n').map(line => line.match(/^ {2}([\w-]+): (.*)$/)).filter(m => m && m[1] !== 'Strict-Transport-Security').map(m => [m[1], m[2]]))

export function serve(folder) {
  const root = resolve(folder), missing = join(root, '404.html')
  const is = file => file.startsWith(root + sep) && existsSync(file) && statSync(file)
  return createServer((request, response) => {
    const answer = (status, type, body, more = {}) => { response.writeHead(status, { ...headers, 'Content-Type': type, 'Cache-Control': 'no-cache', ...more }); response.end(request.method === 'HEAD' ? undefined : body) }
    const none = () => (existsSync(missing) ? answer(404, TYPES['.html'], readFileSync(missing)) : answer(404, TYPES['.txt'], 'Not found\n'))
    if (!['GET', 'HEAD'].includes(request.method)) return answer(405, TYPES['.txt'], 'Method not allowed\n')
    let path, search
    try { const url = new URL(request.url, 'http://localhost'); path = decodeURIComponent(url.pathname); search = url.search } catch { return answer(400, TYPES['.txt'], 'Bad request\n') }
    const file = resolve(join(root, path.endsWith('/') ? `${path}index.html` : path)), found = is(file)
    if (found && found.isDirectory() && is(join(file, 'index.html'))) return answer(301, TYPES['.txt'], '', { Location: `${encodeURI(path)}/${search}` })
    if (!found || !found.isFile() || !TYPES[extname(file)]) return none()
    // Safari plays no film from a server that does not send parts of it.
    const body = readFileSync(file), part = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '')
    if (!part || Number(part[1]) >= body.length) return answer(200, TYPES[extname(file)], body, { 'Accept-Ranges': 'bytes' })
    const from = Number(part[1]), to = Math.min(body.length - 1, part[2] ? Number(part[2]) : Infinity)
    answer(206, TYPES[extname(file)], body.subarray(from, to + 1), { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${to}/${body.length}` })
  })
}
