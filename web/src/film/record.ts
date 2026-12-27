// Turns the pictures of a reel into a video file, one after the other and as fast as the
// machine can: nothing depends on the clock, so a slow machine makes the same film.
import { mp4, type Picture } from './mp4'
import type { Reel } from './reel'

export const RATE = 30
/** Messengers pass on files of up to sixteen megabytes as they are; leave room for the rest. */
const MOST = 14e6 * 8
const FINE = 3.2e6

/** Best first. Phones and messengers want H.264; browsers without it write VP9, which
 *  browsers play. */
const CODECS = ['avc1.64001F', 'avc1.4D401F', 'avc1.42E01F', 'vp09.00.31.08']

export interface Film {
  file: Blob
  /** H.264: plays on phones and in messengers. */
  common: boolean
}

export const canRecord = () => typeof VideoEncoder === 'function' && typeof VideoFrame === 'function'

/** Lets the page answer clicks. Unlike a timer this keeps its pace in a tab in the background. */
const breath = () => new Promise<void>(done => {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = () => { port1.close(); done() }
  port2.postMessage(0)
})

/** null when it was called off. */
export async function record(reel: Reel, onProgress: (done: number) => void, signal: AbortSignal, rate = RATE): Promise<Film | null> {
  const bitrate = Math.round(Math.min(FINE, MOST / reel.script.long))
  let why: unknown = null
  for (const codec of CODECS) {
    const setup: VideoEncoderConfig = { codec, width: reel.w, height: reel.h, bitrate, framerate: rate, latencyMode: 'quality' }
    const can = await VideoEncoder.isConfigSupported(setup).catch(() => null)
    if (!can?.supported) continue
    try {
      const file = await write(reel, setup, rate, onProgress, signal)
      return file && { file, common: codec.startsWith('avc1') }
    } catch (e) {
      // A browser can promise a codec and fail with the first picture; the next may work.
      why = e
      console.warn(codec, e)
    }
  }
  throw why ?? new Error('no video encoder')
}

async function write(reel: Reel, setup: VideoEncoderConfig, rate: number, onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob | null> {
  const pictures: Picture[] = [], all = Math.ceil(reel.script.long * rate)
  let about: VideoDecoderConfig | undefined, broken: DOMException | null = null
  const encoder = new VideoEncoder({
    output(chunk, more) {
      about ??= more?.decoderConfig
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      pictures.push({ data, at: chunk.timestamp, key: chunk.type === 'key' })
    },
    error(e) { broken = e },
  })
  try {
    encoder.configure(setup)
    for (let i = 0; i < all; i++) {
      if (signal.aborted) return null
      if (broken) throw broken
      reel.draw(i / rate)
      const at = Math.round((i * 1e6) / rate), f = new VideoFrame(reel.canvas, { timestamp: at, duration: Math.round(1e6 / rate), alpha: 'discard' })
      encoder.encode(f, { keyFrame: i % (rate * 2) === 0 })
      f.close()
      onProgress((i + 1) / all)
      do await breath(); while (encoder.encodeQueueSize > 4 && !broken && !signal.aborted)
    }
    await encoder.flush()
    if (broken) throw broken
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
  const said = about?.description
  const known = said && (ArrayBuffer.isView(said) ? new Uint8Array(said.buffer, said.byteOffset, said.byteLength) : new Uint8Array(said))
  return mp4({ codec: setup.codec, w: reel.w, h: reel.h, rate, setup: known, colours: about?.colorSpace }, pictures)
}
