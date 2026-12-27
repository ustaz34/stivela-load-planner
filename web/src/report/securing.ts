// The securing calculation on paper: how many straps, where they go, and every choice the
// numbers rest on. The engine's answer is `Securing` in crates/loadplan-core/src/secure; only
// what is printed is named here. Millimetres, kg and daN.
import { cm, num } from '../format'
import { strings } from '../i18n'
import type { Securing as Choices } from '../state/doc'
import { beside, holds, lashable, leansOn, type Dir, type Securing as Answer } from '../ui/lashing/answer'
import { read, strange } from '../ui/lashing/choices'
import { remedies } from '../ui/lashing/helps'
import type { Found } from '../ui/lashing/together'

export interface State {
  /** Stops already unloaded. */
  after: number
  count: number
  by: string
  bearable: boolean
  /** Lowest tension that is still enough on the road. */
  tension: number
  straps: { x: number; path: number[][] }[]
  front?: { force: number }
  sections: { count: number; mu: number; profile: number }[]
  checks: { dir: Dir; by: string; wall: number; members: { section: number; need: number; grip: number }[] }[]
  loops: { n: number; lc: number }[]
  notes: { code: string; value: number; sections: number[] }[]
}
export interface Secured {
  rules: 'en' | 'ctu' | 'vdi'
  legs: ('road' | 'rail' | 'seaA' | 'seaB' | 'seaC')[]
  walls: { id: string; front: number; side: number; rear: number }
  testLoad: number
  /** Tension of a strap, and half of its capacity. */
  ft: number
  half: number
  /** Pairs of lashing points that can be counted on. */
  pairs: number
  /** They are the holes of a perforated side frame. */
  frame?: boolean
  /** Strength of a lashing point, daN. */
  point?: number
  states: State[]
}
export interface Lashing {
  choices: Choices
  /** The shipment has more choices than these, which this version does not know. */
  odd?: boolean
  /** One for every vehicle. */
  answers: (Secured | null)[]
  /** The same without any wall, where the front wall counts: what the number is worth without
   *  the certificate. */
  open?: (Secured | null)[]
  /** What would hold the goods where straps alone do not. */
  found?: (Found | null)[]
}

/** The choices of the shipment as options for the engine; without any it takes what the
 *  Securing tab starts with. Null when one of them is unknown or senseless: the numbers would
 *  then not be those of the user. */
export const optionsOf = (c: Choices): Record<string, unknown> | null => (strange(c).length ? null : { ...read(c) })

/** The answer when it is complete enough to be printed. Half of a securing plan is worse
 *  than none. */
export function readSecured(v: unknown): Secured | null {
  const s = v as Secured, finite = (...n: unknown[]) => n.every(x => typeof x === 'number' && Number.isFinite(x))
  const state = (t: State) => finite(t.after, t.count, t.tension) && typeof t.by === 'string' && typeof t.bearable === 'boolean' &&
    t.straps.length === t.count && t.straps.every(k => finite(k.x, ...k.path.flat())) && t.sections.length > 0 && t.sections.every(k => finite(k.count, k.mu, k.profile)) &&
    t.checks.every(c => finite(c.wall) && c.members.every(m => finite(m.need, m.grip) && m.section in t.sections)) && t.loops.every(l => finite(l.n, l.lc)) && t.notes.every(n => typeof n.code === 'string')
  try {
    return s.rules in TR.rules && s.legs.length > 0 && s.legs.every(l => l in TR.leg) && typeof s.walls.id === 'string' && finite(s.walls.front, s.walls.side, s.walls.rear, s.testLoad, s.ft, s.half, s.pairs) && s.states.length > 0 && s.states.every(state) ? s : null
  } catch {
    return null
  }
}

export { holds, lashable, leansOn }

/** Why a state that holds cannot be lashed over the top. */
export function noRoom(t: State, pairs: number, frame?: boolean) {
  const w = securingWords(), near = beside(t)
  return near ? w.tooManyBeside(num(near.need), num(near.have), !!frame) : w.tooMany(num(t.count), num(pairs), !!frame)
}

const TR = {
  basis: (rules: string, legs: string) => `Dayanak: ${rules}, ${legs}`,
  rules: { en: 'EN 12195-1:2010', ctu: 'CTU Kodu (2014; katsayılar 2026 metniyle aynı)', vdi: 'VDI 2700' }, leg: { road: 'karayolu', rail: 'demiryolu', seaA: 'deniz alanı A', seaB: 'deniz alanı B', seaC: 'deniz alanı C' },
  most: 'Gergi kayışı', mostMore: 'araçta en az', stf: 'Ön gerdirme (STF)', lc: 'Kayış dayanımı (LC)', each: 'her kayışta en az', mu: 'Sürtünme katsayısı', muMore: 'mal ile zemin arası', muLeast: 'en küçüğü, mala göre değişir',
  walls: 'Duvarların dayanımı', wall: { none: 'hesaba katılmadı', own: 'girilen değer' } as Record<string, string>, shares: (p: string, f: string, s: string, r: string) => `ön ${f}, yan ${s}, arka ${r}; deney yükü ${p}`,
  when: 'Ne zaman', count: 'Kayış', keep: 'Yolda en az (daN)', reason: 'Sayıyı belirleyen', where: 'Kayışların yeri, ön duvardan (m)', now: 'Yola çıkarken', after: (n: number, name: string) => `Durak ${n} sonrası${name ? ` (${name})` : ''}`,
  noStrap: 'Kayış gerekmiyor; yük duvarlara dayalı kalmalı.', fails: 'Üstten bağlama yetmiyor, başka bir yöntem gerekir.', failsShort: 'tek başına yetmez', alone: 'Kayış tek başına yetmez',
  by: { front: 'öne kayma', side: 'yana kayma', rear: 'arkaya kayma', tiltFront: 'öne devrilme', tiltSide: 'yana devrilme', tiltRear: 'arkaya devrilme', spread: 'kayışların mala dağılımı', least: '4 tona en az bir kayış', pair: 'serbest duran mala iki kayış', none: 'duvarlar tutuyor' } as Record<string, string>,
  rests: (list: string) => `Hesap şunlara dayanır: ${list}. Biri eksikse bu kayış sayısı yetmeyebilir.`,
  rings: 'her bağlama noktasına tek kayış takılı', frame: (daN: string) => `bağlama noktası olarak delikli yan çerçeve var (delik başına en çok ${daN}, her yanda metrede en çok 3 kayış)`,
  cert: (name: string) => `aracın ${name} belgesi var`, certOwn: 'duvarların bu dayanımı belgeli', against: (list: string) => `yük ${list} plandaki gibi dayalı`, at: { front: 'ön duvara', side: 'yan duvarlara', rear: 'arka kapıya' } as Record<Dir, string>, clean: 'zemin süpürülmüş', matsFloor: 'malların altında kaydırmaz mat', matsAll: 'malların altında ve katların arasında kaydırmaz mat', fillFront: 'ön duvarla yük arası doldurulmuş', fillSide: 'yanlardaki boşluk doldurulmuş', fillRear: 'yükle kapı arası doldurulmuş',
  bar: (n: string) => `yükün arkasında ${n} tutan dayama, ağ ya da yük barı`, loops: (n: string, lc: string) => `yükün önünden dolanıp arkaya gerilen ${n} kayış (LC en az ${lc})`, profile: (n: string) => `kayışların altında en az ${n} uzunluğunda kenar profili`,
  note: {
    flat: () => 'Kayışlar 30 dereceden yatık duruyor: üstten bağlama bu yükü tutmaz, başka bir yöntem gerekir.', crush: () => 'Mallar gereken sayıda kayışın baskısını taşımıyor. Malları duvarlara dayayın, paletleyin ya da gövdesi daha dayanıklı bir araç seçin.', short: () => 'Üstten geçen kayışlar, sayıları ne olursa olsun bu yükü tutmuyor: başka bir yöntem gerekir.',
    framePoints: n => `Hesapça gereken kayış, delikli yan çerçevenin her yanda alabileceği ${n} kayıştan fazla: üstten kayışla bağlanamaz. Malı dayayın, kaydırmaz mat serin ya da doğrudan bağlayın.`, frameBeside: n => `Yükün bir bölümünde, yanındaki delikli çerçevenin alabileceğinden çok kayış gerekiyor: en çok ${n} (metrede 3). Üstten kayışla bağlanamaz. Malı dayayın, kaydırmaz mat serin ya da doğrudan bağlayın.`,
    points: n => `Hesapça gereken kayış, bu boyda bir araçta hesaba katılabilecek ${n} çift bağlama noktasından fazla: üstten kayışla bağlanamaz. Aracın noktaları yetmiyorsa malı dayayın, kaydırmaz mat serin ya da doğrudan bağlayın.`, beside: n => `Yükün bir bölümünde, üzerinden geçmesi gereken kayış sayısı kadar bağlama noktası yok: yanına en çok ${n} çift düşer. Üstten kayışla bağlanamaz. Aracın noktaları yetmiyorsa malı dayayın, kaydırmaz mat serin ya da doğrudan bağlayın.`, tension: () => 'Seçilen gerginlik kayış dayanımının yarısını aşıyor; hesap yarısıyla yapıldı.', nearTilt: () => 'Mallar devrilme sınırına yakın: 0,5 g’de ayakta kalır, 0,6 g’de devrilir.',
    hollow: n => `Malların arasındaki boyuna boşluklar toplam ${n}. 15 cm’den fazlasını doldurun.`, soft: () => 'Kayış altındaki koliler çökerse gerginlik düşer: kenar profili kullanın.', assumed: () => 'Bu yüzeyler için tablo değeri yok; sürtünme katsayısı varsayıldı.',
  } as Record<string, (n: string) => string>,
  otherNote: 'Programın “Yük bağlama” bölümünde bu araçla ilgili başka bir uyarı var.',
  duty: 'Kayış sayısı, her kayışa bu gerginliğin gerçekten verildiğini varsayar. Kenar koruyucu kullanın, cırcırları sırayla iki yana koyun, kısa bir sürüşten sonra bütün kayışları yeniden gerin.',
  aid: 'Bu bir hesap yardımıdır; muayene ya da uygunluk belgesi değildir.',
  sign: 'Gergi kayışı',
  tooMany: (n: string, pairs: string, frame: boolean) => `Hesapça ${n} kayış; ${frame ? `yan çerçeveye en çok ${pairs} kayış` : `bağlama noktası ${pairs} çift`}: üstten bağlanamaz.`,
  tooManyBeside: (n: string, pairs: string, frame: boolean) => `Hesapça yükün üzerinden ${n} kayış; ${frame ? `yanındaki çerçeveye en çok ${pairs} kayış` : `yanında en çok ${pairs} çift bağlama noktası`}: üstten bağlanamaz.`,
  wallSaid: (daN: string, name: string) => `Ön duvar dayanımı sayıldı: ${daN} (${name}). Araçta bu belge ya da etiket yoksa buradaki kayış sayısı geçersizdir.`,
  wallPlain: (daN: string, name: string) => `Ön duvar dayanımı sayıldı: ${daN} (${name}). Araçta bu belge ya da etiket yoksa duvarı saymayın.`,
  without: (n: string) => `Belgesiz en az ${n} kayış gerekir.`, withoutFails: 'Belgesiz üstten kayışla bağlanamaz.',
  wallItem: (name: string) => `Araçta ${name} etiketi ya da belgesi görüldü (hesap ön duvarı sayıyor)`, wallItemOwn: 'Ön duvarın girilen dayanımının belgesi görüldü',
  noWeight: (names: string) => `Kayış sayısı hesaplanamadı: ${names} için ağırlık girilmemiş. Ağırlıkları yazıp raporu yeniden alın.`,
}

export const securingWords = strings<typeof TR>({
  tr: TR,
  en: {
    basis: (rules, legs) => `Basis: ${rules}, ${legs}`,
    rules: { en: 'EN 12195-1:2010', ctu: 'CTU Code (2014, same coefficients as the 2026 text)', vdi: 'VDI 2700' }, leg: { road: 'road', rail: 'rail', seaA: 'sea area A', seaB: 'sea area B', seaC: 'sea area C' },
    most: 'Lashing straps', mostMore: 'on board at least', stf: 'Tension (STF)', lc: 'Lashing capacity (LC)', each: 'per strap at least', mu: 'Friction factor', muMore: 'goods on the floor', muLeast: 'the lowest, differs with the goods',
    walls: 'Strength of the walls', wall: { none: 'not counted', own: 'as entered' }, shares: (p, f, s, r) => `front ${f}, sides ${s}, rear ${r}; test load ${p}`,
    when: 'When', count: 'Straps', keep: 'On the road at least (daN)', reason: 'Number decided by', where: 'Position of the straps from the front wall (m)', now: 'On departure', after: (n, name) => `After stop ${n}${name ? ` (${name})` : ''}`,
    noStrap: 'No strap needed; the cargo must stay against the walls.', fails: 'Top-over lashing is not enough, another method is needed.', failsShort: 'not enough alone', alone: 'Straps alone are not enough',
    by: { front: 'sliding forward', side: 'sliding sideways', rear: 'sliding backward', tiltFront: 'tilting forward', tiltSide: 'tilting sideways', tiltRear: 'tilting backward', spread: 'spread over the goods', least: 'one strap for every 4 t', pair: 'two on goods standing free', none: 'held by the walls' },
    rests: list => `The calculation rests on this: ${list}. If one is missing, this number of straps may not be enough.`,
    rings: 'one strap hooks into each lashing point', frame: daN => `there is a perforated side frame for the straps (${daN} a hole at most, 3 straps a metre on each side at most)`,
    cert: name => `the vehicle has an ${name} certificate`, certOwn: 'this strength of the walls is certified', against: list => `the cargo rests against ${list} as in the plan`, at: { front: 'the front wall', side: 'the side walls', rear: 'the rear doors' }, clean: 'the floor is swept', matsFloor: 'anti-slip mats under the goods', matsAll: 'anti-slip mats under the goods and between the tiers', fillFront: 'the void at the front wall is filled', fillSide: 'the voids at the sides are filled', fillRear: 'the void at the doors is filled',
    bar: n => `a brace, net or load bar behind the cargo that holds ${n}`, loops: (n, lc) => `${n} ${n === '1' ? 'strap' : 'straps'} around the front of the cargo (LC at least ${lc})`, profile: n => `edge profiles at least ${n} long under the straps`,
    note: {
      flat: () => 'The straps run flatter than 30 degrees: top-over lashing does not hold this cargo, another method is needed.', crush: () => 'The goods do not bear the pressure of the straps they need. Block them against walls, put them on pallets or choose a vehicle with a stronger body.', short: () => 'Straps over the top do not hold this cargo, however many there are: another method is needed.',
      framePoints: n => `The calculation asks for more straps than the ${n} a perforated side frame takes on each side: straps over the top cannot do it. Block the goods, lay anti-slip mats or lash them directly.`, frameBeside: n => `Over one part of the load more straps are needed than the side frame beside it takes: ${n} at most (3 a metre). Straps over the top cannot do it. Block the goods, lay anti-slip mats or lash them directly.`,
      points: n => `The calculation asks for more straps than the ${n} pairs of lashing points that can be counted on for this vehicle: straps over the top cannot do it. If the vehicle has no more, block the goods, lay anti-slip mats or lash them directly.`, beside: n => `Over one part of the load more straps are needed than there are lashing points beside it: ${n} pairs at most. Straps over the top cannot do it. If the vehicle has no more, block the goods, lay anti-slip mats or lash them directly.`, tension: () => 'The chosen tension is above half of the lashing capacity; half was used.', nearTilt: () => 'The goods are close to tilting: stable at 0.5 g, not at 0.6 g.',
      hollow: n => `Voids along the vehicle between the goods add up to ${n}. Fill what exceeds 15 cm.`, soft: () => 'If cartons give way under a strap its tension fades: use edge profiles.', assumed: () => 'No table lists these surfaces; the friction factor is an assumption.',
    },
    otherNote: 'The securing part of the program shows another remark about this vehicle.',
    duty: 'The number of straps assumes that every strap really has this tension. Use edge protectors, place the ratchets on alternating sides, and tension all straps again after a short drive.',
    aid: 'This is a calculation aid, not a certificate of inspection or conformity.',
    sign: 'Lashing strap',
    tooMany: (n, pairs, frame) => `${n} straps by calculation; ${frame ? `the side frame takes ${pairs}` : `${pairs} pairs of points`}: not possible over the top.`,
    tooManyBeside: (n, pairs, frame) => `${n} straps over the goods by calculation; ${frame ? `the side frame beside them takes ${pairs}` : `at most ${pairs} pairs of points beside them`}: not possible over the top.`,
    wallSaid: (daN, name) => `The strength of the front wall is counted: ${daN} (${name}). If the vehicle has no such certificate or label, the number of straps here does not apply.`,
    wallPlain: (daN, name) => `The strength of the front wall is counted: ${daN} (${name}). If the vehicle has no such certificate or label, do not count the wall.`,
    without: n => `Without it at least ${n} strap${n === '1' ? ' is' : 's are'} needed.`, withoutFails: 'Without it straps over the top cannot do it.',
    wallItem: name => `The ${name} label or certificate of the vehicle has been seen (the calculation counts the front wall)`, wallItemOwn: 'Proof of the entered strength of the front wall has been seen',
    noWeight: names => `The number of straps cannot be worked out: ${names} without a weight. Enter the weights and print the report again.`,
  },
  de: {
    basis: (rules, legs) => `Grundlage: ${rules}, ${legs}`,
    rules: { en: 'EN 12195-1:2010', ctu: 'CTU-Code (2014, Beiwerte wie in der Fassung 2026)', vdi: 'VDI 2700' }, leg: { road: 'Straße', rail: 'Schiene', seaA: 'Seegebiet A', seaB: 'Seegebiet B', seaC: 'Seegebiet C' },
    most: 'Zurrgurte', mostMore: 'mindestens mitführen', stf: 'Vorspannkraft (STF)', lc: 'Zurrkraft (LC)', each: 'je Gurt mindestens', mu: 'Reibbeiwert', muMore: 'Ware auf Ladeboden', muLeast: 'der kleinste, je nach Ware',
    walls: 'Festigkeit der Wände', wall: { none: 'nicht angesetzt', own: 'wie eingegeben' }, shares: (p, f, s, r) => `vorn ${f}, seitlich ${s}, hinten ${r}; Prüflast ${p}`,
    when: 'Wann', count: 'Gurte', keep: 'Unterwegs mindestens (daN)', reason: 'Maßgebend', where: 'Lage der Gurte ab Stirnwand (m)', now: 'Bei Abfahrt', after: (n, name) => `Nach Stopp ${n}${name ? ` (${name})` : ''}`,
    noStrap: 'Kein Gurt nötig; die Ladung muss an den Wänden anliegen.', fails: 'Niederzurren reicht nicht, ein anderes Verfahren ist nötig.', failsShort: 'allein zu wenig', alone: 'Gurte allein reichen nicht',
    by: { front: 'Rutschen nach vorn', side: 'Rutschen zur Seite', rear: 'Rutschen nach hinten', tiltFront: 'Kippen nach vorn', tiltSide: 'Kippen zur Seite', tiltRear: 'Kippen nach hinten', spread: 'Verteilung auf die Ware', least: 'ein Gurt je 4 t', pair: 'zwei auf frei stehender Ware', none: 'Wände halten' },
    rests: list => `Die Rechnung beruht darauf: ${list}. Fehlt etwas davon, reicht diese Zahl von Gurten womöglich nicht.`,
    rings: 'ein Gurt je Zurrpunkt', frame: daN => `Lochaußenrahmen für die Gurte vorhanden (höchstens ${daN} je Loch, höchstens 3 Gurte je Meter und Seite)`,
    cert: name => `Fahrzeug mit Zertifikat ${name}`, certOwn: 'diese Festigkeit der Wände ist zertifiziert', against: list => `Ladung liegt wie geplant ${list} an`, at: { front: 'an der Stirnwand', side: 'an den Seitenwänden', rear: 'an den Hecktüren' }, clean: 'Ladeboden besenrein', matsFloor: 'Antirutschmatten unter der Ware', matsAll: 'Antirutschmatten unter der Ware und zwischen den Lagen', fillFront: 'Lücke zur Stirnwand gefüllt', fillSide: 'Lücken an den Seiten gefüllt', fillRear: 'Lücke zu den Türen gefüllt',
    bar: n => `Abstützung, Netz oder Ladebalken für ${n} hinter der Ladung`, loops: (n, lc) => `${n} ${n === '1' ? 'Gurt' : 'Gurte'} um die Stirnseite der Ladung (Kopflasching, LC mindestens ${lc})`, profile: n => `mindestens ${n} lange Kantenprofile unter den Gurten`,
    note: {
      flat: () => 'Die Gurte verlaufen flacher als 30 Grad: Niederzurren hält diese Ladung nicht, ein anderes Verfahren ist nötig.', crush: () => 'Die Ware trägt den Druck der nötigen Gurte nicht. Ware an Wände stellen, palettieren oder ein Fahrzeug mit festerem Aufbau wählen.', short: () => 'Niederzurren hält diese Ladung auch mit noch so vielen Gurten nicht: ein anderes Verfahren ist nötig.',
      framePoints: n => `Rechnerisch sind mehr Gurte nötig als die ${n}, die der Lochaußenrahmen je Seite aufnimmt: Niederzurren allein geht nicht. Die Ware abstützen, Antirutschmatten legen oder direkt zurren.`, frameBeside: n => `Über einem Teil der Ladung sind mehr Gurte nötig, als der Lochaußenrahmen daneben aufnimmt: höchstens ${n} (3 je Meter). Niederzurren allein geht nicht. Die Ware abstützen, Antirutschmatten legen oder direkt zurren.`,
      points: n => `Rechnerisch sind mehr Gurte nötig als die ${n} Paar Zurrpunkte, mit denen bei diesem Fahrzeug gerechnet werden kann: Niederzurren allein geht nicht. Hat das Fahrzeug nicht mehr, die Ware abstützen, Antirutschmatten legen oder direkt zurren.`, beside: n => `Über einem Teil der Ladung sind mehr Gurte nötig, als Zurrpunkte daneben liegen: höchstens ${n} Paar. Niederzurren allein geht nicht. Hat das Fahrzeug nicht mehr, die Ware abstützen, Antirutschmatten legen oder direkt zurren.`, tension: () => 'Die gewählte Vorspannkraft liegt über der Hälfte der Zurrkraft; gerechnet wurde mit der Hälfte.', nearTilt: () => 'Die Ware ist nahe am Kippen: standfest bei 0,5 g, nicht bei 0,6 g.',
      hollow: n => `Lücken in Längsrichtung zwischen der Ware ergeben zusammen ${n}. Was über 15 cm hinausgeht, füllen.`, soft: () => 'Geben Kartons unter einem Gurt nach, lässt die Spannung nach: Kantenprofile verwenden.', assumed: () => 'Für diese Oberflächen gibt es keinen Tabellenwert; der Reibbeiwert ist angenommen.',
    },
    otherNote: 'Im Programmteil Ladungssicherung steht ein weiterer Hinweis zu diesem Fahrzeug.',
    duty: 'Die Zahl der Gurte setzt voraus, dass jeder Gurt diese Spannung wirklich hat. Kantenschützer verwenden, Ratschen abwechselnd auf beide Seiten setzen und nach kurzer Fahrt alle Gurte nachspannen.',
    aid: 'Dies ist eine Rechenhilfe, keine Prüf- oder Konformitätsbescheinigung.',
    sign: 'Zurrgurt',
    tooManyBeside: (n, pairs, frame) => `Rechnerisch ${n} Gurte über der Ladung, ${frame ? `der Rahmen daneben nimmt ${pairs} auf` : `daneben höchstens ${pairs} Paar Zurrpunkte`}: Niederzurren allein geht nicht.`,
    tooMany: (n, pairs, frame) => `Rechnerisch ${n} Gurte, ${frame ? `der Lochaußenrahmen nimmt ${pairs} auf` : `nur ${pairs} Paar Zurrpunkte`}: Niederzurren allein geht nicht.`,
    wallSaid: (daN, name) => `Die Festigkeit der Stirnwand ist angesetzt: ${daN} (${name}). Ohne dieses Zertifikat oder Schild am Fahrzeug gilt die Gurtzahl hier nicht.`,
    wallPlain: (daN, name) => `Die Festigkeit der Stirnwand ist angesetzt: ${daN} (${name}). Ohne dieses Zertifikat oder Schild am Fahrzeug die Wand nicht ansetzen.`,
    without: n => `Ohne sind mindestens ${n} ${n === '1' ? 'Gurt' : 'Gurte'} nötig.`, withoutFails: 'Ohne geht es mit Niederzurren allein nicht.',
    wallItem: name => `Schild oder Zertifikat ${name} des Fahrzeugs gesehen (die Rechnung setzt die Stirnwand an)`, wallItemOwn: 'Nachweis der eingegebenen Festigkeit der Stirnwand gesehen',
    noWeight: names => `Die Zahl der Gurte lässt sich nicht berechnen: ${names} ohne Gewicht. Gewichte eintragen und den Bericht neu erstellen.`,
  },
})

const L = 'EN 12642 L'
/** The certificates the shares of the walls are taken from. */
const CERTIFICATE: Record<string, string> = { xl: 'EN 12642 XL', boxL: L, dropL: L, tiltL: L, tiltL16: 'EN 12642:2016 L', swap: 'EN 283', van: 'DIN 75410-3' }
const certificate = (s: Secured, c: Choices) => { const name = CERTIFICATE[s.walls.id] ?? ''; return name === L && c.old === true ? 'EN 12642:2006 L' : name }

export const wallName = (s: Secured, c: Choices) => securingWords().wall[s.walls.id] ?? (certificate(s, c) || (s.walls.id === 'container' ? 'ISO 1496' : '–'))

/** Strongest the front wall counts in any state, daN; 0 where the numbers do not lean on it. */
export const frontWall = (s: Secured) => (leansOn(s.states).includes('front') ? Math.max(0, ...s.states.map(t => t.front?.force ?? 0)) * 100 : 0)

/** What has to be seen on the vehicle for the front wall to count. */
export function wallProof(s: Secured, c: Choices) {
  const w = securingWords()
  return s.walls.id === 'own' ? w.wallItemOwn : w.wallItem(wallName(s, c))
}

/** What has to be true on the ramp for the numbers to hold. */
export function conditions(s: Secured, c: Choices) {
  const w = securingWords(), daN = (n: number) => `${num(n)} daN`, name = certificate(s, c), used = leansOn(s.states)
  const loops = Math.max(...s.states.map(t => t.loops.reduce((n, l) => n + l.n, 0))), profile = Math.max(...s.states.flatMap(t => t.sections.map(k => k.profile)))
  return [
    used.length > 0 && name && w.cert(name), used.length > 0 && s.walls.id === 'own' && w.certOwn, used.length > 0 && w.against(used.map(d => w.at[d]).join(', ')), c.clean !== false && w.clean, c.mats === 'floor' && w.matsFloor, c.mats === 'all' && w.matsAll,
    c.fillFront === true && w.fillFront, c.fillSide === true && w.fillSide, c.fillRear === true && w.fillRear, Number(c.bar) > 0 && w.bar(daN(Number(c.bar))),
    loops > 0 && w.loops(num(loops), daN(Math.ceil(Math.max(...s.states.flatMap(t => t.loops.map(l => l.lc)))))), profile > 0 && w.profile(`${cm(profile)} cm`),
    s.states.some(t => t.count > 0) && (s.frame ? w.frame(daN(s.point ?? 2000)) : w.rings),
  ].filter((v): v is string => !!v)
}

const TONE: Record<string, 'error' | 'warning' | 'note'> = { flat: 'error', crush: 'error', short: 'error', points: 'error', beside: 'error', tension: 'warning', nearTilt: 'warning', hollow: 'warning', soft: 'note', assumed: 'note' }
const RANK = { error: 0, warning: 1, note: 2 }

/** Remarks about the straps themselves; beside a load that no strap holds they would only
 *  mislead. */
const OF_STRAPS = ['points', 'beside', 'soft', 'tension']

/** Every remark once, the gravest first. */
export function remarks(s: Secured) {
  const w = securingWords(), worst = new Map<string, number>()
  for (const t of s.states) {
    const held = holds(t)
    for (const n of t.notes) if (held || !OF_STRAPS.includes(n.code)) worst.set(n.code, Math.max(worst.get(n.code) ?? 0, n.value || 0))
    if (!held && !t.notes.some(n => n.code === 'flat' || n.code === 'crush')) worst.set(t.bearable ? 'short' : 'crush', 0)
  }
  // Beside a side frame the two remarks on points speak of its holes.
  const said = (code: string) => (s.frame && code === 'points' ? 'framePoints' : s.frame && code === 'beside' ? 'frameBeside' : code)
  const list = [...worst].map(([code, v]) => ({ tone: TONE[code] ?? 'warning', text: w.note[said(code)]?.(code === 'hollow' ? `${cm(v)} cm` : num(v)) ?? w.otherNote }))
  return list.filter((r, i) => list.findIndex(q => q.text === r.text) === i).sort((a, b) => RANK[a.tone] - RANK[b.tone])
}

/** What would hold the goods where straps alone do not; nothing when the answer lacks something
 *  the sentences need. */
export function instead(s: Secured, found: Found | null, name: (t: { after: number }) => string): string[] {
  try { return remedies(s as unknown as Answer, found, name) } catch { return [] }
}
