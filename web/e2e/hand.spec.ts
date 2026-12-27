import { LIBRARY } from '../src/data/vehicles'
import { LEGAL } from '../src/data/rules'
import { pack } from '../src/io/link'
import { PAPERS } from '../src/state/doc'
import { expect, test } from './kit'

test('moving by hand can be looked into, undone and given up without moving anything', async ({ program, page }) => {
  await program.open()
  await program.planned()
  const was = await program.blocks()
  const start = async () => {
    await page.locator('button.hand').click()
    if (program.phone) await expect(program.panel).toContainText('Elle düzenleme')
  }
  await start()
  await page.getByRole('button', { name: 'Bitti', exact: true }).last().click()
  await expect(program.panel).not.toContainText('yerinde kalıyor')
  expect(await program.blocks()).toEqual(was)

  await start()
  await program.panel.getByRole('button', { name: 'Sonraki bloğu seç' }).click()
  await expect(program.panel).toContainText('Blok 1 /')
  await program.panel.getByRole('button', { name: 'Dışarı al', exact: true }).click()
  await expect(program.panel.getByRole('button', { name: 'Koy' })).toBeVisible()
  await program.panel.getByRole('button', { name: 'Otomatik plana dön' }).click()
  await program.planned()
  await expect.poll(() => program.blocks()).toEqual(was)
})

test('a suggestion for the free room adds its pieces once, however often it is pressed', async ({ program }) => {
  await program.open()
  await program.planned()
  const add = program.panel.locator('.still-fits li').first()
  await expect(program.panel.locator('.still-fits h3 small')).toHaveCount(0, { timeout: 40_000 })
  const more = Number((await add.locator('b').innerText()).replace(/\D/g, ''))
  await add.getByRole('button').dblclick()
  await expect(program.panel).toContainText((1060 + more).toLocaleString('tr-TR'))
  await expect(program.panel).toContainText('Tek araç yetiyor')
  await expect(program.panel).not.toContainText('Sığmayan')
})

/** A 40' container with a carton at the front wall and two pallets behind it. */
const pallets = () => {
  const goods = (id: string, name: string, kind: 'carton' | 'pallet', high: number, qty: number) =>
    ({ id, name, kind, size: [1200, 800, high] as [number, number, number], weight: 200, qty, turn: 'fixed' as const, topLoad: null, floorOnly: false, stop: 0, color: kind === 'pallet' ? 1 : 0 })
  const { vehicle } = LIBRARY.find(e => e.vehicle.id === 'cnt-40dc')!
  const at = (item: number, x: number, high: number) => ({ item, pos: [x, 0, 0] as [number, number, number], unit: [1200, 800, high] as [number, number, number], n: [1, 1, 1] as [number, number, number] })
  const stats = { pieces: 0, volume: 0, fill: 0, weight: 0, weightFill: 0, length: 0, cog: [0, 0, 0] as [number, number, number], axles: [], issues: [] }
  return pack({
    nos: [1], papers: { ...PAPERS }, legal: LEGAL, securing: {}, lang: 'tr',
    load: { name: 'Palet denemesi', stops: [], items: [goods('k', 'Koli', 'carton', 400, 1), goods('p', 'Palet', 'pallet', 1190, 2)], fleet: [{ vehicle: { ...vehicle, name: '40’ konteyner' }, count: 1, cost: 0 }], rules: { gap: 0, keepOrder: true, useAxles: false, support: 0.75, level: 5 } },
    plan: { vehicles: [{ fleet: 0, groups: [at(0, 0, 400), at(1, 3000, 1190), at(1, 6000, 1190)], stats }], left: [] },
  })
}

test('a pallet set on cartons or stacked above the door by hand gets a warning', async ({ program, page }) => {
  await program.open('./#p=' + pallets())
  await program.tab('Özet').click()
  await expect(program.panel).toContainText('Doluluk')
  await expect(program.panel).not.toContainText('Palet, koli ya da başka yükün')
  await page.locator('button.hand').click()
  for (let k = 0; k < 3; k++) await program.panel.getByRole('button', { name: 'Sonraki bloğu seç' }).click()
  await expect(program.panel).toContainText('Blok 3 / 3')
  const distance = program.field('Ön duvardan')
  const to = async (cm: string) => { await distance.fill(cm); await distance.blur() }
  const up = () => program.panel.getByRole('button', { name: 'Üst düzeye kaldır' }).click()
  // Onto the carton.
  await to('0')
  await up()
  await expect(program.panel).toContainText('Palet, koli ya da başka yükün üstünde duruyor')
  // Onto the other pallet: 2 x 119 cm, and the door is 227,5 cm high.
  await to('300')
  await up()
  await expect(program.panel).toContainText('Üst üste paletler kapıdan yüksek: 238 cm, kapı 227,5 cm')
  await expect(program.panel).not.toContainText('başka yükün')
  // One of the two alone leaves nothing to say.
  await program.panel.getByRole('button', { name: 'Kat: Bir azalt' }).click()
  await expect(program.panel).not.toContainText('kapıdan yüksek')
})
