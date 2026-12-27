// What the checks found, in words.
import type { Issue, IssueCode, Stats, Vehicle } from '../model'
import { askedShare } from './balance/statics'
import { cm, kg, num, pct } from '../format'
import { strings } from '../i18n'

type Words = Record<IssueCode, (i: Issue, left: boolean) => string> & { axles: Record<string, string>; /** Added where the empty vehicle already misses the share. */ emptyShort: (empty: string) => string }

export const issueWords: () => Words = strings<Words>({
  tr: {
    axles: { steer: 'Ön dingil', drive: 'Çeker dingil', trailer: 'Dorse dingil grubu', kingpin: 'King pin', front: 'Ön dingil', rear: 'Arka dingil', gross: 'Toplam ağırlık' },
    outside: () => 'Yük araçtan taşıyor',
    overlap: i => (i.severity === 'error' ? 'İki parça aynı yeri kaplıyor' : `İki parça arasında ${num(i.value)} mm var, ${num(i.limit)} mm isteniyor`),
    blocked: () => 'Parça kullanılamayan bir bölgede',
    tooMany: () => 'Listede olandan çok parça yerleşmiş',
    orientation: () => 'Parça izin verilmeyen yüzüne yatırılmış',
    door: () => 'Parça bu haliyle kapıdan geçmez',
    support: i => `Tabanının ${pct(i.value)} kadarı desteklenen parça var, en az ${pct(i.limit)} gerekli`,
    crushed: i => `Üstüne ${kg(i.value)} binen parça var, dayanımı ${kg(i.limit)}`,
    floor: () => 'Tabana konması gereken parça üstte',
    palletBase: () => 'Palet, koli ya da başka yükün üstünde duruyor',
    stackDoor: i => `Üst üste paletler kapıdan yüksek: ${cm(i.value)} cm, kapı ${cm(i.limit)} cm`,
    stopOrder: () => 'Sonraki durağın yükü öncekinin önünü kapatıyor',
    loadOrder: () => 'Bir gruba yükleme sırası geldiğinde ulaşılamıyor',
    weight: i => `Yük ${kg(i.value)}, aracın taşıma sınırı ${kg(i.limit)}`,
    axle: i => `${issueWords().axles[i.axle ?? 'gross']} ${kg(i.value)}, sınır ${kg(i.limit)}`,
    axleLight: i => `${issueWords().axles[i.axle ?? 'gross']} çok hafif: ${kg(i.value)}, en az ${kg(i.limit)} olmalı`,
    sideBalance: (i, left) => `Ağırlık merkezi ortadan ${num(i.value / 10, 1)} cm ${left ? 'solda' : 'sağda'}`,
    lengthBalance: i => `Ağırlık merkezi boyuna ortadan ${num(i.value / 10)} cm uzakta`,
    emptyShort: empty => `araç boşken de payı ${empty}`,
  },
  en: {
    axles: { steer: 'Steering axle', drive: 'Drive axle', trailer: 'Trailer axle group', kingpin: 'Kingpin', front: 'Front axle', rear: 'Rear axle', gross: 'Gross weight' },
    outside: () => 'Cargo sticks out of the vehicle',
    overlap: i => (i.severity === 'error' ? 'Two pieces take up the same space' : `Two pieces are ${num(i.value)} mm apart, ${num(i.limit)} mm is asked for`),
    blocked: () => 'A piece stands in an area that cannot be used',
    tooMany: () => 'More pieces are placed than ordered',
    orientation: () => 'A piece lies on a side it must not lie on',
    door: () => 'A piece does not pass the doors this way',
    support: i => `A piece rests on only ${pct(i.value)} of its base, at least ${pct(i.limit)} is needed`,
    crushed: i => `A piece carries ${kg(i.value)}, it can take ${kg(i.limit)}`,
    floor: () => 'A piece that belongs on the floor stands on others',
    palletBase: () => 'A pallet stands on cartons or other goods',
    stackDoor: i => `Stacked pallets are higher than the door: ${cm(i.value)} cm, door ${cm(i.limit)} cm`,
    stopOrder: () => 'Goods for a later stop block an earlier one',
    loadOrder: () => 'A group cannot be reached when it is its turn',
    weight: i => `Payload is ${kg(i.value)}, the limit is ${kg(i.limit)}`,
    axle: i => `${issueWords().axles[i.axle ?? 'gross']} ${kg(i.value)}, limit ${kg(i.limit)}`,
    axleLight: i => `${issueWords().axles[i.axle ?? 'gross']} too light: ${kg(i.value)}, needs at least ${kg(i.limit)}`,
    sideBalance: (i, left) => `Centre of gravity is ${num(i.value / 10, 1)} cm ${left ? 'left' : 'right'} of the middle`,
    lengthBalance: i => `Centre of gravity is ${num(i.value / 10)} cm from the middle lengthwise`,
    emptyShort: empty => `the empty vehicle already has only ${empty}`,
  },
  de: {
    axles: { steer: 'Lenkachse', drive: 'Antriebsachse', trailer: 'Achsaggregat des Aufliegers', kingpin: 'Sattellast', front: 'Vorderachse', rear: 'Hinterachse', gross: 'Gesamtgewicht' },
    outside: () => 'Ladung ragt aus dem Fahrzeug',
    overlap: i => (i.severity === 'error' ? 'Zwei Packstücke belegen denselben Platz' : `Zwei Packstücke haben ${num(i.value)} mm Abstand, gewünscht sind ${num(i.limit)} mm`),
    blocked: () => 'Ein Packstück steht in einem gesperrten Bereich',
    tooMany: () => 'Es sind mehr Packstücke verladen als bestellt',
    orientation: () => 'Ein Packstück liegt auf einer unzulässigen Seite',
    door: () => 'Ein Packstück passt so nicht durch die Tür',
    support: i => `Ein Packstück liegt nur zu ${pct(i.value)} auf, nötig sind ${pct(i.limit)}`,
    crushed: i => `Ein Packstück trägt ${kg(i.value)}, erlaubt sind ${kg(i.limit)}`,
    floor: () => 'Ein Packstück, das auf den Boden gehört, steht oben',
    palletBase: () => 'Eine Palette steht auf Kartons oder anderer Ware',
    stackDoor: i => `Gestapelte Paletten sind höher als die Tür: ${cm(i.value)} cm, Tür ${cm(i.limit)} cm`,
    stopOrder: () => 'Ware für einen späteren Stopp versperrt einen früheren',
    loadOrder: () => 'Eine Gruppe ist beim Beladen nicht erreichbar',
    weight: i => `Nutzlast ${kg(i.value)}, erlaubt sind ${kg(i.limit)}`,
    axle: i => `${issueWords().axles[i.axle ?? 'gross']} ${kg(i.value)}, erlaubt sind ${kg(i.limit)}`,
    axleLight: i => `${issueWords().axles[i.axle ?? 'gross']} zu leicht: ${kg(i.value)}, mindestens ${kg(i.limit)}`,
    sideBalance: (i, left) => `Schwerpunkt ${num(i.value / 10, 1)} cm ${left ? 'links' : 'rechts'} der Mitte`,
    lengthBalance: i => `Schwerpunkt ${num(i.value / 10)} cm von der Längsmitte entfernt`,
    emptyShort: empty => `schon leer sind es nur ${empty}`,
  },
})

/** A finding in words. How far the load is off the middle stands in the finding itself, to which
 *  side only in the figures of the vehicle. */
export function say(i: Issue, { inner, axles }: Pick<Vehicle, 'inner' | 'axles'>, s: Pick<Stats, 'cog' | 'axles'>) {
  const words = issueWords(), text = words[i.code](i, s.cog[1] < inner[1] / 2)
  if (i.code !== 'axleLight' || (i.axle !== 'drive' && i.axle !== 'rear') || axles.type === 'none') return text
  const asked = askedShare(s, axles.leastDrive ?? 0)
  return asked.short ? `${text} (${words.emptyShort(pct(asked.empty, 1))})` : text
}
