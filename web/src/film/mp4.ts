// An MP4 file with one silent track, written from the pictures an encoder hands out.
// The index stands before the pictures, so that a phone plays the file while it is still
// coming in. Layout after ISO/IEC 14496-12 and 14496-15; for VP9 after the WebM project's
// "VP Codec ISO Media File Format Binding".

export interface Picture {
  data: Uint8Array
  /** When it is shown, in microseconds from the start. */
  at: number
  /** Can be read without the pictures before it. */
  key: boolean
}

export interface Track {
  /** As the encoder was asked for it: `avc1.…` or `vp09.…`. */
  codec: string
  w: number
  h: number
  /** Pictures per second. */
  rate: number
  /** What the encoder says a reader has to know first; for H.264 the "avcC" record. */
  setup?: Uint8Array
  colours?: VideoColorSpaceInit
}

type Part = ArrayLike<number>

const letters = (s: string) => Array.from(s, c => c.charCodeAt(0))
const u16 = (...n: number[]) => n.flatMap(v => [(v >>> 8) & 255, v & 255])
const u32 = (...n: number[]) => n.flatMap(v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255])
const none = (n: number) => new Uint8Array(n)

function box(type: string, ...parts: Part[]) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 8))
  all.set([...u32(all.length), ...letters(type)])
  let at = 8
  for (const p of parts) { all.set(p, at); at += p.length }
  return all
}
/** A box that begins with a version and flags. */
const full = (type: string, flags: number, ...parts: Part[]) => box(type, u32(flags), ...parts)

/** No turning, no mirroring. */
const PLAIN = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
/** Fine enough for any shift between the order of writing and the order of showing. */
const FINE = 512
/** Of the whole film, per second. */
const CLOCK = 1000

const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13, pq: 16, hlg: 18 }
const MATRIX: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 }

/** Three numbers after ITU-T H.273; 2 stands for "not said". */
function hues(c: VideoColorSpaceInit = {}) {
  return { list: [PRIMARIES[c.primaries ?? ''] ?? 2, TRANSFER[c.transfer ?? ''] ?? 2, MATRIX[c.matrix ?? ''] ?? 2], whole: !!c.fullRange }
}

function sample(t: Track) {
  const vp = t.codec.startsWith('vp09'), { list, whole } = hues(t.colours)
  // vp09.<profile>.<level>.<bits>; one colour sample for every four dots.
  const [profile, level, bits] = t.codec.split('.').slice(1).map(Number)
  const setup = vp
    ? full('vpcC', 1 << 24, [profile, level, (bits << 4) | (1 << 1) | +whole, ...list], u16(0))
    : box('avcC', t.setup ?? [])
  return box(vp ? 'vp09' : 'avc1',
    none(6), u16(1), none(16), u16(t.w, t.h), u32(0x480000, 0x480000, 0), u16(1), none(32), u16(24, 0xffff),
    setup,
    box('colr', letters('nclx'), u16(...list), [whole ? 128 : 0]),
    box('pasp', u32(1, 1)))
}

/** Neighbouring equal values as pairs of number and value. */
function runs(values: number[]) {
  const out: [number, number][] = []
  for (const v of values) { const last = out[out.length - 1]; if (last?.[1] === v) last[0]++; else out.push([1, v]) }
  return out
}

/** `pictures` in the order in which the encoder gave them out. */
export function mp4(t: Track, pictures: Picture[]): Blob {
  const n = pictures.length, beat = FINE * t.rate
  // An encoder may hand out a picture before others that are shown earlier. Then every
  // picture is shown later than it is read, and the film starts that much into the track.
  const shown = pictures.map(p => Math.round((p.at * t.rate) / 1e6) * FINE)
  const late = shown.reduce((m, s, i) => Math.max(m, i * FINE - s), 0)
  const shift = shown.map((s, i) => s + late - i * FINE)
  const long = Math.round((n / t.rate) * CLOCK)

  // Pictures lie in the file in lumps of one second.
  const sizes = pictures.map(p => p.data.length)
  const lumps: number[] = []
  for (let i = 0, at = 0; i < n; i++) { if (i % t.rate === 0) lumps.push(at); at += sizes[i] }
  const rest = n - (lumps.length - 1) * t.rate
  const lump = lumps.length > 1 && rest !== t.rate ? [[1, t.rate, 1], [lumps.length, rest, 1]] : [[1, lumps.length > 1 ? t.rate : rest, 1]]
  const keys = pictures.flatMap((p, i) => (p.key ? [i + 1] : []))

  const index = (start: number) => box('moov',
    full('mvhd', 0, u32(0, 0, CLOCK, long, 0x10000), u16(0x100), none(10), PLAIN, none(24), u32(2)),
    box('trak',
      full('tkhd', 7, u32(0, 0, 1, 0, long), none(16), PLAIN, u32(t.w * 65536, t.h * 65536)),
      late ? box('edts', full('elst', 0, u32(1, long, late, 0x10000))) : [],
      box('mdia',
        // Language "und": there are no words to hear.
        full('mdhd', 0, u32(0, 0, beat, n * FINE), u16(0x55c4, 0)),
        full('hdlr', 0, u32(0), letters('vide'), none(12), letters('VideoHandler\0')),
        box('minf',
          full('vmhd', 1, none(8)),
          box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl',
            full('stsd', 0, u32(1), sample(t)),
            full('stts', 0, u32(1, n, FINE)),
            shift.some(Boolean) ? full('ctts', 0, u32(runs(shift).length), u32(...runs(shift).flat())) : [],
            full('stss', 0, u32(keys.length, ...keys)),
            full('stsc', 0, u32(lump.length, ...lump.flat())),
            full('stsz', 0, u32(0, n, ...sizes)),
            full('stco', 0, u32(lumps.length, ...lumps.map(l => l + start))))))))

  const head = box('ftyp', letters('isom'), u32(512), letters('isomiso2mp41'), letters(t.codec.startsWith('avc1') ? 'avc1' : 'vp09'))
  // The length of the index does not depend on what it says.
  const start = head.length + index(0).length + 8
  const body = sizes.reduce((a, b) => a + b, 8)
  return new Blob([head, index(start), new Uint8Array([...u32(body), ...letters('mdat')]), ...pictures.map(p => p.data as Uint8Array<ArrayBuffer>)], { type: 'video/mp4' })
}
