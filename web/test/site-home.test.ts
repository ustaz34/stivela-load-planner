// The opening page: what it takes from the other pages, and what it says without its script.
// @ts-expect-error: the types here are those of a browser, not of Node.
import { statSync } from 'node:fs'
// @ts-expect-error: the same.
import { fileURLToPath } from 'node:url'
import { h } from 'preact'
import { renderToString } from 'preact-render-to-string'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { LICENCE, SOURCE } from '../src/brand'
import { LANGS, lang, type Lang } from '../src/i18n'
import { otherTongue } from '../src/site/elsewhere'
import { filmFiles } from '../src/site/film'
import { homeOf, type Home } from '../src/site/home'
import type { Sheet } from '../src/site/sheet'
import { words } from '../src/site/words'

vi.stubGlobal('window', globalThis)
let still: typeof import('../src/site/still'), tests: typeof import('../src/site/tests')
const before = lang.value
beforeAll(async () => { [still, tests] = await Promise.all([import('../src/site/still'), import('../src/site/tests')]) })
afterAll(() => { lang.value = before })

const sheet = (path: string, group: Sheet['group'], order = 1, hidden = false): Sheet => ({ path, group, order, hidden, name: path, title: path, about: path, Body: () => null })
const draw = (home: Home) => renderToString(h(still.Still, { home }))

describe('what the opening page takes from the other pages', () => {
  it('is nothing where they are missing', () => {
    expect(homeOf('en', [])).toEqual({ tools: [] })
  })
  it('is their address in their language, without hidden ones', () => {
    const home = homeOf('en', [sheet('gizlilik', 'paper'), sheet('hesaplar', 'tool', 0), sheet('sum', 'tool'), sheet('secret', 'tool', 2, true)])
    expect(home).toEqual({ list: 'en/hesaplar', tools: [{ path: 'en/sum', name: 'sum' }] })
  })
})

describe('the film', () => {
  const at = (path: string) => fileURLToPath(new URL(`../src/site/${path}`, import.meta.url))
  it('is there in every language and in two sizes, with a picture, and none is too heavy for a phone or for GitHub', () => {
    for (const l of Object.keys(LANGS)) {
      const { large, small, still } = filmFiles(l)
      for (const [file, most] of [[large, 24], [small, 10], [still, 0.3]] as const) {
        const { size } = statSync(at(file))
        expect(size / 1e6, file).toBeLessThan(most)
        expect(size, file).toBeGreaterThan(20_000)
      }
    }
  })
  it('stands in the written page with its files, and the button of the first screen leads to it', () => {
    lang.value = 'de'
    const html = draw(homeOf('de', []))
    expect(html).toContain('href="#film"')
    for (const file of Object.values(filmFiles('de'))) expect(html).toContain(`"./${file}"`)
  })
})

describe('what stands in the written page', () => {
  it('leads to the sample report of the language', () => {
    for (const [l, file] of [['tr', 'ornek-rapor.pdf'], ['en', 'en/sample-report.pdf'], ['de', 'de/beispielbericht.pdf']] as const) {
      lang.value = l
      expect(draw(homeOf(l, []))).toContain(`href="./${file}"`)
    }
  })
  it('names the terms of use and leads to them and to the source, in every language', () => {
    for (const l of Object.keys(LANGS) as Lang[]) {
      lang.value = l
      const html = draw(homeOf(l, []))
      for (const part of [`href="${SOURCE}"`, `href="${LICENCE.text}"`, LICENCE.name, words().source.text]) expect(html, l).toContain(part)
    }
  })
  it('claims nothing the program does not do', () => {
    lang.value = 'tr'
    expect(words().axle.title).not.toContain('altında kalır')
    expect(words().fit.text).not.toContain('en iyisini')
    for (const l of Object.keys(LANGS) as Lang[]) {
      lang.value = l
      expect(draw(homeOf(l, [])), l).not.toMatch(/undefined|\[object/)
    }
  })
  it('writes per cent on the scale of the benchmark as its language does', () => {
    for (const [l, ninety] of [['tr', '%90'], ['en', '90%'], ['de', '90\u00a0%']] as const) {
      lang.value = l
      expect(renderToString(h(tests.Tests, {})), l).toContain(`>${ninety}</span>`)
    }
  })
})

describe('the line about another language', () => {
  it('names the first of the languages the browser asks for, English for a stranger', () => {
    expect(otherTongue('tr', ['tr-TR', 'en'])).toBeNull()
    expect(otherTongue('tr', ['en-GB', 'tr'])).toBe('en')
    expect(otherTongue('tr', ['fr-FR', 'de'])).toBe('de')
    expect(otherTongue('tr', ['fr-FR'])).toBe('en')
    expect(otherTongue('en', ['fr-FR'])).toBeNull()
    expect(otherTongue('de', ['tr'])).toBe('tr')
    expect(otherTongue('de', [])).toBeNull()
  })
})
