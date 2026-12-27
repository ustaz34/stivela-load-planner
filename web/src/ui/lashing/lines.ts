// The calculation line by line: every requirement with its equation, the same with numbers, the
// result and the clause it comes from. Masses in t, forces in kN. Whoever types a line into a
// pocket calculator gets the number at its end; test/lashing-lines.test.ts does that.
import { num } from '../../format'
import { strings } from '../../i18n'
import { push, type Check, type Cross, type Dir, type Leg, type Member, type Securing, type State } from './answer'
import { deciding } from './verdict'

/** One line of numbers: the sections it is about, the sum and what comes out. A figure that
 *  comes from a standard has no sum. */
export interface Sum { of?: string; text: string; is: string }
/** `eq` marks what stands lower with an underscore: c_z, f_s. */
export interface Step { what: string; eq?: string; sums: Sum[] }
export interface Block { key: string; part: Dir | 'rules'; title: string; on?: string; clause: string; steps: Step[]; said: string; ok: boolean; /** This one decides the number. */ main?: boolean }
/** A block on the way there: its title still lacks the sections, null for the whole load. */
interface Draft extends Block { sections: number[] | null; leg: Leg; tail?: string; rank: number; /** Lashing capacity asked for, daN. */ lc?: number }

const words = strings({
  tr: {
    title: { slide: { front: 'Öne kayma', side: 'Yana kayma', rear: 'Arkaya kayma' }, upper: { front: 'Üst katların öne kayması', side: 'Üst katların yana kayması', rear: 'Üst katların arkaya kayması' }, tilt: { front: 'Öne devrilme', side: 'Yana devrilme', rear: 'Arkaya devrilme' } },
    leg: { road: 'karayolu', rail: 'demiryolu', seaA: 'deniz alanı A', seaB: 'deniz alanı B', seaC: 'deniz alanı C' } as Record<Leg, string>, table: (n: string) => `Tablo ${n}`, page: (p: string) => `s. ${p}`, eq: 'denklem', and: 've', guide: 'AB rehberi 2014', code: 'CTU Kodu (2026 metni)',
    sections: (n: string) => `Bölüm ${n}`, above: 'komşusundan yüksek kısım', decides: 'Sayıyı bu belirliyor.', second: 'ikinci koşul: c = 0,6 ve ön gerdirme yerine LC / 2',
    rest: 'Sürtünmenin tutamadığı kuvvet', restTilt: 'Devirmeye çalışan kuvvet, ağırlık merkezi hizasında', risk: 'Devrilir mi? Sonuç c_z değerini geçerse evet', one: 'Bir kayışın tuttuğu', wanted: 'Bu ölçütün istediği kayış',
    left: 'Planlanan kayışlardan sonra kalan', chain: 'Planlanan kayışlarla duvara gelen, en uzak bölümden başlayarak',
    wall: { front: 'Ön duvarın tuttuğu', side: 'Yan duvarın tuttuğu', rear: 'Arka tarafın tuttuğu' }, limit: 'EN 12642 üst sınırı', part: 'dayanan yüzey payıyla', high: 'dayanan yükseklik payıyla', low: '80 cm için sertifikada yazan pay', counted: 'yükün dayandığı yerlerde', bar: 'Yük barının ya da ağın tuttuğu', loops: 'Önden arkaya gerilen bağların tuttuğu kütle ve kuvvet', loopsTilt: 'Önden arkaya gerilen bağların tuttuğu',
    friction: 'Sürtünme tek başına yetiyor.', stable: 'Devrilme tehlikesi yok.', wallHolds: 'Duvar tek başına yetiyor.', barHolds: 'Yük barı ya da ağ yetiyor.', loopsHold: 'Önden gerilen bağlar yetiyor.', strapsHold: 'Planlanan kayışlar tutuyor.', wouldHold: 'Bu kadar kayış yeter, ama mallar baskısını taşımaz.', both: 'Kayışlar ve duvar birlikte tutuyor.', fails: 'Planlanan kayışlar yetmiyor.',
    rules: 'Sayıyla ilgili kurallar', least: 'Dört yandan dayanmayan yükte her 4 tona bir kayış', spread: 'Uçtaki sıraların her birine, aradakilerde iki sırada bire bir kayış', pair: 'Serbest duran mala en az iki kayış', straps: (n: string) => `${n} kayış`, rows: (n: string) => `${n} sıra`,
    bear: 'Kolilere kayış baskısı', bearOn: 'Üst yük sınırları mal listesinden', press: 'Bir kayışın üst kenara bastığı', most: 'Kenardaki kolilerin üst yük sınırları toplamı buna bölününce', mostIs: (n: string, need: string) => `en çok ${n} kayış; gereken ${need}`, bears: 'Koliler planlanan kayışları taşıyor.', crushed: 'Koliler gereken kayışların baskısını taşımıyor.',
    cross: 'Kayış yerine dört çapraz bağ', crossOne: 'Her bağın taşıması gereken kuvvet', crossSaid: (daN: string) => `Her bağın LC değeri en az ${daN} olmalı.`, crossAll: (daN: string) => `LC ${daN} bu bölümlerin hepsine yeter.`,
    crossTwice: 'Kayış yerine sekiz çapraz bağ, her köşeden iki', crossNone: (daN: string) => `Dört bağda her birine düşen bu kuvvet de sekiz bağda yarısı da bir bağlama noktasının taşıdığı ${daN} değerini aşıyor: çapraz bağ yetmez.`,
    symbol: (g: string): Record<string, string> => ({
      m: 'kütle, t', g: `yerçekimi ivmesi, ${g} m/s²`, c: 'yatay ivme katsayısı', c_z: 'düşey ivme katsayısı', f_s: 'güvenlik katsayısı', μ: 'sürtünme katsayısı', α: 'bağın zeminle açısı', β: 'bağın üstten bakınca, tuttuğu yönle açısı',
      F_T: 'bir kayışın gergisi, kN', 'd / b': 'ağırlık merkezinin yüksekliği bölü devrilme kenarına yatay uzaklığı', μ_i: 'yan yana sıralar arasındaki sürtünme', N: 'yan yana sıra sayısı', k: 'duvarın tuttuğu pay', P: 'gövdenin deney yükü, t',
      n: 'bağ sayısı', LC: 'bağın dayanımı, kN', f_μ: 'gergin bağda sürtünmenin sayılan payı',
    }),
  },
  en: {
    title: { slide: { front: 'Sliding forward', side: 'Sliding sideways', rear: 'Sliding backward' }, upper: { front: 'Upper tiers sliding forward', side: 'Upper tiers sliding sideways', rear: 'Upper tiers sliding backward' }, tilt: { front: 'Tilting forward', side: 'Tilting sideways', rear: 'Tilting backward' } },
    leg: { road: 'road', rail: 'rail', seaA: 'sea area A', seaB: 'sea area B', seaC: 'sea area C' }, table: n => `table ${n}`, page: p => `p. ${p}`, eq: 'equation', and: 'and', guide: 'EU guide 2014', code: 'CTU Code (2026 text)',
    sections: n => `Section ${n}`, above: 'what stands higher than its neighbour', decides: 'This decides the number.', second: 'second condition: c = 0.6 and LC / 2 instead of the tension',
    rest: 'Force that friction does not hold', restTilt: 'Force that tilts, at the centre of gravity', risk: 'Will it tilt? Yes if this is more than c_z', one: 'What one strap holds', wanted: 'Straps this requirement asks for',
    left: 'Left after the planned straps', chain: 'What reaches the wall with the planned straps, from the farthest section on',
    wall: { front: 'What the front wall holds', side: 'What the side wall holds', rear: 'What the rear holds' }, limit: 'upper limit of EN 12642', part: 'for the surface in contact', high: 'for the height in contact', low: 'share the certificate states for 80 cm', counted: 'where the load leans on it', bar: 'What the load bar or net holds', loops: 'Mass and force held by the straps around the front', loopsTilt: 'What the straps around the front hold',
    friction: 'Friction alone is enough.', stable: 'No danger of tilting.', wallHolds: 'The wall alone is enough.', barHolds: 'The load bar or net is enough.', loopsHold: 'The straps around the front are enough.', strapsHold: 'The planned straps hold.', wouldHold: 'This many straps would hold, but the goods do not bear them.', both: 'Straps and wall hold together.', fails: 'The planned straps are not enough.',
    rules: 'Rules about the number', least: 'One strap for every 4 t of a load that is not blocked on all four sides', spread: 'One strap on each row at the ends and on every second row in between', pair: 'At least two straps on goods that stand free', straps: n => `${n} strap${n === '1' ? '' : 's'}`, rows: n => `${n} rows`,
    bear: 'Pressure of the straps on cartons', bearOn: 'load limits on top from the list of goods', press: 'What a strap presses on the upper edge', most: 'Load limits of the cartons along the edge, added up and divided by this', mostIs: (n, need) => `${n} strap${n === '1' ? '' : 's'} at most; ${need} needed`, bears: 'The cartons bear the planned straps.', crushed: 'The cartons do not bear the straps that are needed.',
    cross: 'Four diagonal lashings instead of straps', crossOne: 'Force every lashing has to carry', crossSaid: daN => `Every lashing needs an LC of at least ${daN}.`, crossAll: daN => `LC ${daN} is enough for all of these sections.`,
    crossTwice: 'Eight diagonal lashings instead of straps, two at each corner', crossNone: daN => `This force on each of four, and half of it on each of eight, is more than the ${daN} a lashing point holds: diagonal lashings are not enough.`,
    symbol: g => ({
      m: 'mass, t', g: `acceleration of gravity, ${g} m/s²`, c: 'horizontal acceleration coefficient', c_z: 'vertical acceleration coefficient', f_s: 'safety factor', μ: 'friction factor', α: 'angle between lashing and floor', β: 'angle between lashing and the direction it holds, seen from above',
      F_T: 'tension of one strap, kN', 'd / b': 'height of the centre of gravity over its horizontal distance from the tilting edge', μ_i: 'friction between rows side by side', N: 'rows side by side', k: 'share the wall holds', P: 'test load of the body, t',
      n: 'number of lashings', LC: 'capacity of a lashing, kN', f_μ: 'share of friction that counts beside a direct lashing',
    }),
  },
  de: {
    title: { slide: { front: 'Rutschen nach vorn', side: 'Rutschen zur Seite', rear: 'Rutschen nach hinten' }, upper: { front: 'Obere Lagen rutschen nach vorn', side: 'Obere Lagen rutschen zur Seite', rear: 'Obere Lagen rutschen nach hinten' }, tilt: { front: 'Kippen nach vorn', side: 'Kippen zur Seite', rear: 'Kippen nach hinten' } },
    leg: { road: 'Straße', rail: 'Schiene', seaA: 'Seegebiet A', seaB: 'Seegebiet B', seaC: 'Seegebiet C' }, table: n => `Tabelle ${n}`, page: p => `S. ${p}`, eq: 'Gleichung', and: 'und', guide: 'EU-Leitfaden 2014', code: 'CTU-Code (Fassung 2026)',
    sections: n => `Abschnitt ${n}`, above: 'was höher steht als der Nachbar', decides: 'Das ist maßgebend.', second: 'zweite Bedingung: c = 0,6 und LC / 2 statt der Vorspannkraft',
    rest: 'Kraft, die die Reibung nicht hält', restTilt: 'Kippende Kraft in Höhe des Schwerpunkts', risk: 'Kippt sie? Ja, wenn das Ergebnis über c_z liegt', one: 'Das hält ein Gurt', wanted: 'So viele Gurte verlangt diese Bedingung',
    left: 'Rest nach den geplanten Gurten', chain: 'Das kommt mit den geplanten Gurten an der Wand an, vom entferntesten Abschnitt her',
    wall: { front: 'Das hält die Stirnwand', side: 'Das hält die Seitenwand', rear: 'Das wird hinten gehalten' }, limit: 'Obergrenze der EN 12642', part: 'für die anliegende Fläche', high: 'für die anliegende Höhe', low: 'Anteil im Zertifikat für 80 cm', counted: 'wo die Ladung anliegt', bar: 'Das hält Ladebalken oder Netz', loops: 'Masse und Kraft, die die Gurte um die Stirnseite halten', loopsTilt: 'Das halten die Gurte um die Stirnseite',
    friction: 'Die Reibung allein reicht.', stable: 'Keine Kippgefahr.', wallHolds: 'Die Wand allein reicht.', barHolds: 'Ladebalken oder Netz reicht.', loopsHold: 'Die Gurte um die Stirnseite reichen.', strapsHold: 'Die geplanten Gurte halten.', wouldHold: 'So viele Gurte würden halten, die Ware trägt sie aber nicht.', both: 'Gurte und Wand halten zusammen.', fails: 'Die geplanten Gurte reichen nicht.',
    rules: 'Regeln zur Anzahl', least: 'Ein Gurt je 4 t Ladung, die nicht ringsum abgestützt ist', spread: 'Ein Gurt auf jede Reihe am Ende, dazwischen auf jede zweite', pair: 'Mindestens zwei Gurte auf frei stehende Ware', straps: n => `${n} Gurt${n === '1' ? '' : 'e'}`, rows: n => `${n} Reihen`,
    bear: 'Druck der Gurte auf Kartons', bearOn: 'Auflastgrenzen aus der Warenliste', press: 'So stark drückt ein Gurt auf die Oberkante', most: 'Auflastgrenzen der Kartons an der Kante zusammen, geteilt dadurch', mostIs: (n, need) => `höchstens ${n} ${n === '1' ? 'Gurt' : 'Gurte'}; nötig ${need}`, bears: 'Die Kartons tragen die geplanten Gurte.', crushed: 'Die Kartons tragen die nötigen Gurte nicht.',
    cross: 'Vier Diagonalgurte statt Niederzurren', crossOne: 'Kraft, die jeder Gurt halten muss', crossSaid: daN => `Jeder Gurt braucht mindestens LC ${daN}.`, crossAll: daN => `LC ${daN} reicht für alle diese Abschnitte.`,
    crossTwice: 'Acht Diagonalgurte statt Niederzurren, zwei je Ecke', crossNone: daN => `Diese Kraft bei vier Gurten wie auch die halbe bei acht ist mehr als die ${daN}, die ein Zurrpunkt hält: Diagonalzurren reicht nicht.`,
    symbol: g => ({
      m: 'Masse, t', g: `Erdbeschleunigung, ${g} m/s²`, c: 'Beschleunigungsbeiwert, waagerecht', c_z: 'Beschleunigungsbeiwert, senkrecht', f_s: 'Sicherheitsbeiwert', μ: 'Reibbeiwert', α: 'Winkel zwischen Gurt und Boden', β: 'Winkel zwischen Gurt und gehaltener Richtung, von oben gesehen',
      F_T: 'Vorspannkraft eines Gurts, kN', 'd / b': 'Höhe des Schwerpunkts geteilt durch seinen waagerechten Abstand zur Kippkante', μ_i: 'Reibung zwischen Reihen nebeneinander', N: 'Zahl der Reihen nebeneinander', k: 'Anteil, den die Wand hält', P: 'Prüflast des Aufbaus, t',
      n: 'Zahl der Gurte', LC: 'Zurrkraft eines Gurts, kN', f_μ: 'Anteil der Reibung, der beim Direktzurren zählt',
    }),
  },
})

const DIRS: Dir[] = ['front', 'side', 'rear'], KINDS = ['slide', 'upper', 'tilt']
const EPS = 1e-6
const G = 9.81
const minus = (s: string) => s.replace('-', '−')
const n3 = (v: number) => minus(num(v, 3))
const n2 = (v: number) => minus(num(v, 2, true))
const f3 = (v: number) => minus(num(v, 3, true))
const g = () => num(G, 2)
const sin = (deg: number) => `sin ${num(deg, 1)}°`
const cos = (deg: number) => `cos ${num(deg, 1)}°`
const kN = (v: number) => `${n2(v)} kN`
const tonnes = (v: number) => num(v / 1000, 3)
/** Straps before they are rounded up. */
const share = (v: number) => num(v, v < 10 ? 2 : 1)

/** [0, 1, 2, 4] as "1–3, 5". */
export function ranges(list: number[]) {
  const out: [number, number][] = []
  for (const i of [...new Set(list)].sort((a, b) => a - b)) {
    const last = out[out.length - 1]
    if (last && last[1] === i - 1) last[1] = i
    else out.push([i, i])
  }
  return out.map(([a, b]) => (a === b ? num(a + 1) : b === a + 1 ? `${num(a + 1)}, ${num(b + 1)}` : `${num(a + 1)}–${num(b + 1)}`)).join(', ')
}

/** Lines that say the same are written once, with all their sections. */
function once(rows: (Sum & { section: number })[]): Sum[] {
  const w = words(), all = new Map<string, Sum & { sections: number[] }>()
  for (const { section, ...r } of rows) {
    const k = `${r.of ?? ''}|${r.text}|${r.is}`, had = all.get(k)
    if (had) had.sections.push(section)
    else all.set(k, { ...r, sections: [section] })
  }
  return [...all.values()].map(({ sections, of, text, is }) => ({ of: [w.sections(ranges(sections)), of].filter(Boolean).join(', '), text, is }))
}

/** A load of one section needs no numbers for them. */
const numbered = (t: State, rows: (Sum & { section: number })[]): Sum[] => (t.sections.length > 1 ? once(rows) : rows.map(({ section: _, ...r }) => r))

const numbers = (...n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} ${words().and} ${n[n.length - 1]}`)

function clause(s: Securing, c: Check) {
  const w = words(), rows = Math.max(1, ...c.members.map(m => m.rows))
  if (s.rules === 'vdi') return 'VDI 2700 Blatt 2'
  const tilt = c.kind === 'tilt', loops = c.by === 'loops'
  const eq = s.rules === 'en'
    ? tilt ? ['3', ...(c.dir !== 'side' ? ['15'] : rows > 1 ? ['16', '17'] : ['14']), ...(loops ? ['37'] : [])] : [c.wall > 0 ? '11' : '10', ...(loops ? ['35'] : [])]
    : tilt ? ['7', '32', ...(loops ? ['38'] : [])] : [...(c.by === 'wall' ? ['4'] : []), '29', '30', ...(loops ? ['37'] : [])]
  return `${s.rules === 'en' ? 'EN 12195-1:2010' : w.code}, ${w.eq} ${numbers(...eq)}`
}

/** Where the accelerations come from. */
function source(s: Securing, leg: Leg) {
  const w = words()
  return s.rules === 'vdi' ? 'VDI 2700 Blatt 16 (2009)' : s.rules === 'ctu' ? w.page(leg === 'road' || leg === 'rail' ? '28' : '29') : w.table(leg === 'road' ? '2' : leg === 'rail' ? '3' : '4')
}

/** Force that friction or its own weight leaves over in one section. */
function rest(c: Check, m: Member): Sum {
  const a = `${tonnes(m.kg)} · ${g()}`
  return { text: c.kind === 'tilt' ? `${a} · (${n3(c.c)} − ${n3(c.cz)} / ${n3(m.slender)})` : `${a} · (${n3(c.c)} − ${n3(m.mu)} · ${n3(c.cz)})`, is: kN(m.need) }
}

function grip(s: Securing, c: Check, m: Member): Sum {
  const ft = num((c.second ? s.half : s.ft) / 100, 3), k = c.fs ? '2' : num(c.transfer, 2)
  if (c.kind !== 'tilt') return { text: `${k} · ${n3(m.mu)} · ${sin(m.alpha)} · ${ft}${c.fs ? ` / ${n3(c.fs)}` : ''}`, is: `${f3(m.grip)} kN` }
  const press = m.rows > 1 ? `(${sin(m.alpha)} + ${num(0.25, 2)} · (${m.rows} − 1) · (1 − ${cos(m.alpha)}))` : sin(m.alpha)
  return { text: `${k} · ${ft} · ${press} / ${c.fs ? `(${n3(c.fs)} · ${n3(m.slender)})` : n3(m.slender)}`, is: `${f3(m.grip)} kN` }
}

const EQ = {
  rest: 'm · g · (c − μ · c_z)', restTilt: 'm · g · (c − c_z / (d / b))', risk: 'c · d / b',
  grip: (en: boolean) => (en ? '2 · μ · sin α · F_T / f_s' : '1,8 · μ · sin α · F_T'),
  gripTilt: (en: boolean, rows: boolean) => `${en ? '2' : '1,8'} · F_T · ${rows ? '(sin α + μ_i · (N − 1) · (1 − cos α))' : 'sin α'} / ${en ? '(f_s · d / b)' : '(d / b)'}`,
}
/** The constant 1.8 of an equation in the reader's way of writing numbers. */
const local = (eq: string) => eq.replace('1,8', num(1.8, 1))

/** What the wall, the bar or the loops at the end of the goods hold. */
function end(s: Securing, t: State, c: Check): Step | null {
  const w = words()
  if (c.by === 'bar') return { what: w.bar, sums: [{ text: `${num(c.wall * 100)} daN`, is: kN(c.wall) }] }
  if (c.by === 'loops') {
    const l = t.loops.find(x => x.section === c.members[0].section)
    if (!l) return null
    const lc = num(l.lc / 100, 3), mu = Math.min(...c.members.map(m => m.mu)), f = `${n3(l.fMu)} · ${n3(mu)}`
    if (c.kind === 'tilt') return { what: w.loopsTilt, eq: '4 · n · LC · cos α · cos β', sums: [{ text: `4 · ${l.n} · ${lc} · ${cos(l.alpha)} · ${cos(l.beta)}`, is: kN(c.wall) }] }
    const m = c.wall / (G * (c.c - mu * c.cz))
    return {
      what: w.loops, eq: 'm = 2 · n · LC · (f_μ · μ · sin α + cos α · cos β) / (g · (c − f_μ · μ · c_z))',
      sums: [{ text: `2 · ${l.n} · ${lc} · (${f} · ${sin(l.alpha)} + ${cos(l.alpha)} · ${cos(l.beta)}) / (${g()} · (${n3(c.c)} − ${f} · ${n3(c.cz)}))`, is: `${n2(m)} t` }, { text: `${n2(m)} · ${g()} · (${n3(c.c)} − ${n3(mu)} · ${n3(c.cz)})`, is: kN(c.wall) }],
    }
  }
  if (c.by !== 'wall') return null
  const side = c.dir === 'side', o = side ? t.sections[c.members[0].section].side : t[c.dir as 'front' | 'rear']
  const most = c.dir === 'front' ? s.walls.frontMost : c.dir === 'rear' ? s.walls.rearMost : null
  const P = s.testLoad / 1000, whole = o.share * P * G, held = Math.min(whole, most ?? Infinity), sums: Sum[] = []
  // Container walls count by the height the goods reach, as a share of the inner height.
  const own = s.walls[c.dir], tall = !s.walls.tall && o.share > 0 && o.share < own - EPS ? `${n3(own)} · ${num(o.height / 1000, 3)} / ${num((o.height * own) / o.share / 1000, 3)}` : null
  // Along a side wall the goods may lean on it in some places only: then its sum stands alone.
  if (Math.abs(held * o.width - o.force) < 0.005 * o.force + EPS) {
    sums.push({ of: tall ? w.high : o.why === 'part' ? w.low : undefined, text: `${tall ?? num(o.share, 4)} · ${num(P, 3)} · ${g()}`, is: kN(whole) })
    if (held < whole) sums.push({ of: w.limit, text: '', is: kN(held) })
    if (o.width < 0.9995) sums.push({ of: w.part, text: `${n2(held)} · ${num(o.width, 4)}`, is: kN(o.force) })
  } else sums.push({ text: '', is: kN(o.force) })
  if (c.wall < o.force - 0.005) sums.push({ of: w.counted, text: '', is: kN(c.wall) })
  return { what: w.wall[c.dir], eq: whole > 0 ? 'k · P · g' : undefined, sums }
}

/** What is left when the planned straps have done their part, section by section. Straps that
 *  hold more than they have to push nothing back: below zero counts as zero. */
function after(t: State, c: Check): Sum[] {
  const w = words()
  let sum = 0
  return [...c.members].reverse().map((m, i) => {
    const n = t.sections[m.section].count, before = sum, left = before + m.need - n * m.grip
    sum = Math.max(0, left)
    const own = i ? `${n2(before)} ${m.need < 0 ? '−' : '+'} ${n2(Math.abs(m.need))}` : n2(m.need)
    return { of: c.members.length > 1 ? w.sections(num(m.section + 1)) : undefined, text: own + (n ? ` − ${n} · ${f3(m.grip)}` : ''), is: left < -0.005 ? `${n2(left)} → ${num(0)}` : kN(sum) }
  })
}

function block(s: Securing, t: State, c: Check, i: number): Draft {
  const w = words(), tilt = c.kind === 'tilt', en = c.fs !== null, need = push(c, t.sections, 0), left = push(c, t.sections)
  const steps: Step[] = [], each = (f: (m: Member) => Sum, of = c.members) => (c.members.length > 1 ? once(of.map(m => ({ section: m.section, ...f(m) }))) : of.map(f))
  if (tilt) {
    const at = c.second ? 0.5 : c.c
    steps.push({ what: w.risk, eq: EQ.risk, sums: each(m => ({ text: `${n3(at)} · ${n3(m.slender)}`, is: n3(at * m.slender) })) })
  }
  // Of goods that stand safely there is nothing to hold.
  const heavy = tilt ? c.members.filter(m => m.kg > 0) : c.members
  if (!tilt || need > EPS) steps.push({ what: tilt ? w.restTilt : w.rest, eq: tilt ? EQ.restTilt : EQ.rest, sums: each(m => rest(c, m), heavy) })
  const wall = need > EPS ? end(s, t, c) : null
  if (wall) steps.push(wall)
  if (need > c.wall + EPS) {
    const used = c.members.filter(m => t.sections[m.section].count > 0 || c.members.length === 1)
    if (used.length) steps.push({ what: w.one, eq: local(tilt ? EQ.gripTilt(en, used.some(m => m.rows > 1)) : EQ.grip(en)), sums: each(m => grip(s, c, m), used) })
    const [m] = c.members
    if (c.members.length === 1 && m.grip > EPS) steps.push({ what: w.wanted, sums: [{ text: `${c.wall > 0 ? `(${n2(need)} − ${n2(c.wall)})` : n2(need)} / ${f3(m.grip)}`, is: `${share((need - c.wall) / m.grip)} → ${num(c.count)}` }] })
    steps.push({ what: c.members.length > 1 ? w.chain : w.left, sums: after(t, c) })
  }
  const ok = left <= c.wall + 1e-3
  const alone = c.by === 'bar' ? w.barHolds : c.by === 'loops' ? w.loopsHold : w.wallHolds
  // Beside what leans on the wall, goods that stand higher than their neighbour are judged alone.
  const part = t.sections.length > 1 && (c.dir === 'side' || c.members.length < t.sections.length), leans = (o: Check) => o.by === 'wall' || o.by === 'loops'
  const over = c.dir !== 'side' && !leans(c) && t.checks.some(o => o.kind === c.kind && o.dir === c.dir && leans(o))
  return {
    key: `${c.kind}-${c.dir}-${i}`, part: c.dir, title: w.title[c.kind][c.dir], sections: part ? c.members.map(m => m.section) : null, tail: over ? w.above : undefined, leg: c.leg, rank: DIRS.indexOf(c.dir) * 3 + KINDS.indexOf(c.kind),
    on: `${w.leg[c.leg]}: c = ${n3(c.c)}, c_z = ${n3(c.cz)}${en ? `, f_s = ${n3(c.fs!)}` : ''} (${source(s, c.leg)}${c.second ? `, ${w.second}` : ''})`,
    clause: clause(s, c), steps, ok, main: deciding(t)[0] === c,
    said: need <= EPS ? (tilt ? w.stable : w.friction) : need <= c.wall + EPS ? alone : !ok ? w.fails : !t.bearable ? w.wouldHold : c.wall > 0 ? w.both : w.strapsHold,
  }
}

/** Rules that ask for a number of straps whatever the forces are. */
function counted(t: State): Block | null {
  const w = words(), of = (r: string) => t.counts.find(c => c[0] === r)?.[1] ?? 0, steps: Step[] = []
  if (of('least')) {
    const kg = t.sections.reduce((sum, x) => sum + (x.enclosed ? 0 : x.kg), 0)
    steps.push({ what: `${w.least}; ${w.guide}, ${w.page('71')}`, sums: [{ text: `${tonnes(kg)} / 4`, is: `${share(kg / 4000)} → ${num(of('least'))}` }] })
  }
  // A single row asks for no more than one strap, and that the check to the side does already.
  const slides = (i: number) => t.checks.some(c => c.dir === 'side' && c.count > 0 && c.members[0].section === i)
  const rows = t.sections.flatMap((x, i) => (x.rows > 1 && !x.enclosed && slides(i) ? [{ section: i, text: w.rows(num(x.rows)), is: w.straps(num(Math.floor(x.rows / 2) + 1)) }] : []))
  if (rows.length) steps.push({ what: `${w.spread}; ${w.code}, ${w.page('251')}`, sums: numbered(t, rows) })
  if (of('pair')) steps.push({ what: w.pair, sums: [{ text: '', is: w.straps(num(of('pair'))) }] })
  return steps.length ? { key: 'rules', part: 'rules', title: w.rules, clause: '', steps, said: '', ok: true, main: t.by === 'least' || t.by === 'spread' || t.by === 'pair' } : null
}

/** Whether cartons bear the straps over them, as far as their load limits are known. */
function borne(s: Securing, t: State): Block | null {
  const w = words(), on = t.sections.flatMap((x, section) => (x.bear !== null && x.count > 0 ? [{ ...x, section }] : []))
  if (!on.length) return null
  const ok = on.every(x => x.count <= x.bear!)
  return {
    key: 'bear', part: 'rules', title: w.bear, on: w.bearOn, clause: '', ok, said: ok ? w.bears : w.crushed,
    steps: [
      { what: w.press, eq: 'F_T · sin α / g', sums: numbered(t, on.map(x => ({ section: x.section, text: `${num(s.ft)} · 10 · ${sin(x.alpha)} / ${g()}`, is: `${num((s.ft * 10 * Math.sin((x.alpha * Math.PI) / 180)) / G, 1)} kg` }))) },
      { what: w.most, sums: numbered(t, on.map(x => ({ section: x.section, text: '', is: w.mostIs(num(x.bear!), num(x.count)) }))) },
    ],
  }
}

function crossed(s: Securing, t: State, x: Cross, i: number): Draft {
  const w = words(), a = `${tonnes(x.kg)} · ${g()}`, f = `${n3(x.fMu)} · ${n3(x.mu)}`, tilts = x.tilts
  // Half of the lashings work in one direction; where none will do, the sum is that of four.
  const works = x.lashings === 8 ? 4 : 2, none = !x.lashings
  const sum = tilts
    ? `${a} · (${n3(x.c)} · ${n3(x.slender)} − ${n3(x.cz)}) / (${works} · ${cos(x.alpha)} · ${cos(x.beta)} · (${n3(x.slender)} + 1))`
    : `${a} · (${n3(x.c)} − ${f} · ${n3(x.cz)}) / (${works} · (${cos(x.alpha)} · ${cos(x.beta)} + ${f} · ${sin(x.alpha)}))`
  return {
    key: `cross-${i}`, part: x.dir, title: x.lashings === 8 ? w.crossTwice : w.cross, sections: t.sections.length > 1 ? [x.section] : null, leg: x.leg, rank: 9, lc: none ? undefined : Math.ceil(x.lc),
    on: `${w.title[tilts ? 'tilt' : 'slide'][x.dir]}, ${w.leg[x.leg]}: c = ${n3(x.c)}, c_z = ${n3(x.cz)}`,
    clause: s.rules === 'vdi' ? 'VDI 2700' : s.rules === 'en' ? `EN 12195-1:2010, ${w.eq} ${tilts ? numbers('24', '26') : '22'}` : `${w.code}, ${w.eq} ${tilts ? numbers('35', '36') : numbers('33', '34')}`,
    steps: [{ what: w.crossOne, eq: tilts ? `m · g · (c · d / b − c_z) / (${works} · cos α · cos β · (d / b + 1))` : `m · g · (c − f_μ · μ · c_z) / (${works} · (cos α · cos β + f_μ · μ · sin α))`, sums: [{ text: sum, is: kN(x.lc / 100) }] }],
    said: none ? w.crossNone(`${num(s.point)} daN`) : '', ok: true,
  }
}

/** What the letters in the equations of these blocks stand for. */
export function symbols(blocks: Block[]): [string, string][] {
  const used = new Set(blocks.flatMap(b => b.steps.flatMap(s => s.eq?.replace(/sin|cos/g, '').match(/\p{L}_\p{L}|d \/ b|LC|\p{L}/gu) ?? [])))
  return Object.entries(words().symbol(g())).filter(([k]) => used.has(k))
}

/** What a requirement says of several sections in the same words stands in one block, with a line
 *  for each of them. The one that decides the number stands by itself. */
function joined(drafts: Draft[], apart: boolean): Block[] {
  const w = words(), groups = new Map<string, Draft[]>()
  for (const b of drafts) {
    const k = b.sections?.length === 1 && !(b.main && apart) ? [b.title, b.on, b.tail, b.clause, b.said, ...b.steps.map(x => x.what + x.eq)].join('|') : b.key
    groups.set(k, [...(groups.get(k) ?? []), b])
  }
  return [...groups.values()].map(g => {
    const { sections, leg, tail, rank: _, lc, ...b } = g[0], at = g.flatMap(x => x.sections ?? [])
    // The same danger on another leg of the journey, held by something else.
    const legs = drafts.some(o => o.title === b.title && o.leg !== leg)
    const steps = g.length < 2 ? b.steps : b.steps.map((x, i) => ({ ...x, sums: once(g.flatMap(d => d.steps[i].sums.map(sum => ({ ...sum, section: d.sections![0] })))) }))
    const daN = lc && `${num(Math.max(...g.map(x => x.lc!)))} daN`
    return { ...b, steps, said: !daN ? b.said : g.length < 2 ? w.crossSaid(daN) : w.crossAll(daN), title: [b.title, sections && w.sections(ranges(at)), tail, legs && w.leg[leg]].filter(Boolean).join(', '), main: g.some(x => x.main) }
  })
}

/** Whether a requirement fixes the number of straps somewhere: with one less there it fails. */
const binds = (t: State, c: Check) =>
  c.members.some(m => t.sections[m.section].count > 0 && push(c, t.sections.map((x, i) => ({ count: x.count - Number(i === m.section) }))) > c.wall + EPS)

/** The whole calculation of one state: forwards, sideways, backwards, the rules, and what would
 *  do instead of straps over the top. `brief` keeps what fixes the number and what fails. */
export function calculation(s: Securing, t: State, brief = false): Block[] {
  const w = words(), first = (b: Draft) => b.sections?.[0] ?? 0
  const drafts = t.checks.map((c, i) => block(s, t, c, i)).filter((b, i) => !brief || !b.ok || binds(t, t.checks[i]))
  const checks = joined(drafts.sort((a, b) => a.rank - b.rank || first(a) - first(b)), t.count > 0)
  const rules = !brief || t.sections.some(x => ['least', 'spread', 'pair'].includes(x.by)) ? counted(t) : null, bear = borne(s, t)
  const list = [...checks, rules, brief && bear?.ok ? null : bear].filter(b => b !== null)
  for (const b of list) if (b.main && t.count) b.said = [b.said, w.decides].filter(Boolean).join(' ')
  return [...list, ...joined(t.cross.map((x, i) => crossed(s, t, x, i)), false)]
}
