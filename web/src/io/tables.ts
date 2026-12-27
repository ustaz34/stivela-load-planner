// The page's side of tables-worker.ts.
//   const t = new Tables(); const sheets = await t.open({ file }); ...; t.close()
import { LIMITS, Trouble, type Incoming } from './csv'
import type { Setup, Wishes } from './detect'
import type { Ask, Jobs, Tell } from './tables-worker'
import type { OutSheet } from './xlsx'

export type { Raw, SheetInfo } from './tables-worker'

export class Tables {
  private worker = new Worker(new URL('./tables-worker.ts', import.meta.url), { type: 'module' })
  private next = 1
  private waiting = new Map<number, { rows: unknown[]; yes: (v: any) => void; no: (e: Error) => void }>()

  constructor() {
    this.worker.onmessage = (e: MessageEvent<Tell>) => {
      const { id, rows, value, trouble } = e.data, w = this.waiting.get(id)
      if (!w) return
      if (rows) { for (const r of rows) w.rows.push(r); return }
      this.waiting.delete(id)
      if (trouble) w.no(new Trouble(trouble))
      else w.yes(w.rows.length ? { ...(value as object), rows: w.rows } : value)
    }
    this.worker.onerror = e => { e.preventDefault(); for (const w of this.waiting.values()) w.no(new Trouble('broken')); this.waiting.clear() }
  }

  private ask<K extends keyof Jobs>(job: K, args: Parameters<Jobs[K]>, hand: Transferable[] = []): Promise<ReturnType<Jobs[K]>> {
    const id = this.next++
    return new Promise((yes, no) => {
      this.waiting.set(id, { rows: [], yes, no })
      this.worker.postMessage({ id, job, args } satisfies Ask, hand)
    })
  }

  /** Reads a file or what was pasted. Rejects with a Trouble. */
  async open({ file, text = '', html = '' }: Incoming) {
    if (!file) return this.ask('open', [null, '', text, html])
    if (file.size > LIMITS.file) throw new Trouble('big')
    const bytes = await file.arrayBuffer().catch(() => { throw new Trouble('broken') })
    return this.ask('open', [bytes, file.name, '', ''], [bytes])
  }
  raw = (sheet: number) => this.ask('raw', [sheet])
  look = (sheet: number, heading?: number) => this.ask('look', [sheet, heading])
  gather = (sheet: number, setup: Setup, wish: Wishes) => this.ask('gather', [sheet, setup, wish])
  write = (sheets: OutSheet[], title: string, firm = '') => this.ask('write', [sheets, title, firm])

  close() { this.worker.terminate(); this.waiting.clear() }
}

export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Writes a workbook in a worker of its own. */
export async function makeXlsx(sheets: OutSheet[], title: string, firm = ''): Promise<Uint8Array<ArrayBuffer>> {
  const t = new Tables()
  try { return await t.write(sheets, title, firm) } finally { t.close() }
}
