// Whose name stands on what leaves the program: the video and the Excel file carry the name
// that was typed for the papers, and where none was, the program's own.
import { unzipSync } from 'fflate'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { NAME } from '../src/brand'
import type { Job } from '../src/film/reel'
import type { OutSheet } from '../src/io/xlsx'

vi.mock('../src/scene/stage', () => {
  class Stage {
    cargo = { setStep() {} }
    layout = { hold: [13.6, 2.45, 2.7], bed: 1.1, nose: -2, tail: 14 }
    renderer = { forceContextLoss() {} }
    canvas = {}
    byHand() {} theme() {} setNames() {} setVehicle() {} setCargo() {} touch() {} shoot() {} dispose() {}
  }
  return { LIGHT: {}, Stage }
})

/** Every text the film draws, and how many pictures it draws besides the 3D view. */
let texts: string[] = [], pictures: unknown[] = []
const pen = new Proxy({} as Record<string, unknown>, {
  get: (o, k: string) => k === 'fillText' ? (s: string) => texts.push(s) : k === 'measureText' ? (s: string) => ({ width: s.length * parseInt(String(o.font).replace(/^\d+ /, '')) * 0.5 })
    : k === 'drawImage' ? (i: unknown) => pictures.push(i) : k in o ? o[k] : () => {},
  set: (o, k: string, v) => { o[k] = v; return true },
})
const canvas = () => ({ width: 0, height: 0, getContext: () => pen })

beforeAll(() => {
  vi.stubGlobal('document', { createElement: canvas, fonts: { load: async () => [] }, addEventListener() {} })
  vi.stubGlobal('Image', class { naturalWidth = 300; naturalHeight = 100; src = ''; decode = async () => {} })
})

const firms = async () => (await import('../src/report/brand')).letterhead

async function film(firm: Job['firm'], tall = false) {
  ;(await import('../src/i18n')).lang.value = 'tr'
  const [{ Reel }, demo] = await Promise.all([import('../src/film/reel'), import('../src/data/demo')])
  const d = demo.demo()
  const group = { item: 0, pos: [0, 0, 0], unit: [600, 400, 400], n: [2, 2, 2] }
  const plan = { groups: [group], stats: { pieces: 8, weight: 100, fill: 0.1 } }
  const job = { load: { name: 'Sevkiyat', items: d.items, stops: [] }, plan, type: d.fleet[0].vehicle, at: 0, of: 1, pace: 'short', tall, firm } as unknown as Job
  const reel = await new Reel(job, canvas() as unknown as HTMLCanvasElement).ready()
  texts = []
  pictures = []
  reel.draw(reel.script.long / 2)
  return { texts, pictures }
}

describe('whose name it is', () => {
  it('is the one typed for the report, and nobody\u2019s where there is neither name nor logo', async () => {
    const letterhead = await firms(), logo = 'data:image/png;base64,AA'
    expect(letterhead({ company: ' Yıldız Tekstil ', logo: null })).toEqual({ company: 'Yıldız Tekstil', logo: null })
    expect(letterhead({ company: '', logo })).toEqual({ company: '', logo })
    expect(letterhead({ company: ' ', logo: null })).toBeNull()
  })

  it('heads the video with the firm and names the program at the foot', async () => {
    const { texts, pictures } = await film({ company: 'Yıldız Tekstil', logo: 'data:image/png;base64,AA' })
    expect(texts).toContain('Yıldız Tekstil')
    expect(texts).not.toContain(NAME)
    expect(texts.filter(t => t.includes(NAME))).toEqual([`${NAME} ile hazırlandı`])
    // The 3D view and the logo.
    expect(pictures).toHaveLength(2)
  })

  it('does not cut a long legal name short, in a wide film or an upright one', async () => {
    const company = 'Uzun İsimli Tekstil Sanayi ve Dış Ticaret Limited Şirketi', firm = { company, logo: 'data:image/png;base64,AA' }
    expect((await film(firm)).texts).toContain(company)
    for (const logo of [firm.logo, null]) {
      const upright = (await film({ company, logo }, true)).texts
      expect(upright.filter(t => company.includes(t) && t.length > 9).join(' ')).toBe(company)
    }
  })

  it('leaves the video of a program nobody has set up as it was', async () => {
    const free = await film(null)
    expect(free.texts.filter(t => t.includes(NAME))).toEqual([NAME])
    expect(free.pictures).toHaveLength(1)
  })

  it('stands in the Excel file: above the foot line, over the printed pages and as the author', async () => {
    const [{ workbook }, { openBook, writeXlsx }, { demo }, { gather, understand }] = await Promise.all([
      import('../src/io/workbook'), import('../src/io/xlsx'), import('../src/data/demo'), import('../src/io/detect'),
    ])
    const now = new Date('2026-12-25T10:00:00Z')
    ;(await import('../src/i18n')).lang.value = 'tr'
    const read = (sheets: OutSheet[], title: string, firm: string) => {
      const data = writeXlsx(sheets, title, now, firm), files = unzipSync(data)
      const part = (p: string) => new TextDecoder().decode(files[p])
      return { data, core: part('docProps/core.xml'), app: part('docProps/app.xml'), page: part('xl/worksheets/sheet1.xml') }
    }
    const d = demo()
    const { sheets, title } = workbook(d, null, { goods: true, vehicles: false, order: false }, now, false, 'Yıldız & Oğlu')
    expect(sheets[0].notes!.slice(-2)).toEqual(['Yıldız & Oğlu', expect.stringContaining(`${NAME} ile hazırlandı`)])
    const mine = read(sheets, title, 'Yıldız & Oğlu')
    expect(mine.core).toContain('<dc:creator>Yıldız &amp; Oğlu</dc:creator>')
    expect(mine.app).toContain(`<Application>${NAME}</Application>`)
    // The firm on a line of its own, the shipment whole below it.
    expect(mine.page).toContain(`<oddHeader>&amp;LYıldız &amp;&amp; Oğlu\n${title}&amp;R`)
    // The list still reads back, without a line for the firm among the goods.
    const [grid] = openBook(mine.data)
    expect(gather(grid, understand(grid)).rows.flatMap(r => r.good ?? [])).toHaveLength(d.items.length)

    const plain = workbook(d, null, { goods: true, vehicles: false, order: false }, now)
    expect(read(plain.sheets, plain.title, '').core).toContain(`<dc:creator>${NAME}</dc:creator>`)
  })
})
