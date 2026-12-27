import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startOffline } from '../src/offline'
import { toasts } from '../src/state/ui'

/** One version of the program that installs itself in the browser. */
class Version extends EventTarget {
  state = 'installing'
  told: unknown[] = []
  postMessage(m: unknown) { this.told.push(m) }
  becomes(state: string) { this.state = state; this.dispatchEvent(new Event('statechange')) }
}
class Registration extends EventTarget {
  installing: Version | null = null
  waiting: Version | null = null
  active: Version | null = null
  update = vi.fn(async () => {})
  finds(v: Version) { this.installing = v; this.dispatchEvent(new Event('updatefound')) }
}
class Container extends EventTarget {
  controller: Version | null = null
  constructor(readonly registration: Registration) { super() }
  register = vi.fn(async () => this.registration)
}

const reload = vi.fn()
/** Opens the program in a browser that keeps `registration`; `by` is in charge of the page already. */
async function visit(registration = new Registration(), by: Version | null = null) {
  const sw = new Container(registration)
  sw.controller = by
  vi.stubGlobal('navigator', { serviceWorker: sw })
  startOffline()
  await sw.register.mock.results[0].value
  return { sw, registration }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('PROD', true)
  const page = { document: { baseURI: 'https://stivela.test/program/' }, isSecureContext: true, addEventListener: vi.fn(), location: { reload } }
  for (const [name, value] of Object.entries(page)) vi.stubGlobal(name, value)
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('top', globalThis)
  toasts.value = []
  reload.mockClear()
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('the note about a newer version', () => {
  it('stays away on the first visit, in whichever order the browser reports it', async () => {
    const v = new Version()
    const chrome = await visit()
    chrome.registration.finds(v)
    v.becomes('installed')
    chrome.sw.controller = v
    v.becomes('activated')
    expect(toasts.value).toEqual([])

    // Safari: in charge of the page before it is reported as installed.
    const w = new Version(), safari = await visit()
    safari.registration.finds(w)
    safari.sw.controller = w
    w.becomes('installed')
    w.becomes('activated')
    expect(toasts.value).toEqual([])
  })

  it('comes when a version is found while the page stands open since the first visit', async () => {
    const v = new Version(), { sw, registration } = await visit()
    registration.finds(v)
    sw.controller = v
    v.becomes('installed')
    const next = new Version()
    registration.finds(next)
    next.becomes('installed')
    expect(toasts.value).toHaveLength(1)
  })

  it('comes once for a version that was found before the program could listen', async () => {
    const next = new Version(), registration = new Registration()
    registration.installing = next
    await visit(registration, new Version())
    registration.finds(next)
    next.becomes('installed')
    next.becomes('activating')
    expect(toasts.value).toHaveLength(1)
  })

  it('comes for a version that the browser announced by nothing', async () => {
    const next = new Version(), registration = new Registration()
    registration.active = new Version()
    await visit(registration, registration.active)
    next.state = 'installed'
    registration.waiting = next
    vi.advanceTimersByTime(5e3)
    expect(toasts.value).toEqual([])
    vi.advanceTimersByTime(6e3)
    expect(toasts.value).toHaveLength(1)
    // Four hours later the same one is still waiting.
    await vi.advanceTimersByTimeAsync(4 * 3600e3)
    expect(registration.update).toHaveBeenCalledTimes(1)
    expect(toasts.value.length).toBeLessThanOrEqual(1)
  })

  it('stays away from a first visit whose version was found before the program could listen', async () => {
    const v = new Version(), registration = new Registration()
    registration.installing = v
    const { sw } = await visit(registration)
    registration.finds(v)
    sw.controller = v
    v.becomes('installed')
    expect(toasts.value).toEqual([])
    const next = new Version()
    registration.finds(next)
    next.becomes('installed')
    expect(toasts.value).toHaveLength(1)
  })

  it('comes on a later visit, and nothing changes before the user agrees', async () => {
    const old = new Version(), next = new Version(), registration = new Registration()
    next.state = 'installed'
    registration.waiting = next
    const { sw } = await visit(registration, old)
    expect(toasts.value).toHaveLength(1)
    sw.dispatchEvent(new Event('controllerchange'))
    expect([next.told, reload.mock.calls.length]).toEqual([[], 0])
    toasts.value[0].action!.run()
    sw.dispatchEvent(new Event('controllerchange'))
    expect([next.told, reload.mock.calls.length]).toEqual([['now'], 1])
  })
})
