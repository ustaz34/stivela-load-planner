// The page's side of the report: hands jobs to the worker and takes pictures and files back.
import type { Job } from './compose'
import type { Desk } from './desk'
import type { Ask, Tell } from './worker'

export interface Seen { image: ImageBitmap | HTMLCanvasElement; page: number; pages: number; w: number; h: number }

export class Printer {
  private worker: Worker | null = null
  private desk: Desk | null = null
  private sent: Job | null = null
  private next = 1
  private waiting = new Map<number, { yes: (t: Tell) => void; no: (e: Error) => void }>()
  private line: Promise<unknown> = Promise.resolve()
  private turn = 0
  private over = false

  /** Sets a job and paints one page. null: a newer question took the place of this one. */
  async preview(job: Job, page: number, width: number): Promise<Seen | null> {
    const mine = ++this.turn
    await this.line
    if (mine !== this.turn) return null
    return this.queue(async () => {
      if (typeof OffscreenCanvas === 'undefined') {
        const { canvas, ...rest } = await (await this.here(job)).page(page, width)
        return { image: canvas as HTMLCanvasElement, ...rest }
      }
      const t = await this.ask(job, { page, width })
      return 'seen' in t ? t.seen : null
    })
  }

  /** The file, and a title for it in the language of the document. */
  async pdf(job: Job): Promise<{ pdf: Uint8Array<ArrayBuffer>; title: string }> {
    return this.queue(async () => {
      if (typeof OffscreenCanvas === 'undefined') return (await this.here(job)).pdf()
      const t = await this.ask(job, { page: null })
      if (!('pdf' in t)) throw new Error('no file')
      return t
    })
  }

  /** Ends the worker as soon as a file that is being made has come through. */
  close() {
    this.over = true
    this.turn++
    void this.line.then(() => this.end())
  }

  private end() {
    this.worker?.terminate()
    this.worker = this.sent = null
  }

  private queue<T>(work: () => Promise<T>): Promise<T> {
    const p = this.line.then(work)
    this.line = p.catch(() => {}).then(() => { if (this.over) this.end() })
    return p
  }

  /** The same work on the page itself, for browsers that cannot draw in a worker. */
  private async here(job: Job) {
    this.desk ??= new (await import('./desk')).Desk((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }))
    if (this.sent !== job) await this.desk.set(job)
    this.sent = job
    return this.desk
  }

  private ask(job: Job, what: { page: number; width: number } | { page: null }): Promise<Tell> {
    const w = (this.worker ??= this.start()), id = this.next++
    return new Promise((yes, no) => {
      this.waiting.set(id, { yes, no })
      w.postMessage({ id, job: job === this.sent ? null : job, ...what } satisfies Ask)
      this.sent = job
    })
  }

  private start() {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<Tell>) => {
      const q = this.waiting.get(e.data.id)
      this.waiting.delete(e.data.id)
      if ('error' in e.data) { this.sent = null; q?.no(new Error(e.data.error)) }
      else q?.yes(e.data)
    }
    w.onerror = e => {
      for (const q of this.waiting.values()) q.no(new Error(e.message || 'worker'))
      this.waiting.clear()
      this.end()
    }
    return w
  }
}
