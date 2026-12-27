// What the shared style of the pages owes a narrow phone: tables that show that they go on,
// numbers that keep their units, fields in a row, drawings that can be read, and buttons a
// finger can hit.
import type { Locator, Page } from 'playwright/test'
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })

const open = async (page: Page, path: string, width = 320) => {
  await page.setViewportSize({ width, height: 700 })
  await page.goto(path)
  await page.waitForFunction(() => document.documentElement.dataset.ready)
}

/** The colour of one point of an element as it is painted: x from its left edge, or from its
 *  right one when negative, y from its top. */
async function colour(page: Page, of: Locator, x: number, y: number) {
  const shot = (await of.screenshot({ scale: 'css' })).toString('base64')
  const clean = await page.context().newPage()
  const out = await clean.evaluate(async ([data, x, y]) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!
    c.drawImage(img, 0, 0)
    return [...c.getImageData((x as number) < 0 ? img.width + (x as number) : (x as number), y as number, 1, 1).data].slice(0, 3)
  }, [shot, x, y] as const)
  await clean.close()
  return out
}
const white = (c: number[]) => c.every(v => v > 250)

test('a table wider than its place shows where it goes on, and its first column stays @phone', async ({ program, page }) => {
  await open(page, '/tir-dorse-olculeri/')
  const table = page.getByRole('region', { name: 'Kamyon ölçüleri tablosu' })
  await table.scrollIntoViewIfNeeded()
  const first = table.locator('tbody th').first(), at = (await first.boundingBox())!
  // A blank point of the first row of figures: above the writing, beside an edge.
  const row = (await first.boundingBox())!.y - (await table.boundingBox())!.y + 3
  const right = () => colour(page, table, -4, row), left = () => colour(page, table, at.width + 5, row)
  const scroll = (share: number) => table.evaluate((e, s) => { e.scrollLeft = s * (e.scrollWidth - e.clientWidth) }, share)
  expect(white(await right()), 'a shade on the right at the start').toBe(false)
  expect(white(await left()), 'none on the left at the start').toBe(true)
  await scroll(0.5)
  expect(white(await right())).toBe(false)
  expect(white(await left())).toBe(false)
  expect((await first.boundingBox())!.x).toBeCloseTo(at.x, -1)
  await scroll(1)
  expect(white(await right()), 'none on the right at the end').toBe(true)
  expect(white(await left())).toBe(false)
  await program.fitsWidth()
})

// The column that stays is given no more width than its table has to spare: these fit, and go on fitting.
for (const [path, width] of [['/konteynere-kac-koli-sigar/', 360], ['/tira-kac-palet-sigar/', 390], ['/palete-koli-dizme/', 360]] as const) {
  test(`${path}: the first table is whole at ${width} px @phone`, async ({ page }) => {
    await open(page, path, width)
    expect(await page.locator('.scroll').first().evaluate(e => e.scrollWidth - e.clientWidth)).toBe(0)
  })
}

for (const path of ['/konteynere-kac-koli-sigar/', '/tira-kac-palet-sigar/', '/konteynere-kac-palet-sigar/', '/palete-koli-dizme/']) {
  test(`${path} keeps numbers with their units and fields in line at 320 px @phone`, async ({ program, page }) => {
    await open(page, path)
    const faults = await page.evaluate(() => {
      const out: string[] = []
      for (const v of document.querySelectorAll('.tool .cell > .value')) {
        if (v.getBoundingClientRect().height > parseFloat(getComputedStyle(v).lineHeight) * 1.5) out.push(`two lines: ${v.textContent}`)
        if (v.scrollWidth > v.clientWidth + 1) out.push(`cut off: ${v.textContent}`)
      }
      for (const form of document.querySelectorAll('.tool .form')) {
        const rows = new Map<number, number[]>()
        for (const f of form.querySelectorAll(':scope > .field')) {
          const box = f.getBoundingClientRect(), value = f.querySelector('input, select')!.getBoundingClientRect()
          rows.set(Math.round(box.top), [...(rows.get(Math.round(box.top)) ?? []), value.bottom])
        }
        for (const bottoms of rows.values()) if (Math.max(...bottoms) - Math.min(...bottoms) > 2) out.push(`values of a row at ${bottoms.map(Math.round)}`)
      }
      return out
    })
    expect(faults).toEqual([])
    await program.fitsWidth()
  })
}

for (const path of ['/konteyner-olculeri/', '/tir-dorse-olculeri/']) {
  test(`${path}: the writing in the drawings is 11 px or more @phone`, async ({ page }) => {
    await open(page, path)
    const sizes = await page.locator('.outline svg').evaluateAll(all => all.map(s => (parseFloat(getComputedStyle(s).fontSize) * s.getBoundingClientRect().width) / (s as SVGSVGElement).viewBox.baseVal.width))
    expect(sizes.length).toBeGreaterThan(3)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11)
  })
}

test('nothing in the bar is pushed off the screen, whatever its width @phone', async ({ page }) => {
  for (const path of ['/', '/en/', '/de/', '/konteynere-kac-koli-sigar/']) {
    await open(page, path)
    const off: string[] = []
    for (let width = 320; width <= 1100; width += width < 540 ? 11 : 40) {
      await page.setViewportSize({ width, height: 700 })
      const most = await page.locator('.top').evaluate(top => Math.max(...[...top.querySelectorAll(':scope > *, :scope > details > summary')].filter(e => e.checkVisibility()).map(e => e.getBoundingClientRect().right)) - innerWidth)
      if (most > 0) off.push(`${width} px: ${most}`)
    }
    expect(off, path).toEqual([])
  }
})

test('what a finger has to hit in the bar is 44 px @phone', async ({ page }) => {
  for (const width of [320, 390]) {
    await open(page, '/konteynere-kac-koli-sigar/', width)
    for (const at of ['.top-mark', '.top .btn.call', '.top-menu summary', '.foot h2 a']) {
      const box = (await page.locator(at).boundingBox())!
      expect(Math.min(box.width, box.height), `${at} at ${width}`).toBeGreaterThanOrEqual(44)
    }
  }
})
