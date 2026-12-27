// Sets and prints reports away from the page.
import type { Job } from './compose'
import { Desk } from './desk'

/** `job` comes only when it changed since the last question. */
export type Ask = { id: number; job: Job | null } & ({ page: number; width: number } | { page: null })
export type Tell = { id: number } & ({ seen: { image: ImageBitmap; page: number; pages: number; w: number; h: number } } | { pdf: Uint8Array<ArrayBuffer>; title: string } | { error: string })

const desk = new Desk((w, h) => new OffscreenCanvas(w, h))
let line: Promise<unknown> = Promise.resolve()

onmessage = (e: MessageEvent<Ask>) => { line = line.then(() => answer(e.data)) }

async function answer(a: Ask) {
  try {
    if (a.job) await desk.set(a.job)
    if (a.page === null) {
      const made = desk.pdf()
      postMessage({ id: a.id, ...made } satisfies Tell, { transfer: [made.pdf.buffer] })
      return
    }
    const { canvas, ...rest } = await desk.page(a.page, a.width)
    const image = (canvas as OffscreenCanvas).transferToImageBitmap()
    postMessage({ id: a.id, seen: { image, ...rest } } satisfies Tell, { transfer: [image] })
  } catch (error) {
    postMessage({ id: a.id, error: String((error as Error)?.stack ?? error) } satisfies Tell)
  }
}
