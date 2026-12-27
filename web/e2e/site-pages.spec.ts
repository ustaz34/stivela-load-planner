// What holds for every page of the site: it opens without a fault, fits the narrowest phone,
// says to search engines what it is, and none of its links leads nowhere.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { readdirSync } from 'node:fs'
import { expect, SITE, test } from './kit'

test.use({ baseURL: SITE })

const pages: string[] = readdirSync(new URL('../dist-site', import.meta.url), { recursive: true })
  .filter((f: string) => /(^|\/)index\.html$/.test(f) && !/^(program|assets)\//.test(f)).map((f: string) => `/${f.replace(/index\.html$/, '')}`).toSorted()

for (const path of pages) {
  test(`${path} opens and fits`, async ({ program, page }) => {
    await page.goto(path)
    await page.waitForFunction(() => document.documentElement.dataset.ready)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await program.fitsWidth()
    if (program.phone) {
      await page.setViewportSize({ width: 320, height: 640 })
      await program.fitsWidth()
    }
  })
}

test('every page says what it is, and all links lead somewhere @desktop', async ({ request }) => {
  const wrong: string[] = [], targets = new Map<string, string>(), ids = new Map<string, Set<string>>()
  const titles = new Map<string, string>()
  for (const path of pages) {
    const answer = await request.get(path), html = await answer.text()
    const one = (re: RegExp) => html.match(re)?.[1] ?? ''
    const title = one(/<title>([^<]*)<\/title>/), about = one(/<meta name="description" content="([^"]*)"/)
    ids.set(path, new Set([...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1])))
    if (titles.has(title)) wrong.push(`${path}: same title as ${titles.get(title)}`)
    titles.set(title, path)
    if (title.length > 75) wrong.push(`${path}: title of ${title.length} characters`)
    if (about.length < 70 || about.length > 165) wrong.push(`${path}: description of ${about.length} characters`)
    if (/ style="| on[a-z]+="/.test(html.replace(/<script type="application\/ld\+json">.*?<\/script>/gs, ''))) wrong.push(`${path}: a style or script inside an element, which the security policy refuses`)
    if (/undefined|\[object|NaN/.test(html)) wrong.push(`${path}: a value that was never filled in`)
    for (const [, href] of html.matchAll(/<a [^>]*href="([^"]*)"/g)) {
      if (/^(mailto|tel|https):/.test(href)) continue
      const url = new URL(href.replaceAll('&amp;', '&'), SITE + path)
      targets.set(url.pathname + url.hash, path)
    }
  }
  // An opening page draws its parts in the browser; only its own anchors are known here.
  const drawn = /^\/(\w\w\/)?$/, known = /^#(ask|how|film|main|data|source|p=.*)$/
  for (const [target, from] of targets) {
    const [path, spot] = target.split('#')
    const { status } = { status: (await request.get(path)).status() }
    if (status !== 200) wrong.push(`${from}: ${path} answers ${status}`)
    else if (spot && !path.startsWith('/program/') && !(drawn.test(path) ? known.test(`#${spot}`) : ids.get(path)?.has(spot))) wrong.push(`${from}: nothing is called #${spot} on ${path}`)
  }
  expect(wrong).toEqual([])
})

test('an address that does not exist says so and leads on @desktop', async ({ page }) => {
  const answer = await page.goto('/bu/yok/')
  expect(answer!.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('sayfa yok')
  // A site built for a folder (VITE_SITE) leads into that folder, which this server does not have.
  const up = (await page.locator('html').getAttribute('data-up'))!
  const home = page.getByRole('main').getByRole('link', { name: 'Ana sayfadan' })
  await expect(home).toHaveAttribute('href', up)
  for (const [lang, to] of [['en', `${up}en/`], ['de', `${up}de/`]]) await expect(page.locator(`main p[lang="${lang}"] a`)).toHaveAttribute('href', to)
  if (up !== '/') return
  await home.click()
  await expect(page).toHaveURL(`${SITE}/`)
})

test('the menu of a phone opens, leads on and closes @phone', async ({ page }) => {
  await page.goto('/')
  await page.locator('.top-menu summary').click()
  await page.locator('.top-menu').getByRole('link', { name: 'Sorular' }).click()
  await expect(page.locator('.top-menu')).not.toHaveAttribute('open', '')
  await expect(page.locator('#ask')).toBeInViewport({ timeout: 30_000 })
})
