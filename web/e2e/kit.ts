// What the tests share: a page that fails on any error in the console, and a few moves that
// are the same on a desk and on a phone.
import { test as base, expect, type BrowserContext, type Locator, type Page } from 'playwright/test'

/** The public site has a server of its own (playwright.config.ts): test.use({ baseURL: SITE }). */
export const SITE = `http://127.0.0.1:${Number(process.env.SITE_PORT ?? 4174)}`

/** The missing 3D view is wanted here (playwright.config.ts). */
const EXPECTED = /WebGL|GPU stall|ReadPixels/

/** A browser in which the program has been open before: the tour of the first visit stands in front
 *  of everything. */
const known = (c: BrowserContext) => c.addInitScript(() => { try { localStorage.setItem('loadplan.tour', '"seen"') } catch { /* a page without storage */ } })

export const test = base.extend<{ program: Program; newcomer: boolean }>({
  newcomer: [false, { option: true }],
  context: async ({ context, newcomer }, use) => {
    if (!newcomer) await known(context)
    await use(context)
  },
  program: async ({ page, isMobile }, use) => {
    const faults: string[] = []
    page.on('pageerror', e => faults.push(String(e.stack ?? e)))
    page.on('console', m => { if (m.type() === 'error' && !EXPECTED.test(m.text())) faults.push(m.text()) })
    await use(new Program(page, !!isMobile))
    expect(faults, 'errors in the console').toEqual([])
  },
})
export { expect }

export class Program {
  constructor(readonly page: Page, readonly phone: boolean) {}

  /** Opens the program; without an address, with its sample shipment. */
  async open(at = './') {
    await this.page.goto(at)
    await this.page.waitForFunction(() => document.documentElement.dataset.ready)
  }

  get panel(): Locator { return this.page.locator('#panel') }
  tab(name: string) { return this.page.getByRole('tab', { name, exact: true }) }

  /** A field of a form by the exact word above it. */
  field(name: string) {
    return this.page.locator('.field').filter({ has: this.page.locator('.label').getByText(name, { exact: true }) }).locator('input, select, textarea')
  }

  /** The goods list: always there on a desk, a tab of its own on a phone. */
  async goods(): Promise<Locator> {
    if (this.phone) await this.tab('Yük').click()
    return this.page.locator('.left')
  }

  /** Waits until a plan is on screen and no better one is being looked for. */
  async planned() {
    await this.tab('Özet').click()
    await expect(this.panel).toContainText('Doluluk')
    const search = this.page.locator('.search')
    const stop = search.getByRole('button', { name: 'Durdur' })
    // The search may end by itself in the meantime.
    if (await stop.isVisible().catch(() => false)) await stop.click({ timeout: 3000 }).catch(() => {})
    await expect(search).toContainText(/saniyede bulundu|Daha önce bulunan plan/, { timeout: 40_000 })
  }

  /** Where every block of the open vehicle lies, seen from the side and from above, as
   *  shares of the hold: the same on a large and on a small screen. */
  blocks() {
    return this.page.locator('.drawing-hold').evaluateAll(holds => holds.filter((_, i) => i % 2 === 0).slice(0, 2).flatMap((hold, view) => {
      const of = (e: Element, k: string) => Number(e.getAttribute(k)), w = of(hold, 'width'), h = of(hold, 'height')
      return [...hold.parentElement!.querySelectorAll('.drawing-block')].map(r =>
        [view, ...[of(r, 'x') / w, of(r, 'y') / h, of(r, 'width') / w, of(r, 'height') / h].map(n => n.toFixed(3)), r.getAttribute('fill')].join(' '))
    }).sort())
  }

  /** A command of the top bar; what has no room there stands in the menu. */
  async command(name: string) {
    const direct = this.page.locator('header').getByRole('button', { name, exact: true })
    if (await direct.isVisible().catch(() => false)) await direct.click()
    else await this.menu(name)
  }

  async menu(entry: string) {
    await this.page.getByRole('button', { name: 'Menü' }).click()
    await this.page.locator('.menu-list').getByRole('button', { name: entry }).click()
  }

  /** Nothing may stick out to the side, not even where the page hides it. */
  async fitsWidth() {
    const out = await this.page.evaluate(() => [...document.body.querySelectorAll('*')].filter(e => {
      // What a closed menu holds has a place, but nobody sees it.
      if (!e.checkVisibility()) return false
      const r = e.getBoundingClientRect()
      if (!r.width || !r.height || (r.right <= innerWidth + 1 && r.left >= -1) || e.closest('svg, canvas')) return false
      // What stands in a scroller of its own is reached by scrolling.
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return false
      return true
    }).slice(0, 5).map(e => `${e.tagName}.${e.className} ${(e.textContent ?? '').slice(0, 40)}`))
    expect(out, 'wider than the screen').toEqual([])
  }
}
