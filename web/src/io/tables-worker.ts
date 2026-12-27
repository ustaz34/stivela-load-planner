// Reads and writes tables away from the page. The sheets stay in here; the page gets what
// it shows and sends back which column means what.
import { Trouble, type TroubleCode } from './csv'
import { gather, promise, unfold, type Harvest, type Setup, type Value, type Wishes } from './detect'
import { lists, read, type List } from './lists'
import { copied, openBook, writeXlsx, type OutSheet } from './xlsx'

/** A sheet, or one of the lists on it (lists.ts). `lines` are its first and last row. */
export interface SheetInfo extends Pick<List, 'label' | 'of' | 'whole'> { name: string; rows: number; lines: [number, number]; /** How much it looks like a list of goods. */ promise: number }
/** `columns` are those with anything in them. */
export interface Raw { rows: Value[][]; lines: number[]; columns: number[]; /** Columns that are hidden in the spreadsheet. */ hidden: number[]; /** Made from sentences or a form; no row of it is a heading to choose. */ made: boolean; /** Column of names that may be stops (detect.ts). */ asked?: number }

let book: List[] = []

const jobs = {
  open(bytes: ArrayBuffer | null, name: string, text: string, html: string): SheetInfo[] {
    book = (bytes ? openBook(new Uint8Array(bytes), name) : copied(text, html)).flatMap(lists)
    return book.map(({ grid: g, label, of, whole }) => ({ name: g.name, label, of, whole, rows: g.rows.length, lines: [g.lines[0] ?? 0, g.lines[g.lines.length - 1] ?? 0], promise: promise(g) }))
  },
  raw(sheet: number): Raw {
    const g = book[sheet].grid
    const rows = unfold(g), used: boolean[] = []
    for (const r of rows) r.forEach((v, c) => { if (v !== null && v !== undefined) used[c] = true })
    return { rows, lines: g.lines, columns: [...used.keys()].filter(c => used[c]), hidden: g.hiddenColumns, made: !!g.known || !!g.form, asked: g.asked }
  },
  look: (sheet: number, heading?: number): Setup => read(book[sheet], heading),
  gather: (sheet: number, setup: Setup, wish: Wishes): Harvest => gather(book[sheet].grid, setup, wish),
  write: (sheets: OutSheet[], title: string, firm: string): Uint8Array<ArrayBuffer> => writeXlsx(sheets, title, new Date(), firm),
}
export type Jobs = typeof jobs

export interface Ask { id: number; job: keyof Jobs; args: unknown[] }
/** Either some of the rows, or the rest of the answer, or the trouble. */
export interface Tell { id: number; rows?: unknown[]; value?: unknown; trouble?: TroubleCode }

/** Long lists travel in portions, so that the page can breathe in between. */
const PORTION = 500
const tell = (t: Tell, hand: Transferable[] = []) => postMessage(t, { transfer: hand })

onmessage = (e: MessageEvent<Ask>) => {
  const { id, job, args } = e.data
  try {
    const value = (jobs[job] as (...a: unknown[]) => unknown)(...args), rows = (value as { rows?: unknown })?.rows
    if (value instanceof Uint8Array) tell({ id, value }, [value.buffer])
    else if (Array.isArray(rows)) {
      for (let i = 0; i < rows.length; i += PORTION) tell({ id, rows: rows.slice(i, i + PORTION) })
      tell({ id, value: { ...(value as object), rows: [] } })
    } else tell({ id, value })
  } catch (err) {
    if (!(err instanceof Trouble)) console.error(err)
    tell({ id, trouble: err instanceof Trouble ? err.code : 'broken' })
  }
}
