// Keeps the files of one version of the program, so that it opens and plans without internet.
// VERSION, FILES and LATER are filled in by tools/offline.ts when the pages are built.
const VERSION = '%VERSION%'
/** Kept from the start. */
const FILES = '%FILES%'
/** Kept once they were needed: large, or seldom opened. */
const LATER = '%LATER%'

const PREFIX = `files ${registration.scope} `
const CACHE = PREFIX + VERSION
const at = file => new URL(file, registration.scope).href
const isPage = file => file.endsWith('.html')

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(cache => Promise.all(FILES.map(async file => {
    // Names with a hash in them never change their content: take what an older version has.
    const old = file.startsWith('assets/') && await caches.match(at(file))
    if (old) return cache.put(at(file), old)
    const r = await fetch(at(file), { cache: 'no-cache' })
    if (!r.ok) throw new Error(`${file}: ${r.status}`)
    // A page that was answered after a redirect may not be used for a navigation later.
    return cache.put(at(file), r.redirected ? new Response(r.body, { headers: r.headers }) : r)
  }))))
})

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    // The version before stays for windows that are still open with it.
    const old = (await caches.keys()).filter(k => k.startsWith(PREFIX) && k !== CACHE)
    await Promise.all(old.slice(0, -1).map(k => caches.delete(k)))
    await clients.claim()
  })())
})

// The page asks for this when its user agrees to the new version.
self.addEventListener('message', e => { if (e.data === 'now') skipWaiting() })

self.addEventListener('fetch', e => {
  const { method, mode, url } = e.request
  if (method !== 'GET' || !url.startsWith(registration.scope)) return
  let file = url.slice(registration.scope.length).split(/[?#]/)[0]
  if (mode === 'navigate') file = file === '' ? 'index.html' : isPage(file) ? file : `${file}.html`
  const kept = FILES.includes(file), later = LATER.includes(file)
  // Files of the version before are asked for by windows that still run it.
  if (kept || later || file.startsWith('assets/')) e.respondWith(answer(file, e.request, later))
})

async function answer(file, request, later) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(at(file)) ?? (file.startsWith('assets/') ? await caches.match(at(file)) : undefined)
  if (hit) return hit
  const r = await fetch(request)
  if (later && r.ok && !r.redirected) await cache.put(at(file), r.clone()).catch(() => { /* no room: works with internet only */ })
  return r
}
