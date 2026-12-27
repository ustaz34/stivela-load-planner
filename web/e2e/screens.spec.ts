// The frame of the program on screens that are low or narrow.
import { expect, test, type Program } from './kit'

// A phone held sideways, small and large, and a laptop at 200 % zoom.
for (const [width, height] of [[568, 320], [683, 384], [844, 390], [915, 412]]) {
  test(`at ${width} by ${height} the drawing and the panel stand beside each other`, async ({ program, page }) => {
    await page.setViewportSize({ width, height })
    await program.open()
    await program.tab('Özet').click()
    await expect(program.panel).toContainText('Doluluk')
    const panel = (await program.panel.boundingBox())!, stage = (await page.locator('#stage').boundingBox())!
    expect(panel.height).toBeGreaterThan(height / 2)
    expect(stage.width).toBeGreaterThan(width / 3)
    expect(stage.height).toBeGreaterThan(height / 2)
    expect(panel.x).toBeGreaterThanOrEqual(stage.x + stage.width - 1)
    await program.fitsWidth()
    // The goods list has its tab there, whatever the width.
    await program.tab('Yük').click()
    await expect(page.locator('.left')).toBeVisible()
  })
}

test('no panel lengthens the page, and held sideways the whole menu is on the screen', async ({ program, page }) => {
  await program.open()
  await program.tab('Koli').click()
  await expect(page.locator('.carton-map')).toBeVisible({ timeout: 40_000 })
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0)
  await page.setViewportSize({ width: 844, height: 390 })
  await page.getByRole('button', { name: 'Menü' }).click()
  await expect(page.locator('.menu-list').getByRole('button', { name: 'hakkında' })).toBeInViewport({ ratio: 1 })
})

test('an open item gets most of a phone, and a list opens from anywhere in its cell @phone', async ({ program, page }) => {
  await program.open()
  const goods = await program.goods()
  await goods.getByRole('button', { name: /^Tişört/ }).click()
  await expect(page.locator('.sequence')).toBeHidden()
  expect((await goods.boundingBox())!.height).toBeGreaterThan(page.viewportSize()!.height / 2)
  // A tap on the word above a list only focuses it, so the list itself has to lie there.
  const word = goods.locator('.field > .label').getByText('Durak', { exact: true })
  await word.scrollIntoViewIfNeeded()
  const at = (await word.boundingBox())!
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [at.x + 4, at.y + at.height / 2])).toBe('SELECT')
})

test('goods left out are in the heading, and a screen reader is told of them', async ({ program, page }) => {
  await program.open()
  const goods = await program.goods()
  await goods.getByRole('button', { name: /^Kot pantolon/ }).click()
  await goods.getByLabel('Adet').fill('1500')
  await goods.getByLabel('Sayı').fill('1')
  await program.tab('Özet').click()
  await expect(program.panel.getByRole('heading', { level: 2 }).first()).toContainText('parça sığmadı', { timeout: 40_000 })
  await expect(program.panel).not.toContainText('Tek araç yetiyor')
  await expect(page.locator('.announcer')).toContainText('parça sığmadı')
})

test('arranging by hand keeps the keyboard where it was', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await page.getByRole('button', { name: 'Elle düzenle' }).first().focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.hand').getByRole('button', { name: 'Bitti' })).toBeFocused()
  // No 3D view here: nothing that asks to drag.
  await expect(program.panel).toContainText('sürüklenemez')
  await page.keyboard.press('Enter')
  await expect(page.locator('button.hand')).toBeFocused()
})

test('goods that the door keeps out are said to be kept out by the door', async ({ program, page }) => {
  await program.open()
  await program.planned()
  const goods = await program.goods()
  await goods.getByRole('button', { name: 'Araç seç' }).click()
  await page.getByRole('dialog').getByRole('listitem').filter({ hasText: '40’ konteyner12,03' }).getByRole('button', { name: 'Kullan' }).click()
  await goods.getByRole('button', { name: 'Kalem ekle' }).click()
  await goods.getByLabel('Uzunluk').fill('200')
  await goods.getByLabel('Genişlik').fill('100')
  await goods.getByLabel('Yükseklik').fill('233')
  await goods.getByText('Dik kalır', { exact: true }).click()
  await goods.getByLabel('Adet').fill('2')
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('kapıdan geçmiyor (kapı 2,34 m × 2,28 m)', { timeout: 40_000 })
})

const trailer = { count: 1, cost: 0, vehicle: { id: 't', name: 'TIR', kind: 'semi', look: 'tilt', inner: [13600, 2480, 2700], payload: 24500, tare: 6700 } }
const file = async (program: Program, items: object[]) => {
  const { page } = program
  await program.menu('Dosyalar')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('dialog').getByRole('button', { name: 'Dosyadan aç' }).click()])
  await chooser.setFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ name: 'A', stops: [], fleet: [trailer], items })) })
}

test('goods the planner refuses do not stand beside the plan of the goods before', async ({ program, page }) => {
  await program.open()
  await program.planned()
  await file(program, [{ name: 'Koli', size: [600, 400, 400], weight: 10, qty: 70_000, kind: 'carton' }])
  await expect(page.locator('.failure')).toContainText('en çok 60.000')
  await program.tab('Özet').click()
  await expect(program.panel).not.toContainText('Doluluk')
  await expect(program.panel.locator('.panel-empty')).toBeHidden()
  await program.command('Paylaş')
  await expect(page.getByRole('dialog')).toContainText('en çok 60.000')
})

test('with a weight missing the checks do not say that nothing was found', async ({ program, page }) => {
  await program.open()
  await file(program, [{ name: 'Makine', size: [1200, 800, 1400], weight: 0, qty: 4, kind: 'pallet' }])
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('Ağırlığı girilmemiş kalem var: Makine')
  await expect(program.panel).not.toContainText('Sorun bulunmadı')
})

test('what is chosen can be told apart in the high contrast of Windows @desktop', async ({ program, page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await program.open()
  await program.planned()
  await program.tab('Denge').click()
  const back = (at: string) => page.locator(at).first().evaluate(e => getComputedStyle(e).backgroundColor)
  for (const [on, off] of [['.tabs [aria-selected="true"]', '.tabs [aria-selected="false"]'], ['.seg > [aria-pressed="true"]', '.seg > [aria-pressed="false"]'], ['.balance-bar .load', '.balance-bar']]) expect(await back(on), on).not.toBe(await back(off))
})

test('on a slow machine the 3D view is never empty while it moves @3d', async ({ program, page }) => {
  // Without a GPU the picture gets coarser while it moves and sharp again at rest. Each change of
  // size empties the canvas: at the end of a frame it must have been drawn since.
  await page.addInitScript(() => {
    const told = Object.assign(window, { sizes: new Set<number>(), empty: 0 }), size = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')!
    let stale: HTMLCanvasElement | null = null
    Object.defineProperty(HTMLCanvasElement.prototype, 'width', { ...size, set(this: HTMLCanvasElement, v: number) {
      size.set!.call(this, v)
      if (!this.closest('.stage')) return
      told.sizes.add(v)
      stale = this
      queueMicrotask(() => { if (stale) told.empty++; stale = null })
    } })
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
      const draw = WebGL2RenderingContext.prototype[name] as (...a: unknown[]) => void
      Object.assign(WebGL2RenderingContext.prototype, { [name](this: WebGL2RenderingContext, ...a: unknown[]) { if (this.canvas === stale) stale = null; draw.apply(this, a) } })
    }
  })
  await page.setViewportSize({ width: 780, height: 900 })
  await program.open()
  await program.planned()
  for (const view of [1, 2, 4, 0]) {
    await page.locator('.views button').nth(view).click()
    await page.waitForTimeout(1500)
  }
  const { sizes, empty } = await page.evaluate(() => { const w = window as unknown as { sizes: Set<number>; empty: number }; return { sizes: [...w.sizes], empty: w.empty } })
  expect(sizes.length, `coarse and sharp: ${sizes}`).toBeGreaterThan(1)
  expect(empty).toBe(0)
})
