// The securing calculation on paper, line by line and word for word as on the screen, so that
// whoever checks the vehicle can work it out again: a table of the sections, then every
// requirement with its equation, the numbers put in, what comes out and the clause.
import { num } from '../format'
import { strings } from '../i18n'
import { holds, lashable, type Section, type Securing, type State } from '../ui/lashing/answer'
import { calculation, symbols, type Block } from '../ui/lashing/lines'
import { words } from '../ui/lashing/words'
import { FAINT, GREY, INK, STRONG, TINT, TONES, type Press, type Type } from './press'

export const proofWords = strings({
  tr: {
    title: 'Bağlama hesabı, satır satır', now: 'Yola çıkarken', after: (n: number, name: string) => `Durak ${n} sonrası${name ? ` (${name})` : ''}`, count: (n: string) => `${n} kayış`, none: 'Kayış gerekmiyor', fails: 'Üstten bağlama yetmiyor',
    tooMany: (n: string) => `${n} kayış: üstten bağlanamaz`,
    short: 'Duraklardan sonrası için kayış sayısını belirleyen koşullar yazılıdır. Hesabın tamamı programda, Bağlama sekmesinde.',
    section: 'Bölüm', from: 'Ön duvardan (m)', load: 'Yük (kg)', top: 'Yükseklik (m)', mu: 'Sürtünme μ', alpha: 'Kayış açısı α', straps: 'Kayış', signs: 'Simgeler',
  },
  en: {
    title: 'Securing calculation, line by line', now: 'On departure', after: (n, name) => `After stop ${n}${name ? ` (${name})` : ''}`, count: n => `${n} strap${n === '1' ? '' : 's'}`, none: 'No straps needed', fails: 'Top-over lashing is not enough',
    tooMany: n => `${n} straps: not possible over the top`,
    short: 'After the stops, only the requirements that fix the number of straps are printed. The whole calculation is in the program, on the Lashing tab.',
    section: 'Section', from: 'From the front wall (m)', load: 'Load (kg)', top: 'Height (m)', mu: 'Friction μ', alpha: 'Strap angle α', straps: 'Straps', signs: 'Symbols',
  },
  de: {
    title: 'Berechnung der Ladungssicherung, Zeile für Zeile', now: 'Bei Abfahrt', after: (n, name) => `Nach Stopp ${n}${name ? ` (${name})` : ''}`, count: n => `${n} ${n === '1' ? 'Gurt' : 'Gurte'}`, none: 'Keine Gurte nötig', fails: 'Niederzurren reicht nicht',
    tooMany: n => `${n} Gurte: Niederzurren allein geht nicht`,
    short: 'Für die Zeit nach den Stopps stehen hier die Bedingungen, die die Zahl der Gurte bestimmen. Die ganze Berechnung steht im Programm, Reiter Sicherung.',
    section: 'Abschnitt', from: 'Ab Stirnwand (m)', load: 'Ladung (kg)', top: 'Höhe (m)', mu: 'Reibbeiwert μ', alpha: 'Gurtwinkel α', straps: 'Gurte', signs: 'Formelzeichen',
  },
})

const HEAD: Type = { face: 'sans-bold', size: 8.4, color: INK }, SAID: Type = { face: 'sans', size: 7.4, color: GREY }, WHAT: Type = { face: 'sans', size: 7.4, color: INK }
const EQ: Type = { face: 'narrow', size: 8.2, color: GREY }, SUM: Type = { face: 'narrow', size: 8.4, color: INK }, IS: Type = { face: 'narrow-bold', size: 8.4, color: INK }, SMALL: Type = { face: 'sans', size: 6.8, color: GREY }

/** A requirement up to this height stays in one piece. */
const WHOLE = 210

/** A piece of a column; one that is tied stays with the next. */
interface Row { h: number; tied: boolean; draw: (x: number, y: number) => void }

/** Words of different type set into lines; the letter behind an underscore stands lower. */
function row(p: Press, w: number, runs: [string, Type][], { tied = false, above = 0, indent = 0, rule = false } = {}): Row {
  const lines: { x: number; s: string; t: Type; low: boolean }[][] = [[]], leading = Math.max(...runs.map(r => r[1].size)) * 1.24
  let x = indent
  for (const [s, t] of runs) for (const word of s.split(' ').filter(Boolean)) {
    const bits = word.split(/_(\p{L})/u).map((s, i) => ({ s, t: i % 2 ? { ...t, size: t.size * 0.72 } : t, low: i % 2 > 0 })).filter(b => b.s)
    const line = lines[lines.length - 1], first = !line.length, space = first ? 0 : p.measure(' ', t)
    if (!first && x + space + bits.reduce((n, b) => n + p.measure(b.s, b.t), 0) > w) { lines.push([]); x = indent + 6 } else x += space
    for (const b of bits) { lines[lines.length - 1].push({ x, ...b }); x += p.measure(b.s, b.t) }
  }
  return {
    h: above + lines.length * leading, tied,
    draw(x0, y) {
      if (rule) p.line(x0, y + above / 2, x0 + w, y + above / 2, FAINT, 0.45)
      lines.forEach((l, i) => l.forEach(b => p.text(x0 + b.x, y + above + (i + 0.78) * leading + (b.low ? 1.5 : 0), b.s, b.t)))
    },
  }
}

function rows(p: Press, w: number, b: Block): Row[] {
  const out = [row(p, w, [[b.title, HEAD]], { tied: true, above: 8, rule: true })]
  if (b.said) out.push(row(p, w, [[b.said, b.ok ? SAID : { ...SAID, color: TONES.error }]], { tied: true }))
  if (b.on) out.push(row(p, w, [[b.on, SUM]], { tied: true }))
  b.steps.forEach(s => {
    out.push(row(p, w, s.eq ? [[`${s.what}:`, WHAT], [s.eq, EQ]] : [[s.what, WHAT]], { tied: true, above: 2.4 }))
    s.sums.forEach((x, i) => out.push(row(p, w, [[x.of ? `${x.of}:` : '', SMALL], [x.text && `${x.text} =`, SUM], [x.is, IS]], { indent: 7, tied: i + 1 < s.sums.length && s.sums.length < 16 })))
  })
  if (b.clause) {
    out[out.length - 1].tied = true
    out.push(row(p, w, [[b.clause, SMALL]], { above: 1.6 }))
  }
  // Only a long one goes on in the next column, and there with a new step.
  if (out.reduce((h, r) => h + r.h, 0) < WHOLE) out.forEach((r, i) => { r.tied = i + 1 < out.length })
  return out
}

/** How far the rows from `i` on reach in a column of this height. */
function reach(all: Row[], i: number, h: number) {
  for (let y = 0; i < all.length;) {
    let k = i
    do y += all[k].h; while (all[k++].tied && k < all.length)
    if (y > h) break
    i = k
  }
  return i
}

/** Fills two columns, on the last page both alike. `turn` goes to the next page. */
function columns(p: Press, all: Row[], turn: () => void) {
  const gap = 18, w = (p.width - gap) / 2, right = p.left + w + gap
  for (let i = 0; i < all.length;) {
    const fits = (h: number) => reach(all, reach(all, i, h), h) >= all.length, free = p.bottom - p.y
    let h = free
    if (fits(free)) for (let low = 0; h - low > 1;) { const mid = (low + h) / 2; if (fits(mid)) h = mid; else low = mid }
    const mid = reach(all, i, h), end = reach(all, mid, h), top = p.y
    // A new page has room for any row, so this ends.
    if (mid === i) { turn(); if (p.bottom - p.y <= free) return; continue }
    for (const [from, to, x] of [[i, mid, p.left], [mid, end, right]]) { let y = top; for (const r of all.slice(from, to)) { r.draw(x, y); y += r.h } }
    if (end > mid) p.line(right - gap / 2, top + 4, right - gap / 2, top + h, FAINT, 0.45)
    p.y = top + h
    i = end
    if (i < all.length) turn()
  }
}

/** After a stop only what fixes the number of straps is on paper, or a long round trip would
 *  bring twenty pages along. */
const brief = (t: State) => t.after > 0 && t.count > 0

/** The calculation of one vehicle; null when the answer lacks something the lines need. What
 *  would do instead of straps is on paper only where straps do not. */
export function blocksOf(s: Securing): Block[][] | null {
  try { return s.states.map(t => calculation(s, t, brief(t)).filter(b => !lashable(t, s.pairs) || !b.key.startsWith('cross'))) } catch { return null }
}

/** `stop` names the stop after which a part of the journey begins; `again` writes the heading
 *  on every page after the first. */
export function proof(p: Press, s: Securing, blocks: Block[][], stop: (after: number) => string, again: () => void) {
  const w = proofWords(), m = (mm: number) => num(mm / 1000, 2, true), turn = () => { p.open(); again() }, short = s.states.find(brief)
  s.states.forEach((t: State, i) => {
    const ok = holds(t), able = lashable(t, s.pairs), list = blocks[i], body = list.flatMap(b => rows(p, (p.width - 18) / 2, b))
    // The first requirement stays with its table.
    const lead = body.slice(0, body.findIndex(r => !r.tied) + 1).reduce((h, r) => h + r.h, 0)
    const note = t === short ? row(p, p.width, [[w.short, WHAT]]) : null
    if (p.y + 32 + (note ? note.h + 6 : 0) + 12 * Math.min(12, t.sections.length) + lead > p.bottom) turn()
    if (note) { note.draw(p.left, p.y); p.y += note.h + 6 }
    p.rect(p.left, p.y, p.width, 16, { fill: TINT })
    p.text(p.left + 5, p.y + 11.4, t.after ? w.after(t.after, stop(t.after)) : w.now, { face: 'sans-bold', size: 9 }, { max: p.width * 0.6 })
    p.text(p.right - 5, p.y + 11.4, !ok ? w.fails : !able ? w.tooMany(num(t.count)) : t.count ? w.count(num(t.count)) : w.none, { face: 'narrow-bold', size: 10, color: able ? INK : TONES.error }, { align: 'right', max: p.width * 0.36 })
    p.y += 16
    p.table<Section>([
      { head: w.section, w: 44, align: 'center', type: STRONG, text: x => num(t.sections.indexOf(x) + 1) },
      { head: w.from, w: 100, align: 'right', text: x => `${m(x.from)}–${m(x.to)}` },
      { head: w.load, w: 70, align: 'right', text: x => num(x.kg) },
      { head: w.top, w: 70, align: 'right', text: x => m(x.top) },
      { head: w.mu, w: 70, align: 'right', text: x => num(x.mu, 2, true) },
      { head: w.alpha, w: 70, align: 'right', text: x => `${num(x.alpha, 1)}°` },
      { head: w.straps, w: 60, align: 'right', type: STRONG, text: x => (ok ? num(x.count) : '–') },
    ], t.sections, { row: 12, again })
    columns(p, body, turn)
    p.y += 12
  })
  const signs = symbols(blocks.flat()).flatMap(([k, means], i, all): [string, Type][] => [[k, STRONG], [`${means}${i + 1 < all.length ? ';' : ''}`, WHAT]])
  const { basis, aid } = words(), notes = [...(signs.length ? [row(p, p.width, [[`${w.signs}:`, WHAT], ...signs])] : []), row(p, p.width, [[`${basis[s.rules]} ${aid}`, WHAT]], { above: 4 })]
  if (p.y + notes.reduce((h, r) => h + r.h, 0) > p.bottom) turn()
  for (const r of notes) { r.draw(p.left, p.y); p.y += r.h }
}
