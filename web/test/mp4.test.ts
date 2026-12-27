import { describe, expect, it } from 'vitest'
import { mp4, type Picture, type Track } from '../src/film/mp4'

const INSIDE = new Set(['moov', 'trak', 'edts', 'mdia', 'minf', 'dinf', 'stbl'])
interface Found { type: string; at: number; size: number; body: DataView }

/** Every box of the file, containers opened. */
async function read(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer()), found: Found[] = []
  const walk = (from: number, to: number) => {
    let at = from
    while (at < to) {
      const size = new DataView(bytes.buffer, at).getUint32(0), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
      expect(size).toBeGreaterThanOrEqual(8)
      found.push({ type, at, size, body: new DataView(bytes.buffer, at + 8, size - 8) })
      if (INSIDE.has(type)) walk(at + 8, at + size)
      at += size
    }
    expect(at).toBe(to)
  }
  walk(0, bytes.length)
  return { bytes, found, get: (type: string) => found.find(b => b.type === type)! }
}
/** The table of a box after version, flags and `skip` bytes: numbers of four bytes. */
const table = (b: Found, skip = 0) => Array.from({ length: (b.body.byteLength - 4 - skip) / 4 }, (_, i) => b.body.getUint32(4 + skip + i * 4))

const TRACK: Track = { codec: 'avc1.64001F', w: 1280, h: 720, rate: 10, setup: new Uint8Array([1, 100, 0, 31, 255]), colours: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } }
const pictures = (n: number, order = (i: number) => i): Picture[] => Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(5 + (i % 7)).fill(i + 1), at: Math.round((order(i) * 1e6) / 10), key: i % 20 === 0 }))

describe('MP4 file', () => {
  it('finds every picture where its index says', async () => {
    const all = pictures(47), f = await read(mp4(TRACK, all))
    expect(f.found.filter(b => ['ftyp', 'moov', 'mdat'].includes(b.type)).map(b => b.type)).toEqual(['ftyp', 'moov', 'mdat'])
    const [, count, ...sizes] = table(f.get('stsz')), [lumps, ...starts] = table(f.get('stco')), [, ...plan] = table(f.get('stsc'))
    expect([count, sizes.length, lumps, starts.length]).toEqual([47, 47, 5, 5])
    expect(plan).toEqual([1, 10, 1, 5, 7, 1])
    let i = 0
    starts.forEach((s, k) => {
      let at = s
      for (let j = 0; j < (k < 4 ? 10 : 7); j++, i++) { expect([...f.bytes.subarray(at, at + sizes[i])]).toEqual([...all[i].data]); at += sizes[i] }
    })
    expect(i).toBe(47)
    expect(table(f.get('stss'))).toEqual([3, 1, 21, 41])
  })

  it('says how long and how large the film is', async () => {
    const f = await read(mp4(TRACK, pictures(47)))
    expect(table(f.get('mvhd')).slice(2, 4)).toEqual([1000, 4700])
    expect(table(f.get('mdhd')).slice(2, 4)).toEqual([5120, 47 * 512])
    expect(table(f.get('stts'))).toEqual([1, 47, 512])
    const size = f.get('tkhd').body
    expect([size.getUint32(size.byteLength - 8) / 65536, size.getUint32(size.byteLength - 4) / 65536]).toEqual([1280, 720])
    expect(f.get('ctts')).toBeUndefined()
    expect(f.get('edts')).toBeUndefined()
  })

  it('carries what the encoder said about itself and about colours', async () => {
    const f = await read(mp4(TRACK, pictures(3))), text = String.fromCharCode(...f.bytes)
    const after = (s: string, n: number) => [...f.bytes.subarray(text.indexOf(s) + s.length, text.indexOf(s) + s.length + n)]
    expect(after('avcC', 5)).toEqual([1, 100, 0, 31, 255])
    expect(after('colrnclx', 7)).toEqual([0, 1, 0, 1, 0, 1, 0])
  })

  it('writes VP9 for browsers without H.264', async () => {
    const f = await read(mp4({ ...TRACK, codec: 'vp09.00.31.08', setup: undefined }, pictures(3))), text = String.fromCharCode(...f.bytes)
    const at = text.indexOf('vpcC') + 4
    expect([...f.bytes.subarray(at, at + 12)]).toEqual([1, 0, 0, 0, 0, 31, 0x82, 1, 1, 1, 0, 0])
    expect(text).toContain('isomiso2mp41vp09')
  })

  it('puts pictures that come out of order back in their place', async () => {
    // Shown 0 2 1 4 3 …: the encoder needs the later picture first.
    const f = await read(mp4(TRACK, pictures(9, i => (i === 0 ? 0 : i % 2 ? i + 1 : i - 1))))
    const [entries, ...pairs] = table(f.get('ctts')), shifts: number[] = []
    for (let i = 0; i < entries; i++) for (let k = 0; k < pairs[i * 2]; k++) shifts.push(pairs[i * 2 + 1])
    expect(shifts.map((s, i) => (s + i * 512) / 512 - 1)).toEqual([0, 2, 1, 4, 3, 6, 5, 8, 7])
    expect(table(f.get('elst'))).toEqual([1, 900, 512, 0x10000])
  })
})
