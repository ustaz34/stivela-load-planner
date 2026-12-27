// Writes pages of drawing commands as a PDF file: vector lines, text in embedded TrueType
// fonts that can be searched and copied, JPEG and plain pictures, bookmarks. PDF 1.7 with an
// ordinary cross reference table, so that old printers and archives read it too.
import { zlibSync } from 'fflate'
import { clean, join, type Face, type Fonts } from './font'
import type { Color, Mark, Op, Page, Path, Picture, Pictures } from './sheet'

export interface PdfInfo {
  title: string
  author: string
  subject: string
  /** Program and version. */
  creator: string
  date: Date
  /** Language tag such as "tr-TR". */
  lang: string
}

const ascii = new TextEncoder()

/** Shortest form of a number, never with an exponent. */
const n = (v: number, digits = 2) => {
  const s = v.toFixed(digits)
  return (s.includes('.') ? s.replace(/\.?0+$/, '') : s).replace(/^-0$/, '0')
}
const hex4 = (v: number) => v.toString(16).padStart(4, '0')
const wide = (s: string) => Array.from({ length: s.length }, (_, i) => hex4(s.charCodeAt(i))).join('')
/** A text string of the document structure: UTF-16 with its byte order mark. */
const words = (s: string) => `<feff${wide(s)}>`

const paint = (c: Color, operator: 'g' | 'G') => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255)
  // Greys go to the black toner alone, which keeps small type sharp.
  return r === g && g === b ? `${n(r, 3)} ${operator}` : `${n(r, 3)} ${n(g, 3)} ${n(b, 3)} ${operator === 'g' ? 'rg' : 'RG'}`
}

const stamp = (d: Date) => {
  const p = (v: number) => String(Math.floor(v)).padStart(2, '0')
  const z = -d.getTimezoneOffset()
  return `(D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${z < 0 ? '-' : '+'}${p(Math.abs(z) / 60)}'${p(Math.abs(z) % 60)}')`
}

/** One page as a content stream. */
class Content {
  private out: string[] = []
  private fill = ''
  private stroke = ''
  private pen = ''

  constructor(private h: number, private fonts: Fonts, private used: Map<Face, Map<number, number>>, private picture: (id: string) => { name: string; color?: Color } | null, private veil: (alpha: number) => string) {}

  toString() { return this.out.join('\n') }

  private set(kind: 'fill' | 'stroke' | 'pen', op: string) {
    if (this[kind] === op) return
    this[kind] = op
    this.out.push(op)
  }

  op(o: Op) {
    const y = (v: number) => n(this.h - v)
    if (o.k === 'text') return this.text(o)
    if (o.k === 'picture') {
      const p = this.picture(o.id)
      if (!p) return
      if (p.color) this.set('fill', paint(p.color, 'g'))
      const say = o.text ? [`/Span <</ActualText ${words(o.text)}>> BDC`, 'EMC'] : ['', '']
      this.out.push(`${say[0]} q ${n(o.w)} 0 0 ${n(o.h)} ${n(o.x)} ${y(o.y + o.h)} cm /${p.name} Do Q ${say[1]}`.trim())
      return
    }
    if (o.fill) this.set('fill', paint(o.fill, 'g'))
    if (o.line) {
      this.set('stroke', paint(o.line, 'G'))
      const round = o.k === 'path' && o.round ? 1 : 0
      this.set('pen', `${n(o.width ?? 0.5, 3)} w ${round} J ${round} j [${((o.k === 'path' && o.dash) || []).map(v => n(v)).join(' ')}] 0 d`)
    }
    const how = o.fill && o.line ? 'B' : o.fill ? 'f' : 'S'
    if (o.k === 'rect') this.out.push(`${n(o.x)} ${y(o.y + o.h)} ${n(o.w)} ${n(o.h)} re ${how}`)
    else this.out.push(`${this.trace(o.d)} ${how}`)
  }

  private trace(d: Path) {
    const out: string[] = []
    const at = (i: number) => `${n(d[i] as number)} ${n(this.h - (d[i + 1] as number))}`
    for (let i = 0; i < d.length; ) {
      switch (d[i]) {
        case 'M': out.push(at(i + 1), 'm'); i += 3; break
        case 'L': out.push(at(i + 1), 'l'); i += 3; break
        case 'C': out.push(at(i + 1), at(i + 3), at(i + 5), 'c'); i += 7; break
        default: out.push('h'); i++
      }
    }
    return out.join(' ')
  }

  private text(o: Extract<Op, { k: 'text' }>) {
    const font = this.fonts[o.face], s = font.shape(clean(o.s))
    if (!s.glyphs.length) return
    let used = this.used.get(o.face)
    if (!used) this.used.set(o.face, (used = new Map()))
    const show: string[] = []
    let run = ''
    s.glyphs.forEach((g, i) => {
      if (!used.has(g)) used.set(g, s.codes[i])
      run += hex4(g)
      // Kerning: thousandths by which the next letter moves closer.
      const closer = Math.round((font.advance(g) * 1000) / font.upm - s.moves[i])
      if (closer && i + 1 < s.glyphs.length) { show.push(`<${run}>`, String(closer)); run = '' }
    })
    if (run) show.push(`<${run}>`)
    const a = ((o.turn ?? 0) * Math.PI) / 180
    const turn = o.turn ? [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a)].map(v => n(v, 5)).join(' ') : '1 0 0 1'
    this.set('fill', paint(o.color, 'g'))
    if (o.alpha) this.out.push(`q /${this.veil(o.alpha)} gs`)
    this.out.push(`BT /${tag(o.face)} ${n(o.size)} Tf ${turn} ${n(o.x)} ${n(this.h - o.y)} Tm ${show.length > 1 ? `[${show.join(' ')}] TJ` : `${show[0]} Tj`} ET`)
    if (o.alpha) this.out.push('Q')
  }
}

const tag = (f: Face) => 'F' + f.replace(/-(.)/, (_, c: string) => c.toUpperCase())

export function writePdf(pages: Page[], fonts: Fonts, pictures: Pictures, info: PdfInfo, marks: Mark[] = []): Uint8Array<ArrayBuffer> {
  const objects: Uint8Array[] = []
  const reserve = () => { objects.push(new Uint8Array()); return objects.length }
  const put = (id: number, body: string, data?: Uint8Array) => {
    objects[id - 1] = data ? join([ascii.encode(`${body}\nstream\n`), data, ascii.encode('\nendstream')]) : ascii.encode(body)
    return id
  }
  const add = (body: string, data?: Uint8Array) => put(reserve(), body, data)
  const packed = (entries: string, data: Uint8Array) => {
    const z = zlibSync(data, { level: 9 })
    return add(`<< ${entries} /Filter /FlateDecode /Length ${z.length} >>`, z)
  }

  const catalog = reserve(), tree = reserve(), resources = reserve()
  const used = new Map<Face, Map<number, number>>()
  const images = new Map<string, number>()
  const picture = (id: string) => {
    const p = pictures.get(id)
    if (!p) return null
    if (!images.has(id)) images.set(id, addPicture(p, add, packed))
    return { name: `I${images.get(id)}`, color: p.bits && p.color }
  }

  const veils = new Map<string, number>()
  const veil = (alpha: number) => { const name = `A${Math.round(alpha * 100)}`; veils.set(name, alpha); return name }

  const kids = pages.map(p => {
    const c = new Content(p.h, fonts, used, picture, veil)
    for (const o of p.ops) c.op(o)
    const content = packed('', ascii.encode(c.toString()))
    // Pages with something see-through name the colours it is mixed in; the others stay plain.
    const mixed = p.ops.some(o => o.k === 'text' && o.alpha) ? ' /Group << /S /Transparency /CS /DeviceRGB >>' : ''
    return add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${n(p.w)} ${n(p.h)}] /Resources ${resources} 0 R /Contents ${content} 0 R${mixed} >>`)
  })
  put(tree, `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] >>`)
  const faces = [...used].map(([f, glyphs]) => `/${tag(f)} ${addFont(fonts[f], glyphs, add, packed)} 0 R`)
  put(resources, `<< /Font << ${faces.join(' ')} >> /XObject << ${[...images.values()].map(i => `/I${i} ${i} 0 R`).join(' ')} >> /ExtGState << ${[...veils].map(([name, a]) => `/${name} << /ca ${n(a)} >>`).join(' ')} >> >>`)

  let outline = ''
  if (marks.length > 1) {
    const top = reserve(), ids = marks.map(reserve)
    marks.forEach((m, i) => put(ids[i], `<< /Title ${words(m.title)} /Parent ${top} 0 R /Dest [${kids[m.page]} 0 R /XYZ 0 ${n(pages[m.page].h)} 0]${i ? ` /Prev ${ids[i - 1]} 0 R` : ''}${i + 1 < ids.length ? ` /Next ${ids[i + 1]} 0 R` : ''} >>`))
    put(top, `<< /Type /Outlines /First ${ids[0]} 0 R /Last ${ids[ids.length - 1]} 0 R /Count ${ids.length} >>`)
    outline = ` /Outlines ${top} 0 R`
  }
  put(catalog, `<< /Type /Catalog /Pages ${tree} 0 R /Lang (${info.lang}) /PageLabels << /Nums [0 << /S /D >>] >> /ViewerPreferences << /DisplayDocTitle true >>${outline} >>`)
  const about = add(`<< /Title ${words(info.title)} /Author ${words(info.author)} /Subject ${words(info.subject)} /Creator ${words(info.creator)} /Producer ${words(info.creator)} /CreationDate ${stamp(info.date)} /ModDate ${stamp(info.date)} >>`)

  const out: Uint8Array[] = [ascii.encode('%PDF-1.7\n%'), new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a])]
  let at = out[0].length + out[1].length
  const places = objects.map((body, i) => {
    const o = join([ascii.encode(`${i + 1} 0 obj\n`), body, ascii.encode('\nendobj\n')])
    const start = at
    out.push(o)
    at += o.length
    return start
  })
  const id = digest(objects)
  out.push(ascii.encode(
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map(p => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}` +
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${about} 0 R /ID [<${id}> <${id}>] >>\nstartxref\n${at}\n%%EOF\n`))
  return join(out)
}

type Add = (body: string, data?: Uint8Array) => number
type Packed = (entries: string, data: Uint8Array) => number

/** A composite font: letters are glyph numbers of the embedded file, two bytes each. */
function addFont(font: Fonts[Face], glyphs: Map<number, number>, add: Add, packed: Packed) {
  const all = [...glyphs].sort((a, b) => a[0] - b[0])
  const file = font.subset(glyphs.keys())
  const letters = all.reduce((s, [g]) => (s * 31 + g) >>> 0, 7)
  const name = `${Array.from({ length: 6 }, (_, i) => String.fromCharCode(65 + (Math.floor(letters / 26 ** i) % 26))).join('')}+${font.name}`
  const k = 1000 / font.upm
  const box = font.box.map(v => Math.round(v * k)).join(' ')
  const program = packed(`/Length1 ${file.length}`, file)
  const about = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 4 /FontBBox [${box}] /ItalicAngle 0 /Ascent ${Math.round(font.ascent * k)} /Descent ${Math.round(font.descent * k)} /CapHeight ${Math.round(font.capHeight * k)} /StemV ${font.bold ? 140 : 80} /FontFile2 ${program} 0 R >>`)
  const widths: string[] = []
  all.forEach(([g], i) => {
    const w = n(font.advance(g) * k)
    if (i && all[i - 1][0] === g - 1) widths[widths.length - 1] += ' ' + w
    else widths.push(`${g} [${w}`)
  })
  const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${about} 0 R /DW 500 /W [${widths.map(w => w + ']').join(' ')}] /CIDToGIDMap /Identity >>`)
  const pairs = all.filter(([g]) => g).map(([g, c]) => `<${hex4(g)}> <${wide(String.fromCodePoint(c))}>`)
  const blocks: string[] = []
  for (let i = 0; i < pairs.length; i += 100) blocks.push(`${Math.min(100, pairs.length - i)} beginbfchar\n${pairs.slice(i, i + 100).join('\n')}\nendbfchar`)
  const map = packed('', ascii.encode(`/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <ffff>
endcodespacerange
${blocks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`))
  return add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${map} 0 R >>`)
}

/** Number of colour channels of a JPEG file. */
function channels(b: Uint8Array) {
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + ((b[i + 2] << 8) | b[i + 3])) {
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return b[i + 9]
  }
  return 3
}

function addPicture(p: Picture, add: Add, packed: Packed) {
  const plain = `/Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h}`, size = `${plain} /BitsPerComponent 8`
  if (p.bits) return packed(`${plain} /ImageMask true /BitsPerComponent 1 /Decode [1 0]`, p.bits)
  if (p.jpeg) return add(`<< ${size} /ColorSpace /${channels(p.jpeg) === 1 ? 'DeviceGray' : 'DeviceRGB'} /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg)
  return packed(`${size} /ColorSpace /DeviceRGB`, p.pixels!.filter((_, i) => i % 4 < 3) as Uint8Array)
}

/** Name of the file for readers that keep notes about it: the same content gives the same name. */
function digest(parts: Uint8Array[]) {
  const h = [0x811c9dc5, 0x01000193, 0xdeadbeef, 0x9e3779b9]
  for (const p of parts) for (let i = 0; i < p.length; i++) h[i & 3] = Math.imul(h[i & 3] ^ p[i], 0x01000193) >>> 0
  return h.map(v => v.toString(16).padStart(8, '0')).join('')
}
