// The film second by second, and what it says in three languages. 120 beats a minute: a beat is
// half a second, a bar is two, and every cut falls on a bar.
import type { Lang } from '../../../web/src/i18n'

export const FPS = 30, BEAT = 0.5
/** Where the parts begin, in seconds. */
export const AT = { list: 0, truck: 4, load: 8, axle: 22, wait: 28, brake: 31, out: 40, end: 50, over: 58 }
/** Seconds after `out` at which the loader taps, and the next block comes. */
export const TAPS = [2.5, 4, 5.5, 7]
/** Seconds a block needs to come in; its last piece stands LAND seconds after its start. */
export const COME = 1.15, LAND = 0.95
/** When block `i` of `n` starts, so that it lands on a beat: the last ones follow twice as fast. */
export const start = (i: number, n: number) => AT.load + 1.5 - LAND + (i <= n - 6 ? i * 2 * BEAT : (n - 6) * 2 * BEAT + (i - (n - 6)) * BEAT)

export interface Words {
  list: [string, string]
  head: [string, string, string, string]
  truck: string
  fits: [string, string]
  pieces: string
  full: string
  axle: [string, string]
  axles: { steer: string; drive: string; trailer: string }
  limit: (t: string) => string
  wait: (speed: string) => string
  waitMore: (pallets: string, t: string) => string
  loose: string
  tied: (n: string) => string
  slid: string
  held: string
  simulated: string
  out: [string, string]
  outMore: string
  end: string
  endMore: string
  free: string
}

export const WORDS: Record<Lang, Words> = {
  tr: {
    list: ['Elinizde bir', 'yük listesi var.'], head: ['Ürün', 'Ölçü (cm)', 'kg', 'Adet'],
    truck: 'Bir de boş araç.',
    fits: ['Program her kolinin', 'yerini bulur.'], pieces: 'parça', full: 'dolu',
    axle: ['Dingil yüklerini', 'sınırla karşılaştırır.'], axles: { steer: 'Ön dingil', drive: 'Çeker dingil', trailer: 'Dorse dingilleri' }, limit: t => `sınır ${t} t`,
    wait: v => `${v} km/sa. Ani fren.`, waitMore: (n, t) => `${n} palet, ${t} ton, ön duvarda boşluk`,
    loose: 'Kayışsız', tied: n => `${n} kayışla`, slid: 'Yük ön duvara çarptı', held: 'Yük yerinde kaldı', simulated: 'Simülasyon',
    out: ['Depoda telefonla,', 'masada kâğıtla.'], outMore: 'Yükleme sırası 14 dilde. Rapor, Excel ve video.',
    end: 'TIR ve konteyner için yük planı', endMore: 'Tarayıcıda çalışır. Listeniz cihazınızdan çıkmaz.', free: 'Kodu herkes okuyabilir. Ticari olmayan kullanım serbesttir.',
  },
  en: {
    list: ['You have', 'a packing list.'], head: ['Goods', 'Size (cm)', 'kg', 'Pieces'],
    truck: 'And an empty trailer.',
    fits: ['The program finds a place', 'for every carton.'], pieces: 'pieces', full: 'full',
    axle: ['It checks every axle load', 'against its limit.'], axles: { steer: 'Steering axle', drive: 'Drive axle', trailer: 'Trailer axles' }, limit: t => `limit ${t} t`,
    wait: v => `${v} km/h. Emergency stop.`, waitMore: (n, t) => `${n} pallets, ${t} tonnes, a gap at the front wall`,
    loose: 'No straps', tied: n => `${n} straps`, slid: 'The load hit the front wall', held: 'The load stayed in place', simulated: 'Simulation',
    out: ['A phone on the dock,', 'paper on the desk.'], outMore: 'Loading order in 14 languages. Report, Excel and video.',
    end: 'Load plans for trailers and containers', endMore: 'Runs in the browser. Your list never leaves your device.', free: 'The source is open to read. Noncommercial use is free.',
  },
  de: {
    list: ['Sie haben', 'eine Packliste.'], head: ['Ware', 'Maße (cm)', 'kg', 'Stück'],
    truck: 'Und einen leeren Auflieger.',
    fits: ['Jeder Karton findet', 'seinen Platz.'], pieces: 'Stück', full: 'gefüllt',
    axle: ['Jede Achslast im Vergleich', 'mit ihrer Grenze.'], axles: { steer: 'Vorderachse', drive: 'Antriebsachse', trailer: 'Aufliegerachsen' }, limit: t => `Grenze ${t} t`,
    wait: v => `${v} km/h. Vollbremsung.`, waitMore: (n, t) => `${n} Paletten, ${t} Tonnen, eine Lücke an der Stirnwand`,
    loose: 'Ohne Gurte', tied: n => `Mit ${n} Gurten`, slid: 'Die Ladung schlug an die Stirnwand', held: 'Die Ladung blieb stehen', simulated: 'Simulation',
    out: ['Das Telefon an der Rampe,', 'das Papier am Tisch.'], outMore: 'Ladereihenfolge in 14 Sprachen. Bericht, Excel und Video.',
    end: 'Ladepläne für Lkw und Container', endMore: 'Läuft im Browser. Ihre Liste verlässt Ihr Gerät nicht.', free: 'Der Quellcode ist einsehbar. Nichtkommerzielle Nutzung ist frei.',
  },
}
