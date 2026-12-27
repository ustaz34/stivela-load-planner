// Shipments kept in this browser, and as files. They live in IndexedDB; where a browser
// refuses that, in the small storage. The document on the table saves itself (state/doc.ts);
// this is the shelf behind it. A shipment is kept with its plan: what was printed from it
// must still be there when it is opened again.
import { effect, signal } from '@preact/signals'
import { OLD_SLUGS, SLUG } from '../brand'
import { open as sampleDoc, SAMPLES, type Sample } from '../data/demo'
import { LANGS, type Lang } from '../i18n'
import type { Plan } from '../model'
import { PAPERS, doc, emptyDoc, load, newId, open, revive, type Doc } from '../state/doc'
import { adopt, planned, pulse } from '../state/plan'
import { keep, kept } from '../state/storage'

export interface Entry {
  id: string
  name: string
  /** Time of the last change, ms. */
  saved: number
  items: number
  pieces: number
  /** Put aside by the program when something else was opened. */
  draft?: boolean
}

/** Newest first; null until the shelf has been read. */
export const entries = signal<Entry[] | null>(null)

// ------------------------------------------------------------------ the shelf

/** Item and vehicle numbers in the plan are those of `load` for this shipment. */
type Kept = Doc & { plan?: Plan }

interface Shelf {
  all: () => Promise<Entry[]>
  get: (id: string) => Promise<unknown>
  put: (e: Entry, d: Kept) => Promise<unknown>
  drop: (id: string) => Promise<unknown>
}

function database(): Promise<Shelf> {
  return new Promise((yes, no) => {
    // Some browsers never answer when another tab holds an older version open.
    setTimeout(() => no(new Error('slow')), 4000)
    // Not the product's name: a new name must not hide what users have saved.
    const ask = indexedDB.open('loadplan', 1)
    ask.onupgradeneeded = () => { ask.result.createObjectStore('entries', { keyPath: 'id' }); ask.result.createObjectStore('docs') }
    ask.onerror = ask.onblocked = () => no(ask.error ?? new Error('blocked'))
    ask.onsuccess = () => {
      const db = ask.result
      db.onversionchange = () => db.close()
      const run = <T,>(mode: IDBTransactionMode, work: (entries: IDBObjectStore, docs: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((yes, no) => {
        const t = db.transaction(['entries', 'docs'], mode), r = work(t.objectStore('entries'), t.objectStore('docs'))
        t.oncomplete = () => yes(r.result)
        t.onerror = t.onabort = () => no(t.error ?? r.error)
      })
      yes({
        all: () => run<Entry[]>('readonly', e => e.getAll()),
        get: id => run<unknown>('readonly', (_, d) => d.get(id)),
        put: (entry, d) => run('readwrite', (e, docs) => { e.put(entry); return docs.put(d, entry.id) }),
        drop: id => run('readwrite', (e, docs) => { e.delete(id); return docs.delete(id) }),
      })
    }
  })
}

const small: Shelf = {
  all: async () => kept<Entry[]>('files') ?? [],
  get: async id => kept(`file.${id}`),
  put: async (e, d) => {
    const others = (kept<Entry[]>('files') ?? []).filter(x => x.id !== e.id)
    // There is little room here; the plan can be made again.
    if (!(keep(`file.${e.id}`, d) || keep(`file.${e.id}`, { ...d, plan: undefined })) || !keep('files', [...others, e])) throw new Error('refused')
  },
  drop: async id => { keep('files', (kept<Entry[]>('files') ?? []).filter(x => x.id !== id)); keep(`file.${id}`, null) },
}

let shelf: Promise<Shelf> | null = null

/** Works on the shelf; a connection the browser has dropped in the meantime is made anew. */
async function use<T>(work: (s: Shelf) => Promise<T>): Promise<T> {
  const start = () => (shelf ??= database().then(s => { keep('shelf', 1); return s }, e => {
    // Records may be in there that cannot be reached right now: do not pretend there are none.
    if (kept('shelf')) { shelf = null; throw e }
    return small
  }))
  try { return await work(await start()) } catch { shelf = null; return work(await start()) }
}

const order = (list: Entry[]) => list.sort((a, b) => b.saved - a.saved)

export async function refresh(): Promise<Entry[]> {
  const list = order((await use(s => s.all())).filter(e => typeof e?.id === 'string'))
  entries.value = list
  return list
}

async function store(d: Kept, id: string, draft: boolean): Promise<Entry> {
  const entry: Entry = { id, name: d.name, saved: Date.now(), items: d.items.length, pieces: d.items.reduce((n, i) => n + i.qty, 0), ...(draft ? { draft } : {}) }
  await use(s => s.put(entry, { ...d, id }))
  entries.value = order([entry, ...(entries.value ?? await use(s => s.all())).filter(e => e.id !== id)])
  return entry
}

/** Null for a shipment that is gone or cannot be read. */
async function fetch(id: string): Promise<Kept | null> {
  const raw = await use(s => s.get(id)) as Kept | undefined, d = revive(raw)
  return d && (raw!.plan ? { ...d, plan: raw!.plan } : d)
}

/** The document on the table, with its plan once the search is over. */
function table(): Kept {
  const d = doc.peek(), p = planned.peek()
  return p?.load === load.peek() && p.plan.vehicles.length && !pulse.peek().running ? { ...d, plan: p.plan } : d
}

// ------------------------------------------------------------------ comparing

/** What a document says, without its identity. */
const text = (d: Doc) => JSON.stringify({ ...revive(d), id: undefined })
export const same = (a: Doc, b: Doc) => text(a) === text(b)

/** The sample a document still is, in whatever language; with `goods` only its list counts. */
export function sampleOf(d: Doc, goods = false): Sample | null {
  if (!d.items.length) return null
  const say = (x: Doc) => (goods ? JSON.stringify(revive(x)!.items) : text(x)), mine = say(d)
  return SAMPLES.find(s => s.rows.length === d.items.length && (Object.keys(LANGS) as Lang[]).some(l => say(sampleDoc(s, l)) === mine)) ?? null
}

/** An empty shipment with the vehicles and the rules of another one. What the trip costs in a
 *  sample is invented and stays behind. */
export const fresh = (d: Doc): Doc => ({ ...emptyDoc(sampleOf(d, true) ? d.fleet.map(f => ({ ...f, cost: 0 })) : d.fleet), rules: d.rules, legal: d.legal })

/** Worth keeping: neither empty nor a sample nobody has touched. */
const worth = (d: Doc) => (d.items.length > 0 || d.stops.length > 0 || d.name !== '' || (Object.keys(PAPERS) as (keyof typeof PAPERS)[]).some(k => d.papers[k])) && !sampleOf(d)

/** How the document on the table compares with what is on the shelf. */
export async function standing(): Promise<{ entry: Entry | null; changed: boolean }> {
  const d = doc.peek(), entry = (entries.value ?? await refresh()).find(e => e.id === d.id) ?? null
  const old = entry && await fetch(entry.id)
  return { entry: old ? entry : null, changed: old ? !same(old, d) : worth(d) }
}

// ------------------------------------------------------------------ saving and opening

/** Saves the document on the table under its own identity. */
export async function save(): Promise<Entry> {
  const id = doc.peek().id ?? newId()
  // Not a change anybody would want to undo, so it does not go through edit(). Done first: a
  // second click must not make a second shipment.
  if (doc.peek().id !== id) { doc.value = { ...doc.peek(), id }; keep('doc', doc.peek()) }
  const e = await store(table(), id, false)
  // Asks the browser not to clear these records when it runs out of room.
  void globalThis.navigator?.storage?.persist?.().catch(() => {})
  return e
}

/** A saved shipment that has not been changed since keeps the plan that was found for it. */
async function keepPlan() {
  const d = doc.peek(), now = table()
  if (!now.plan || !now.id) return
  const { entry, changed } = await standing()
  // Something newer may have been saved in the meantime.
  if (entry && !changed && doc.peek() === d) await use(s => s.put(entry, now))
}
effect(() => { if (!pulse.value.running) queueMicrotask(() => { keepPlan().catch(() => { /* tried again when it is left */ }) }) })

/** Keeps the document on the table when something else takes its place. Never writes over a
 *  version the user saved: changes to one of those become a draft next to it. */
async function putAside(): Promise<Entry | null> {
  const d = doc.peek()
  if (!worth(d)) return null
  const { entry, changed } = await standing()
  if (!changed) { await keepPlan(); return null }
  return store(table(), entry && !entry.draft ? newId() : (d.id ?? newId()), true)
}

/** What became of the document that was on the table before. */
export interface Left {
  /** Its unsaved changes are on the shelf. */
  draft: Entry | null
  /** The browser refused to keep them: only undo leads back. */
  lost: boolean
}

/** Puts another document on the table, and its plan if it has one. What was there stays
 *  reachable by undo, and as a draft on the shelf if it had changes that were not saved. */
export async function swap({ plan, ...next }: Kept): Promise<Left> {
  const left = await putAside().then(draft => ({ draft, lost: false }), () => ({ draft: null, lost: true }))
  open({ ...next, id: next.id ?? newId() })
  if (plan) adopt(plan)
  return left
}

/** Opens a saved shipment. Null when it is gone or cannot be read. */
export async function openEntry(id: string): Promise<Left | null> {
  const d = await fetch(id)
  return d && swap({ ...d, id })
}

export async function duplicate(id: string, rename: (name: string) => string): Promise<Entry | null> {
  const d = await fetch(id)
  return d && store({ ...d, name: rename(d.name).slice(0, 120) }, newId(), false)
}

/** Takes a shipment off the shelf and returns the way back. */
export async function remove(id: string): Promise<() => Promise<void>> {
  const entry = (entries.value ?? []).find(e => e.id === id), d = await use(s => s.get(id)) as Kept
  await use(s => s.drop(id))
  entries.value = (entries.value ?? []).filter(e => e.id !== id)
  return async () => {
    if (!entry || !d) return
    await use(s => s.put(entry, d))
    entries.value = order([entry, ...(entries.value ?? []).filter(e => e.id !== id)])
  }
}

// ------------------------------------------------------------------ files

/** Larger than the largest shipment the program can hold. */
const MOST = 5e6

/** Whether a file is one of the program's own, by its ending. */
export const isShipment = (name: string) => new RegExp(`\\.(${[SLUG, ...OLD_SLUGS, 'json'].join('|')})$`, 'i').test(name)

/** `plan` is packed as for a link (io/link.ts). */
export const toFile = (d: Doc, plan?: string) => JSON.stringify({ [SLUG]: 1, saved: new Date().toISOString(), doc: { ...d, id: undefined }, plan }, null, 1)

/** Reads a shipment from a file; null when it is something else. */
export async function fromFile(file: Blob): Promise<Doc | null> {
  if (file.size > MOST) return null
  try {
    const raw = JSON.parse(await file.text()), d = revive(raw?.doc ?? raw)
    return d && { ...d, id: undefined }
  } catch {
    return null
  }
}
