// Small things kept in the browser. Private windows and embedded pages may refuse storage;
// the program then simply starts fresh.
const PREFIX = 'loadplan.'

/** What a guest may read and leave behind: the look of the page, not the work. */
const HARMLESS = new Set(['lang', 'theme', 'hint'])
let visiting = false

/** From now on nothing but language, theme and closed hints is read or kept. */
export function guest() { visiting = true }

export function kept<T>(key: string): T | null {
  if (visiting && !HARMLESS.has(key)) return null
  try {
    const s = localStorage.getItem(PREFIX + key)
    return s === null ? null : (JSON.parse(s) as T)
  } catch {
    return null
  }
}

export function keep(key: string, value: unknown): boolean {
  if (visiting && !HARMLESS.has(key)) return false
  try {
    if (value === undefined || value === null) localStorage.removeItem(PREFIX + key)
    else localStorage.setItem(PREFIX + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/** Safari, and every browser on an iPhone, deletes what a site has kept once nobody has touched it
 *  for seven days (webkit.org/tracking-prevention). A program on the home screen is spared. */
export const forgets = () => globalThis.navigator?.vendor === 'Apple Computer, Inc.' && !matchMedia('(display-mode: standalone)').matches

/** Runs when another window of the program has changed what is kept under this name. */
export function changed(key: string, run: () => void) {
  globalThis.addEventListener?.('storage', e => { if ([null, PREFIX + key].includes((e as StorageEvent).key)) run() })
}
