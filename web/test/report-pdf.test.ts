// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { unzlibSync } from 'fflate'
import { beforeAll, describe, expect, it } from 'vitest'
import { clean, openFonts, type Fonts } from '../src/report/font'
import { Press } from '../src/report/press'
import { writePdf, type PdfInfo } from '../src/report/pdf'
import type { Page, Picture } from '../src/report/sheet'

let fonts: Fonts
beforeAll(async () => { fonts = await openFonts(async f => new Uint8Array(readFileSync(new URL(`../src/report/fonts/${f}.ttf`, import.meta.url)))) })

const info: PdfInfo = { title: 'Yükleme planı', author: 'Örnek', subject: '', creator: 'Test', date: new Date(2026, 11, 23), lang: 'tr-TR' }
const latin1 = (b: Uint8Array) => new TextDecoder('latin1').decode(b)

/** Reads a file back the way a viewer does: through the cross reference table. */
function open(file: Uint8Array) {
  const text = latin1(file)
  const at = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1])
  const [, count] = /^xref\n0 (\d+)\n/.exec(text.slice(at))!
  const rows = text.slice(at).split('\n').slice(2, 2 + Number(count))
  const objects = rows.slice(1).map((r, i) => {
    expect(r).toHaveLength(19)
    const from = Number(r.slice(0, 10)), end = text.indexOf('\nendobj', from)
    expect(text.slice(from, from + 12)).toMatch(new RegExp(`^${i + 1} 0 obj\n`))
    return { from: text.indexOf('\n', from) + 1, body: text.slice(text.indexOf('\n', from) + 1, end) }
  })
  const stream = (n: number) => {
    const { from, body } = objects[n - 1], start = body.indexOf('\nstream\n') + 8
    const size = Number(/\/Length (\d+)/.exec(body)![1])
    expect(body.slice(start + size)).toBe('\nendstream')
    const raw = file.subarray(from + start, from + start + size)
    return body.includes('/FlateDecode') ? unzlibSync(raw) : raw
  }
  return { text, objects, stream, trailer: text.slice(text.lastIndexOf('trailer')) }
}

/** All text of a page, taken through fonts and ToUnicode maps as copying does. */
function copied(pdf: ReturnType<typeof open>, page: number) {
  const kids = [.../\/Kids \[(.*?)\]/.exec(pdf.text)![1].matchAll(/(\d+) 0 R/g)].map(m => Number(m[1]))
  const body = pdf.objects[kids[page] - 1].body
  const resources = pdf.objects[Number(/\/Resources (\d+)/.exec(body)![1]) - 1].body
  const maps = new Map([...resources.matchAll(/\/(F\w+) (\d+) 0 R/g)].map(([, tag, n]) => {
    const cmap = latin1(pdf.stream(Number(/\/ToUnicode (\d+)/.exec(pdf.objects[Number(n) - 1].body)![1])))
    return [tag, new Map([...cmap.matchAll(/<(\w{4})> <(\w+)>/g)].map(m => [m[1], String.fromCharCode(...m[2].match(/.{4}/g)!.map(h => parseInt(h, 16)))]))]
  }))
  return latin1(pdf.stream(Number(/\/Contents (\d+)/.exec(body)![1]))).split('\n').flatMap(l => {
    const m = /^BT \/(F\w+) .* Tm (.*) (?:TJ|Tj) ET$/.exec(l)
    return m ? [[...m[2].matchAll(/<(\w+)>/g)].map(h => h[1].match(/.{4}/g)!.map(g => maps.get(m[1])!.get(g)).join('')).join('')] : []
  })
}

const LINES = ['Çekici plakası ve İĞÜŞÖ ığüşöç', 'Größe überprüft, Straße „Müller“', 'Погрузка: Москва, жёлтый груз', '12.345,60 kg × 3 = 95,8 % – 7,20 m³ ≤ 8,00 m³', 'Łódź, Česká, Györ, Craiova Ș']
const page = (): Page => {
  const p = new Press(fonts)
  p.open(false, true)
  LINES.forEach((l, i) => p.text(60, 60 + 20 * i, l, { face: (['sans', 'sans-bold', 'narrow', 'narrow-bold'] as const)[i % 4], size: 11 }))
  p.rect(50, 200, 100, 40, { fill: '#eef2fd', line: '#1f3fc8', width: 0.5 })
  return p.page
}

describe('fonts', () => {
  it('have every letter of the languages goods travel through', () => {
    const letters = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZabcçdefgğhıijklmnoöprsştuüvyzQWXqwxÄäß0123456789 ĄąĆćĘęŁłŃńŚśŹźŻżČčĎďĚěŇňŘřŠšŤťŮůŽžŐőŰűĂăÂâÎîȘșȚțĐđАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюяІіЇїЄєҐґ.,;:!?()[]/%&+−–—×·…„“”‘’°²³€≤≥←→#@№'
    for (const f of Object.values(fonts)) expect([...letters].filter(c => !f.glyph(c.codePointAt(0)!)), f.name).toEqual([])
  })
  it('keep figures of the narrow faces in columns', () => {
    for (const f of [fonts.narrow, fonts['narrow-bold']]) expect(new Set([...'0123456789'].map(c => f.advance(f.glyph(c.charCodeAt(0))))).size).toBe(1)
  })
  it('kern in both directions of reading the table', () => {
    const plain = (s: string) => [...s].reduce((w, c) => w + fonts.sans.shape(c).width, 0)
    expect(fonts.sans.shape('To').width).toBeLessThan(plain('To'))
    expect(fonts.sans.shape('HH').width).toBeCloseTo(plain('HH'), 6)
  })
  it('make subsets with correct checksums', () => {
    const part = fonts.sans.subset([fonts.sans.glyph(65), fonts.sans.glyph(0x15f)])
    expect(part.length).toBeLessThan(12000)
    const v = new DataView(part.buffer, part.byteOffset)
    let sum = 0
    for (let i = 0; i < part.length; i += 4) sum = (sum + v.getUint32(i)) >>> 0
    expect(sum).toBe(0xb1b0afba)
  })
  it('drop what would break a line of text', () => { expect(clean('a\u0000b\tc\u202Ed\u0065\u0301')).toBe('ab cdé') })
})

describe('pdf', () => {
  it('has a sound cross reference table and streams of the stated length', () => {
    const pdf = open(writePdf([page(), page()], fonts, new Map(), info, [{ title: 'Birinci', page: 0 }, { title: 'İkinci', page: 1 }]))
    expect(pdf.text.startsWith('%PDF-1.7\n')).toBe(true)
    expect(pdf.trailer).toContain(`/Size ${pdf.objects.length + 1}`)
    pdf.objects.forEach((o, i) => { if (o.body.includes('\nstream\n')) pdf.stream(i + 1) })
    expect(pdf.text).toMatch(/\/Type \/Pages \/Count 2/)
    expect(pdf.text).toMatch(/\/PageLabels/)
    // Every reference points at an object that is there.
    for (const m of pdf.objects.map(o => o.body.split('\nstream\n')[0]).join('\n').matchAll(/(\d+) 0 R/g)) expect(Number(m[1])).toBeLessThanOrEqual(pdf.objects.length)
  })
  it('gives back Turkish, German and Russian text when it is copied', () => {
    expect(copied(open(writePdf([page()], fonts, new Map(), info)), 0)).toEqual(LINES)
  })
  it('states the widths of the embedded font', () => {
    const { text } = open(writePdf([page()], fonts, new Map(), info))
    const cid = /\/BaseFont \/\w+\+SofiaSans-Regular \/CIDSystemInfo.*?\/W \[(.*?)\] \/CIDToGIDMap/s.exec(text)![1]
    for (const [, first, list] of cid.matchAll(/(\d+) \[([^\]]+)\]/g)) list.split(' ').forEach((w, i) => expect(Number(w)).toBeCloseTo((fonts.sans.advance(Number(first) + i) * 1000) / fonts.sans.upm, 1))
  })
  it('puts greys on the black toner alone', () => {
    const p = page()
    p.ops = [{ k: 'rect', x: 0, y: 0, w: 10, h: 10, fill: '#808080', line: '#000000' }]
    const pdf = open(writePdf([p], fonts, new Map(), info))
    const content = latin1(pdf.stream(Number(/\/Contents (\d+)/.exec(pdf.text)![1])))
    expect(content).toContain('0.502 g')
    expect(content).toContain('0 G')
    expect(content).not.toMatch(/rg|RG/)
  })
  it('takes JPEG files as they are, plain pictures and words set as dots', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xd9])
    const pictures = new Map<string, Picture>([['a', { w: 1, h: 1, jpeg }], ['b', { w: 2, h: 1, pixels: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]) }], ['c', { w: 9, h: 1, bits: new Uint8Array([0x81, 0x80]), color: '#1f3fc8' }]])
    const p = page()
    p.ops.push(...['a', 'b', 'c', 'missing'].map(id => ({ k: 'picture' as const, x: 0, y: 0, w: 5, h: 5, id, ...(id === 'c' ? { text: '上海' } : {}) })))
    const pdf = open(writePdf([p], fonts, pictures, info))
    expect(pdf.text).toMatch(/\/DeviceGray \/Filter \/DCTDecode \/Length 23/)
    const stream = (what: RegExp) => pdf.stream(pdf.objects.findIndex(o => what.test(o.body)) + 1)
    expect([...stream(/\/Width 2 .*\/DeviceRGB/)]).toEqual([255, 0, 0, 0, 0, 255])
    expect([...stream(/\/ImageMask true/)]).toEqual([0x81, 0x80])
    expect(latin1(stream(/\/Contents|^<<  \/Filter/))).toMatch(/0\.122 0\.247 0\.784 rg\n\/Span <<\/ActualText <feff4e0a6d77>>> BDC/)
  })
  it('lets a text shine through and names the colours of that page only', () => {
    const over = page()
    over.ops.push({ k: 'text', x: 100, y: 300, s: 'Deneme', face: 'sans-bold', size: 64, color: '#1f3fc8', turn: 35, alpha: 0.13 })
    const pdf = open(writePdf([page(), over], fonts, new Map(), info))
    expect(pdf.text).toContain('/ExtGState << /A13 << /ca 0.13 >> >>')
    expect(pdf.text.match(/\/Group << \/S \/Transparency/g)).toHaveLength(1)
    expect(latin1(pdf.stream(Number(/\/Contents (\d+) 0 R \/Group/.exec(pdf.text)![1])))).toMatch(/q \/A13 gs\nBT .* ET\nQ$/)
    expect(copied(pdf, 1)).toContain('Deneme')
  })
  it('is the same file for the same content', () => {
    expect(writePdf([page()], fonts, new Map(), info)).toEqual(writePdf([page()], fonts, new Map(), info))
  })
})
