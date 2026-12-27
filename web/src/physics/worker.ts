// Computes one run of the test away from the page. Rapier loads here: when the tab is opened,
// so that it is kept for use without internet, and for every run.
import { measure, type Found } from './measure'
import type { Setup } from './setup'
import { Sim, type Recording } from './sim'

export type Tell =
  | { type: 'progress'; part: number }
  | { type: 'done'; rec: Recording; found: Found }
  | { type: 'failed'; message: string }
  | { type: 'fetched' }

const tell = (m: Tell, transfer: Transferable[] = []) => postMessage(m, { transfer })

const engine = () => import('@dimforge/rapier3d/rapier.js')

/** `null` asks for nothing but the engine's files. */
onmessage = async (e: MessageEvent<Setup | null>) => {
  if (!e.data) {
    await engine().then(() => tell({ type: 'fetched' }), () => tell({ type: 'failed', message: 'fetch' }))
    return
  }
  try {
    const sim = new Sim(await engine(), e.data)
    let last = 0
    while (sim.step()) {
      const now = performance.now()
      if (now - last > 80) { last = now; tell({ type: 'progress', part: sim.progress }) }
    }
    const rec = sim.rec
    sim.free()
    const found = measure(e.data, rec)
    tell({ type: 'done', rec, found }, [rec.poses.buffer, rec.panels.buffer, rec.straps.buffer])
  } catch (err) {
    tell({ type: 'failed', message: String((err as Error)?.message ?? err) })
  }
}
