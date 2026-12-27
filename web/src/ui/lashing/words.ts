// Words of the securing panel. Those of the full calculation are in lines.ts.
import { num } from '../../format'
import { lang, strings } from '../../i18n'
import type { Dir, Floor, Leg, Measure, NoteCode, Reason, RuleSet } from './answer'

type Names<K extends string> = Record<K, string>

/** For a phrase at the start of a sentence. */
const up = (s: string) => s[0].toLocaleUpperCase(lang.peek()) + s.slice(1)

const TR = {
  waiting: 'Plan hazırlanıyor', nothing: 'Yük listesine kalem ekleyince kayış hesabı burada görünür.', unloaded: 'Araca yüklenen mal yok, bağlanacak bir şey de yok.',
  weightless: 'Araçtaki kalemlerin ağırlığı girilmemiş, bu yüzden kayış hesabı yapılamıyor.', working: 'Hesaplanıyor', broken: 'Hesap yapılamadı. Sayfayı yenileyip yeniden deneyin.',
  unweighed: (names: string) => `Ağırlığı girilmemiş kalem var: ${names}. Gerçekte daha çok kayış gerekebilir.`,

  legs: 'Yolun neresinde', start: 'Çıkışta', after: (n: number) => `${n}. duraktan sonra`, late: (n: number, name: string) => `${n}. duraktan${name ? ` (${name})` : ''} sonra`, wrong: 'Kayış yetmiyor:',

  need: (n: string) => `${n} kayış gerekli`, needBoth: (n: string, around: string) => `${n} kayış, önde ${around} bağ gerekli`, noNeed: 'Kayış gerekmiyor', fails: 'Üstten kayış yetmiyor',
  how: { road: { front: 'sert frende', side: 'virajda', rear: 'kalkışta' }, rail: 'trende', sea: 'dalgalı denizde' } as { road: Names<Dir>; rail: string; sea: string },
  what: {
    slide: { front: 'öne kayma', side: 'yana kayma', rear: 'arkaya kayma' }, upper: { front: 'üst katların öne kayması', side: 'üst katların yana kayması', rear: 'üst katların arkaya kayması' },
    tilt: { front: 'öne devrilme', side: 'yana devrilme', rear: 'arkaya devrilme' },
  } as Record<'slide' | 'upper' | 'tilt', Names<Dir>>,
  pushes: (what: string, how: string, force: string) => `Sayıyı ${what} belirliyor: ${how} malları ${force} iter.`, lifts: (what: string, how: string, force: string) => `Sayıyı ${what} belirliyor: ${how} bu katları ${force} iter.`,
  holders: { slide: 'Sürtünme', tilt: 'Malların ağırlığı', front: 'Ön duvar', side: 'Yan duvar', rear: 'Arka kapı', bar: 'Arkadaki dayama', loops: 'Öndeki bağ', straps: 'Kayışlar' }, open: { front: 'Ön duvar sayılmıyor', side: 'Yan duvar sayılmıyor', rear: 'Arka kapı sayılmıyor' } as Names<Dir>, openAbove: 'Bu katlar duvara dayanmıyor',
  tilts: {
    front: how => `Sayıyı öne devrilme belirliyor: mallar boylarına göre yüksek, ${how} öne yatabilir.`, side: how => `Sayıyı yana devrilme belirliyor: mallar enlerine göre yüksek, ${how} yana yatabilir.`,
    rear: how => `Sayıyı arkaya devrilme belirliyor: mallar boylarına göre yüksek, ${how} arkaya yatabilir.`,
  } as Record<Dir, (how: string) => string>,
  because: {
    spread: 'Kuvvet için daha azı yeter. Ama uçtaki sıraların her birine, aradakilerde iki sırada bire kayış düşmeli.', least: 'Kuvvetleri sürtünme ve gövde tutuyor. Yük dört yandan dayanmadığı için yine de her 4 tona bir kayış gerekiyor.',
    pair: 'Kuvvet için biri yeter. Ama serbest duran mal dönmesin diye iki kayış ister.', none: 'Gövde yükü dört yandan tutuyor. Bunun için gövdenin belgesi araçta olmalı, mallar da duvarlara plandaki gibi boşluksuz dayanmalı.', brace: 'Gövde ve yükün arkasındaki dayama yükü dört yandan tutuyor. Bunun için gövdenin belgesi araçta olmalı, dayama da yazdığınız kuvveti gerçekten tutmalı.', free: 'Sürtünme bu yükü tek başına tutuyor.',
  },
  noNeedNow: 'Çıkışta kayış gerekmiyor', take: (n: string, when: string) => `Araca en az ${n} kayış alın, ${when} bu kadarı gerekiyor.`, failsLater: (when: string) => `${up(when)} üstten kayış yetmiyor.`, show: 'Göster',
  crush: (n: string, bear: string) => `${n} kayış gerekir ama mallar ancak ${bear} kayışın baskısını taşır.`, crushNone: (n: string) => `${n} kayış gerekir ama malların üstüne hiç yük konamıyor.`, crushMore: 'Malları duvarlara dayayın, paletleyin ya da gövdesi daha dayanıklı bir araç seçin.',
  flat: (angle: string) => `Kayışlar zeminle ${angle} açı yapıyor, en az 30° olmalı. Bu kadar alçak mal üstten bağlanmaz; dolgu, yük barı ya da çapraz bağ kullanın.`,
  short: 'Üstten geçen kayışlar, sayıları ne olursa olsun bu yükü tutmuyor. Dayama ya da doğrudan bağ gerekir.',
  brace: (daN: string) => `Kapı tarafındaki mallar için ${daN} tutan ahşap dayama, ağ ya da yük barı gerekir.`,
  noPoints: 'Bu hâliyle üstten bağlanamaz', tooMany: (n: string, pairs: string, frame: boolean) => `Hesapça ${n} kayış gerekir; ${frame ? `bu boydaki delikli yan çerçeveye ise her yanda en çok ${pairs} kayış takılır (metrede 3)` : `bu boyda bir araçta ise ${pairs} çift bağlama noktası hesaba katılabilir (EN 12640). Aracın noktaları buna yetmiyorsa`}${frame ? '. Daha' : ' daha'} güçlü cırcır kullanın, malı dayayın, kaydırmaz mat serin ya da doğrudan bağlayın.`,
  tooManyBeside: (n: string, pairs: string, frame: boolean) => `Hesapça yükün üzerinden ${n} kayış geçmeli, ${frame ? `yanındaki delikli çerçeveye ise her yanda en çok ${pairs} kayış takılır (metrede 3).` : `yanına ise en çok ${pairs} çift bağlama noktası düşer (kayış, noktaya en çok yarım aralık eğik iner). Aracın noktaları buna yetmiyorsa`} ${frame ? 'Daha' : 'daha'} güçlü cırcır kullanın, malı dayayın, kaydırmaz mat serin ya da doğrudan bağlayın.`,
  overBeside: 'yükün yanında ise bu kadar bağlama noktası yok',
  counted: (daN: string, frame: boolean) => (frame ? `Delikli yan çerçeve sayıldı: delik başına en çok ${daN}, her yanda metrede en çok 3 kayış. Dorsenizde böyle bir çerçeve yoksa halkaları seçin.` : 'Bağlama halkaları sayıldı (EN 12640): her noktaya bir kayış.'),
  overPoints: (pairs: string, frame: boolean) => (frame ? `bu da yan çerçeveye takılabilecek ${pairs} kayıştan fazla` : `bu da araçtaki ${pairs} çift bağlama noktasından fazla`), needsPoints: (pairs: string, frame: boolean) => (frame ? `Yan çerçevede ${pairs} kayışa yer olduğunu kontrol edin.` : `Araçta en az ${pairs} çift bağlama noktası olduğunu sayın.`),
  atLeast: (n: string) => `En az ${n} kayış (ağırlıklar eksik)`, atLeastBoth: (n: string, around: string) => `En az ${n} kayış, önde ${around} bağ (ağırlıklar eksik)`, unsure: 'Ağırlıklar eksik, sonuç kesin değil',
  wall: (daN: string, body: string) => `Ön duvar sayıldı: ${daN} (${body}). Araçta bu belge ya da etiket yoksa bu kayış sayısı geçersizdir.`,
  wallPlain: (daN: string, body: string) => `Ön duvar sayıldı: ${daN} (${body}). Araçta bu belge ya da etiket yoksa duvarı saymayın.`,
  wallWithout: (n: string) => `Belgesiz ${n} kayış gerekir.`, wallWithoutFails: 'Belgesiz üstten kayışla bağlanamaz.', noWall: 'Belge yok: duvarları sayma',
  cross: (kg: string, daN: string) => `Tek başına duran ${kg} mal için başka yol: köşelerden dört çapraz bağ, her biri en az ${daN} (LC), zemine ve araç boyuna 45°.`,
  crossTwice: (kg: string, daN: string) => `Tek başına duran ${kg} mal için başka yol: sekiz çapraz bağ, her köşeden iki, her biri en az ${daN} (LC), zemine ve araç boyuna 45°. Her bağa yükte ayrı bir halka, araçta ayrı bir bağlama noktası gerekir (her yanda dört).`,
  crossNone: (kg: string, daN: string, point: string) => `${kg} mal çapraz bağla da tutulamaz: dört bağda her birine ${daN} düşer, sekiz bağda yarısı; bu aracın bir bağlama noktası ise ${point} taşır. Yükü ön duvara ya da zemine sabitlenmiş bir dayamaya yaslayın, altına kaydırmaz mat serin ya da bağlama noktaları daha güçlü bir araç seçin.`,

  betterMore: (n: string) => `Öbür yollar (${n})`, apply: 'Böyle hesapla', instead: (now: string, then: string, all: boolean) => `${all ? 'yol boyunca ' : ''}${now} yerine ${then} kayış`, then: (n: string) => `${n} kayış yeter`, thenNone: 'kayış gerekmez', helps: (how: string, then: string) => `${how} ${then}`, odd: 'Dosyayla gelen bazı bağlama seçimleri geçersiz, hesaba katılmadı.', drop: 'Sil',
  measure: {
    sweep: () => 'Zemin süpürülür, buz ve kar temizlenirse', fillFront: () => 'Ön duvarla yük arası doldurulursa', fillRear: () => 'Yükle kapı arası doldurulursa', fillSide: () => 'Yanlardaki boşluk doldurulursa',
    mats: () => 'Kaydırmaz mat serilirse', matsAll: () => 'Mat katların arasına da konursa', loops: v => `Yükün önünden arkaya gerilen ${v === '1' ? 'bir' : 'iki'} bağla`, bar: v => `Yükün arkasına ${v} daN tutan yük barı ya da ağ konursa`,
    ratchet: v => `Etiketinde STF ${v} daN yazan kayışla`, xl: () => 'EN 12642 XL belgeli gövdeyle',
  } as Record<Measure, (value: string) => string>,
  partly: (then: string, leg: string) => `${leg} ${then}. Yolun geri kalanına bu yetmez.`, leaving: 'çıkışta', together: (list: string) => `${list} birlikte:`, means: {
    sweep: () => 'süpürülmüş zemin', fillFront: () => 'ön duvarla yük arasına dolgu', fillRear: () => 'yükle kapı arasına dolgu', fillSide: () => 'yanlardaki boşluğa dolgu',
    mats: () => 'kaydırmaz mat', matsAll: () => 'malın altına ve katların arasına kaydırmaz mat', loops: v => `yükün önünden arkaya gerilen ${v === '1' ? 'bir' : 'iki'} bağ`, bar: v => `yükün arkasında ${v} daN tutan dayama ya da ağ`,
    ratchet: v => `etiketinde STF ${v} daN yazan kayış`, xl: () => 'EN 12642 XL belgeli gövde',
  } as Record<Measure, (value: string) => string>,

  hand: 'Eldeki kayış', handSay: (n: string, share: string) => `${n} kayışla gereken kuvvetin ${share} kadarı tutulur.`, handAsk: 'Daha az kayış varsa sayısını yazın, ne kadarını tuttuğu hesaplanır.', handGood: 'Yeterli.', handRule: (n: string) => `Kuvvete yetiyor, ama kayış sayısı kuralı ${n} istiyor.`, handMajor: 'Yol denetiminde önemli kusur sayılır (2014/47/AB).', handGrave: 'Yol denetiminde tehlikeli kusur sayılır (2014/47/AB).',

  options: 'Hesap neye göre', body: 'Gövde', bodies: {
    xl: 'EN 12642 XL', boxL: 'EN 12642 L, kapalı kasa', dropL: 'EN 12642 L, yan kapaklı', tiltL: 'EN 12642 L, perdeli (tente)', tiltL16: 'EN 12642:2016 L, perdeli (tente)',
    container: 'ISO konteyner', swap: 'EN 283 değiştirilebilir kasa', van: 'Panelvan, DIN 75410-3 bölmeli', none: 'Belgesi yok, duvar sayma', own: 'Kendi değerlerim',
  } as Names<string>, ofVehicle: 'Araç kartındaki değerler',
  share: { front: 'Ön duvar × P', side: 'Yan duvar × P', rear: 'Arka × P' } as Names<Dir>, ownMore: (p: string) => `P sertifikadaki deney yüküdür, şimdi ${p}. Payları sertifikadan yazın: 0,5 yazınca duvar P’nin yarısını tutar.`,
  surface: 'Malın tabanı ve zemin', byKind: (floor: string) => `Malın cinsine göre, ${floor}`, floors: { plywood: 'kontrplak zemin', aluminium: 'oluklu alüminyum zemin', steel: 'paslanmaz sac zemin' } as Names<Floor>, ownMu: 'Ölçülmüş değerim var', mu: 'Sürtünme μ',
  pairs: {
    sawn_wood__plywood: 'Ahşap palet, kontrplak', sawn_wood__grooved_aluminium: 'Ahşap palet, oluklu alüminyum', sawn_wood__shrink_film: 'Ahşap palet, şrink film', sawn_wood__stainless_steel: 'Ahşap palet, paslanmaz sac',
    planed_wood__plywood: 'Rendeli ahşap, kontrplak', planed_wood__grooved_aluminium: 'Rendeli ahşap, oluklu alüminyum', planed_wood__stainless_steel: 'Rendeli ahşap, paslanmaz sac', pressed_wood__plywood: 'Preslenmiş ahşap palet, kontrplak',
    plastic_pallet__plywood: 'Plastik palet, kontrplak', plastic_pallet__grooved_aluminium: 'Plastik palet, oluklu alüminyum', plastic_pallet__stainless_steel: 'Plastik palet, paslanmaz sac',
    steel_crate__plywood: 'Çelik kasa, kontrplak', steel_crate__grooved_aluminium: 'Çelik kasa, oluklu alüminyum', steel_crate__stainless_steel: 'Çelik kasa, paslanmaz sac',
    concrete_rough__sawn_wood: 'Pürüzlü beton, ahşap takoz', concrete_smooth__sawn_wood: 'Düz beton, ahşap takoz', cardboard__cardboard: 'Karton, karton', cardboard__wood_pallet: 'Karton, ahşap palet', big_bag__wood_pallet: 'Big bag, ahşap palet',
    metal_rough__metal_rough: 'Pürüzlü metal, pürüzlü metal', painted_rough__painted_rough: 'Boyalı pürüzlü metal, aynısı', painted_smooth__painted_smooth: 'Boyalı düz metal, aynısı', metal_smooth__metal_smooth: 'Düz metal, düz metal',
  } as Names<string>,
  mats: 'Kaydırmaz mat', mat: { none: 'Yok', floor: 'Malın altında', all: 'Katlarda da' }, clean: 'Zemin süpürülmüş; buz, kar, yağ yok',
  strap: 'Kayış: ön gerdirme STF / dayanım LC, daN', straps: ['etikete bakılmadı', 'kısa kollu cırcır', '', '', 'uzun kollu cırcır'], ownStrap: 'Etiketinde başka değer var', stf: 'Ön gerdirme, STF', lc: 'Dayanım, LC',
  angle: 'Kayış açısı', angleMore: 'yükün yüksekliğinden', factor: 'Sürtünme μ', factorMore: 'zeminde',
  unread: 'STF ve LC değerini kayışın etiketinden okuyun. Etiketi okunmayan kayış hesaba katılmaz.',
  matNote: 'Kirli zeminde mat işe yaramaz. Matın belgesinde μ en az 0,6 yazmalı.',

  more: 'Diğer seçenekler', reset: 'Bütün seçimleri sil', rules: 'Kural', rule: { en: 'EN 12195-1:2010', ctu: 'CTU Kodu', vdi: 'VDI 2700' } as Names<RuleSet>, usual: 'araca göre',
  rail: 'Yolun bir bölümü trenle', sea: 'Yolun bir bölümü gemiyle', noSea: 'Hayır', seas: {
    en: { seaA: 'A: Baltık', seaB: 'B: Akdeniz, Kuzey Denizi', seaC: 'C: Karadeniz, açık deniz' }, ctu: { seaA: 'A: Akdeniz, Karadeniz, Baltık', seaB: 'B: Kuzey Denizi', seaC: 'C: açık deniz, sınırsız' },
  } as Record<'en' | 'ctu', Names<'seaA' | 'seaB' | 'seaC'>>,
  testLoad: 'Deney yükü P', lowFront: 'Ön × P, 80 cm’de', lowSide: 'Yan × P, 80 cm’de', old: 'Sertifika EN 12642:2006’ya göre', certificate: 'Bu değerler gövdenin EN 12642 sertifikasında yazar.',
  loops: 'Önden arkaya gerilen bağ', bar: 'Arkada yük barı, ağ', point: 'Bağlama noktası',
  points: 'Bağlama noktaları', pointKinds: { rings: 'Halkalar (EN 12640)', frame: 'Delikli yan çerçeve' }, filled: { fillFront: 'Ön duvarla yük arası dolu', fillSide: 'Yanlardaki boşluk dolu', fillRear: 'Yükle kapı arası dolu' }, tooWide: (most: string) => `${most}’den geniş bir boşluk dolu sayılmaz.`,

  walls: { front: 'Ön duvar', side: 'Yanlar', rear: 'Arka' } as Names<Dir>,
  why: { weak: 'dayanımı yok', gap: (gap: string) => `${gap} boşluk`, narrow: 'az dayanıyor', low: 'yük alçak', part: '80 cm payıyla', brace: (daN: string) => `dayama ${daN}` },
  gapMore: (gap: string, fill: boolean, slide: boolean | null) => `Ön duvarla yük arasında ${gap} boşluk var, bu yüzden ön duvar sayılmadı. ${slide ? `Yükü öne dayayın${fill ? ' ya da arayı sağlam dolguyla doldurun' : ''}.` : `${slide === false ? 'Yükü öne kaydırmayın: dingil sınırı aşılır.' : 'Yükü öne almadan önce dingil yüklerini denetleyin.'} ${fill ? 'Arayı, yükün kuvvetini duvara taşıyacak sağlam dolguyla (boş palet, kereste) doldurun.' : 'Kaydırmaz mat ya da doğrudan bağ kullanın.'}`}`,
  narrowMore: 'Yük ön duvarın eninin yarısından azına değiyor. Kuvvet bir yere bineceği için ön duvar sayılmadı.',
  lowMore: (h: string, least: string) => `Yük ön duvarda ${h} yüksek. Duvarın dayanımı en az ${least} yüksek yükle denendiği için sayılmadı. Sertifikada 80 cm için pay varsa “Diğer seçenekler”e yazın.`,

  places: 'Kayışların yeri', parts: 'Yükün bölümleri', drawing: (n: string) => `Üstten görünüş, ${n} kayış. Bölümü seçmek için dokunun.`, noDrawing: 'Üç boyutlu görünüm yolun bu anını gösteremiyor; kalan yük ve kayışlar bu çizimde.',
  section: 'Bölüm', load: 'Yük', count: 'Kayış', all: 'Toplam', allRows: (n: string) => `Bütün bölümler (${n})`, enclosed: 'dört yandan dayalı',
  reason: { front: 'öne kayma', side: 'yana kayma', rear: 'arkaya kayma', tiltFront: 'öne devrilme', tiltSide: 'yana devrilme', tiltRear: 'arkaya devrilme', spread: 'sıralara dağılım', least: '4 tona bir kayış', pair: 'serbest duran mal', none: 'gerekmiyor' } as Names<Reason>,
  positions: 'Ön duvardan', height: 'Yükseklik', profile: (cm: string) => `Kayışların altına en az ${cm} uzunlukta kenar profili koyun; baskıyı kayış düşmeyen sıralara da taşır.`,
  stops: 'Her duraktan sonra', stopsMore: 'Mal indikçe yük duvarlardan ayrılır. Kayış sayısı kalan yük için yeniden hesaplandı.', left: 'Kalan yük', noFit: 'yetmiyor',

  around: (n: string, lc: string) => `Yükün ön yüzüne ${n === '1' ? 'bir' : 'iki'} kayış dolayın, uçlarını iki yanda arkaya doğru bağlayın; LC en az ${lc}.`, put: (daN: string) => `Yükün arkasına ${daN} tutan dayama, ağ ya da yük barı koyun.`,
  fill: (list: string) => `${list} doldurun, mal oynamasın. Dolgu, malın kuvvetini duvara taşıyacak kadar sağlam olmalı.`, fills: { fillFront: 'ön duvarla yük arasını', fillSide: 'yanlardaki boşluğu', fillRear: 'yükle kapı arasını' },
  lay: { floor: 'Malın altına kaydırmaz mat serin.', all: 'Malın altına ve katların arasına kaydırmaz mat serin.' }, before: 'Yola çıkmadan', tie: 'Bağlarken', ties: (full: string, least: string) => [
    `Her kayışı ${full} kuvvetle gerin; gerginlik yolda ${least === full ? 'da bunun' : least} altına düşmesin. Kısa bir sürüşten sonra hepsini yeniden gerin.`, 'Keskin kenarlara köşe koruyucu, kolilere kenar profili koyun; cırcırları sırayla iki yana verin.', 'Kayışı bağlama noktasına takın; yan profile ancak üreticisi izin veriyorsa takılır.',
  ],
  unknown: 'Hesabın bilemedikleri', unknowns: ['Ambalaj sağlam mı, mal palete bağlı mı? Hesap paleti tek parça sayar.', 'Gövdenin sertifikası araçta mı, dikme ve lataların hepsi takılı mı?', 'Kayışlar, bağlama noktaları ve zemin sağlam mı?', 'Girilen ağırlıklar doğru mu?'],
  note: {
    flat: () => '', crush: () => '', points: () => '', beside: () => '', soft: () => 'Kayış altındaki koliler ezilirse gerginlik düşer; yolda daha sık gerin.',
    nearTilt: () => 'Mal devrilme sınırına yakın: 0,5 g’de duruyor, 0,6 g’de yatıyor. Sert virajda payı yok.', assumed: v => `Bu mal ve zemin için tabloda değer yok, μ ${v} sayıldı. Malın üreticisinden ya da deneyle ölçülmüş değer alın.`,
    hollow: v => `Malların arasında boyuna toplam ${v} boşluk var. 15 cm’den fazlasını doldurun, yoksa mal yolda hız alıp çarpar.`, tension: v => `Seçilen ön gerdirme, kayış dayanımının yarısından büyük. Hesap ${v} daN ile yapıldı.`,
  } as Record<NoteCode, (v: string) => string>,

  basis: { en: 'EN 12195-1:2010 denklemleriyle hesaplandı; duvarlar EN 12642:2016, bağlama noktaları EN 12640:2019.', ctu: 'CTU Kodu (IMO/ILO/UNECE) denklemleriyle hesaplandı. Katsayılar 2014 basımında ve Aralık 2026’da onaylanan metinde aynıdır; denklem ve sayfa numaraları onaylanan metnindir.', vdi: 'VDI 2700 Blatt 2 formülü ve Blatt 16’nın 2009 ivmeleriyle hesaplandı. 3,5 tona kadar araçlar EN 12195-1’in dışındadır. Blatt 16 Haziran 2026’da yenilendi, yeni değerler henüz burada yok.' } as Names<RuleSet>,
  route: (legs: string) => `Yol: ${legs}.`, leg: { road: 'karayolu', rail: 'demiryolu', seaA: 'deniz alanı A', seaB: 'deniz alanı B', seaC: 'deniz alanı C' } as Names<Leg>,
  aid: 'Bu bir hesap yardımıdır. Yükü ve aracı gören sorumlu kişinin kararının yerini tutmaz.',
  reported: 'Bu hesap, “Yük bağlama” işaretliyse yükleme raporuna da basılır.', full: 'Hesabın tamamı',
}

export const words = strings<typeof TR>({
  tr: TR,
  en: {
    waiting: 'Preparing the plan', nothing: 'The straps are worked out here as soon as the list has goods.', unloaded: 'No goods are on the vehicle, so there is nothing to secure.',
    weightless: 'The goods on the vehicle have no weight entered, so the straps cannot be worked out.', working: 'Working it out', broken: 'The engine did not answer. Reload the page and try again.',
    unweighed: names => `Goods without a weight: ${names}. More straps may be needed than shown.`,

    legs: 'Point of the trip', start: 'Leaving', after: n => `After stop ${n}`, late: (n, name) => `after stop ${n}${name ? ` (${name})` : ''}`, wrong: 'Straps are not enough:',

    need: n => `${n} strap${n === '1' ? '' : 's'} needed`, needBoth: (n, around) => `${n} strap${n === '1' ? '' : 's'}, ${around} more around the front`, noNeed: 'No straps needed', fails: 'Straps over the top are not enough',
    how: { road: { front: 'under hard braking', side: 'in a bend', rear: 'when pulling away' }, rail: 'on the train', sea: 'in heavy seas' },
    what: {
      slide: { front: 'sliding forward', side: 'sliding sideways', rear: 'sliding backward' }, upper: { front: 'upper tiers sliding forward', side: 'upper tiers sliding sideways', rear: 'upper tiers sliding backward' },
      tilt: { front: 'tilting forward', side: 'tilting sideways', rear: 'tilting backward' },
    },
    pushes: (what, how, force) => `The number comes from ${what}: ${how} the goods are pushed with ${force}.`, lifts: (what, how, force) => `The number comes from ${what}: ${how} these tiers are pushed with ${force}.`,
    holders: { slide: 'Friction', tilt: 'Weight of the goods', front: 'Front wall', side: 'Side wall', rear: 'Rear doors', bar: 'Brace at the rear', loops: 'Strap around the front', straps: 'Straps' }, open: { front: 'Front wall does not count', side: 'Side wall does not count', rear: 'Rear doors do not count' }, openAbove: 'These tiers do not lean on a wall',
    tilts: {
      front: how => `The number comes from tilting forward: the goods are tall for their length and may tip ${how}.`, side: how => `The number comes from tilting sideways: the goods are tall for their width and may tip ${how}.`,
      rear: how => `The number comes from tilting backward: the goods are tall for their length and may tip ${how}.`,
    },
    because: {
      spread: 'Fewer would do for the forces. But each row at the ends needs a strap, and every second row in between.', least: 'Friction and the body hold the forces. The load is not blocked on all four sides, so every 4 t still need one strap.',
      pair: 'One would do for the forces. But goods that stand free need two, so that they cannot turn.', none: 'The body holds the load on all four sides. For that its certificate must be in the vehicle, and the goods must stand against the walls without gaps, as in the plan.', brace: 'The body and the brace behind the goods hold the load on all four sides. For that the certificate of the body must be in the vehicle, and the brace must really hold the force you entered.', free: 'Friction alone holds this load.',
    },
    noNeedNow: 'No straps needed when leaving', take: (n, when) => `Take at least ${n} strap${n === '1' ? '' : 's'} along; that many are needed ${when}.`, failsLater: when => `${up(when)} straps over the top are not enough.`, show: 'Show',
    crush: (n, bear) => `${n} straps would be needed, but the goods bear the pressure of ${bear} only.`, crushNone: n => `${n} straps would be needed, but nothing may be put on these goods.`, crushMore: 'Block them against walls, put them on pallets or choose a vehicle with a stronger body.',
    flat: angle => `The straps meet the floor at ${angle}, and 30° is the least. Goods this low cannot be lashed over the top; use dunnage, a load bar or diagonal lashings.`,
    short: 'Straps over the top do not hold this load, however many there are. It needs blocking or direct lashing.',
    brace: daN => `The goods at the doors need timber, a net or a load bar that holds ${daN}.`,
    noPoints: 'Not with straps over the top as it stands', tooMany: (n, pairs, frame) => `The calculation asks for ${n} straps, but ${frame ? `a perforated side frame of this length takes ${pairs} on each side at most (3 a metre)` : `only ${pairs} pairs of lashing points can be counted on for a vehicle of this length (EN 12640). If yours has no more`}${frame ? '. Use' : ', use'} stronger ratchets, block the goods, lay anti-slip mats or lash them directly.`,
    tooManyBeside: (n, pairs, frame) => `The calculation puts ${n} straps over the goods, but ${frame ? `the perforated side frame beside them takes ${pairs} on each side at most (3 a metre). Use` : `no more than ${pairs} pairs of lashing points can lie beside them (a strap slants by half a spacing of the points at most). If yours has no more, use`} stronger ratchets, block the goods, lay anti-slip mats or lash them directly.`,
    overBeside: 'but there are not that many lashing points beside the goods',
    counted: (daN, frame) => (frame ? `A perforated side frame was counted: ${daN} a hole at most, 3 straps a metre on each side at most. If your trailer has none, choose the rings.` : 'Lashing rings were counted (EN 12640): one strap to each point.'),
    overPoints: (pairs, frame) => (frame ? `which is still more than the ${pairs} straps the side frame takes` : `which is still more than the ${pairs} pairs of lashing points`), needsPoints: (pairs, frame) => (frame ? `Check that the side frame has room for ${pairs} straps.` : `Check that the vehicle has at least ${pairs} pairs of lashing points.`),
    atLeast: n => `At least ${n} strap${n === '1' ? '' : 's'} (weights missing)`, atLeastBoth: (n, around) => `At least ${n} strap${n === '1' ? '' : 's'}, ${around} around the front (weights missing)`, unsure: 'Weights are missing, so this is not final',
    wall: (daN, body) => `The front wall is counted: ${daN} (${body}). If the vehicle has no such certificate or label, this number of straps does not apply.`,
    wallPlain: (daN, body) => `The front wall is counted: ${daN} (${body}). If the vehicle has no such certificate or label, do not count the wall.`,
    wallWithout: n => `Without it ${n} strap${n === '1' ? ' is' : 's are'} needed.`, wallWithoutFails: 'Without it straps over the top cannot do it.', noWall: 'No certificate: do not count the walls',
    cross: (kg, daN) => `Another way for the ${kg} that stand alone: four diagonal lashings from the corners, each with LC ${daN} at least, at 45° to the floor and to the length of the vehicle.`,
    crossTwice: (kg, daN) => `Another way for the ${kg} that stand alone: eight diagonal lashings, two at each corner, each with LC ${daN} at least, at 45° to the floor and to the length of the vehicle. Each needs its own ring on the goods and its own lashing point on the vehicle (four on each side).`,
    crossNone: (kg, daN, point) => `Diagonal lashings do not hold the ${kg} either: one of four would have to hold ${daN}, one of eight half of that, and a lashing point of this vehicle holds ${point}. Block the goods against the front wall or a stop fixed to the floor, lay anti-slip mats under them or take a vehicle with stronger points.`,

    betterMore: n => `Other ways (${n})`, apply: 'Calculate with this', instead: (now, then, all) => `${then} instead of ${now} straps${all ? ' for the whole trip' : ''}`, then: n => `${n} strap${n === '1' ? ' is' : 's are'} enough`, thenNone: 'no straps are needed', helps: (how, then) => `${how}: ${then}`, odd: 'Some securing choices that came with the file are not valid and were left out.', drop: 'Remove',
    measure: {
      sweep: () => 'With the floor swept, free of ice and snow', fillFront: () => 'With the void at the front wall filled', fillRear: () => 'With the void at the doors filled', fillSide: () => 'With the voids at the sides filled',
      mats: () => 'With anti-slip mats', matsAll: () => 'With mats between the tiers as well', loops: v => `With ${v === '1' ? 'one strap' : 'two straps'} around the front of the goods`, bar: v => `With a load bar or net behind the goods that holds ${v} daN`,
      ratchet: v => `With straps marked STF ${v} daN`, xl: () => 'With a body certified to EN 12642 XL',
    },
    partly: (then, leg) => `${then} ${leg}. The rest of the trip needs more.`, leaving: 'when leaving', together: list => `${list} together:`, means: {
      sweep: () => 'a swept floor', fillFront: () => 'a filled void at the front wall', fillRear: () => 'a filled void at the doors', fillSide: () => 'filled voids at the sides',
      mats: () => 'anti-slip mats', matsAll: () => 'anti-slip mats under the goods and between the tiers', loops: v => `${v === '1' ? 'one strap' : 'two straps'} around the front of the goods`, bar: v => `a brace or net behind the goods that holds ${v} daN`,
      ratchet: v => `straps marked STF ${v} daN`, xl: () => 'a body certified to EN 12642 XL',
    },

    hand: 'Straps at hand', handSay: (n, share) => `${n} strap${n === '1' ? ' holds' : 's hold'} ${share} of the force that is needed.`, handAsk: 'If there are fewer straps, enter how many, and see what they hold.', handGood: 'Enough.', handRule: n => `Enough for the forces, but the rules ask for ${n}.`, handMajor: 'A roadside inspection counts this as a major deficiency (2014/47/EU).', handGrave: 'A roadside inspection counts this as a dangerous deficiency (2014/47/EU).',

    options: 'What it is based on', body: 'Body', bodies: {
      xl: 'EN 12642 XL', boxL: 'EN 12642 L, box', dropL: 'EN 12642 L, drop sides', tiltL: 'EN 12642 L, curtains', tiltL16: 'EN 12642:2016 L, curtains',
      container: 'ISO container', swap: 'EN 283 swap body', van: 'Van with DIN 75410-3 partition', none: 'No certificate, count no walls', own: 'My own values',
    }, ofVehicle: 'Values of the vehicle card',
    share: { front: 'Front wall × P', side: 'Side wall × P', rear: 'Rear × P' }, ownMore: p => `P is the test load of the certificate, now ${p}. Take the shares from the certificate: with 0.5 a wall holds half of P.`,
    surface: 'Base of the goods and floor', byKind: floor => `By kind of goods, ${floor}`, floors: { plywood: 'plywood floor', aluminium: 'grooved aluminium floor', steel: 'stainless steel floor' }, ownMu: 'I have a measured value', mu: 'Friction μ',
    pairs: {
      sawn_wood__plywood: 'Wooden pallet, plywood', sawn_wood__grooved_aluminium: 'Wooden pallet, grooved aluminium', sawn_wood__shrink_film: 'Wooden pallet, shrink film', sawn_wood__stainless_steel: 'Wooden pallet, stainless steel',
      planed_wood__plywood: 'Planed wood, plywood', planed_wood__grooved_aluminium: 'Planed wood, grooved aluminium', planed_wood__stainless_steel: 'Planed wood, stainless steel', pressed_wood__plywood: 'Pressed wood pallet, plywood',
      plastic_pallet__plywood: 'Plastic pallet, plywood', plastic_pallet__grooved_aluminium: 'Plastic pallet, grooved aluminium', plastic_pallet__stainless_steel: 'Plastic pallet, stainless steel',
      steel_crate__plywood: 'Steel crate, plywood', steel_crate__grooved_aluminium: 'Steel crate, grooved aluminium', steel_crate__stainless_steel: 'Steel crate, stainless steel',
      concrete_rough__sawn_wood: 'Rough concrete, wooden battens', concrete_smooth__sawn_wood: 'Smooth concrete, wooden battens', cardboard__cardboard: 'Cardboard, cardboard', cardboard__wood_pallet: 'Cardboard, wooden pallet', big_bag__wood_pallet: 'Big bag, wooden pallet',
      metal_rough__metal_rough: 'Rough metal, rough metal', painted_rough__painted_rough: 'Painted rough metal, the same', painted_smooth__painted_smooth: 'Painted smooth metal, the same', metal_smooth__metal_smooth: 'Smooth metal, smooth metal',
    },
    mats: 'Anti-slip mats', mat: { none: 'None', floor: 'Under the goods', all: 'Between tiers too' }, clean: 'Floor swept; no ice, snow or oil',
    strap: 'Strap: tension STF / capacity LC, daN', straps: ['label not read yet', 'short lever ratchet', '', '', 'long lever ratchet'], ownStrap: 'The label says something else', stf: 'Tension, STF', lc: 'Capacity, LC',
    angle: 'Strap angle', angleMore: 'from the load height', factor: 'Friction μ', factorMore: 'on the floor',
    unread: 'Read STF and LC on the label of the strap. A strap without a readable label does not count.',
    matNote: 'Mats do not help on a dirty floor. Their certificate must state a μ of at least 0.6.',

    more: 'Other choices', reset: 'Remove all choices', rules: 'Rules', rule: { en: 'EN 12195-1:2010', ctu: 'CTU Code', vdi: 'VDI 2700' }, usual: 'by vehicle',
    rail: 'Part of the trip by rail', sea: 'Part of the trip by sea', noSea: 'No', seas: {
      en: { seaA: 'A: Baltic Sea', seaB: 'B: Mediterranean, North Sea', seaC: 'C: Black Sea, open sea' }, ctu: { seaA: 'A: Mediterranean, Black Sea, Baltic', seaB: 'B: North Sea', seaC: 'C: open sea, unrestricted' },
    },
    testLoad: 'Test load P', lowFront: 'Front × P at 80 cm', lowSide: 'Side × P at 80 cm', old: 'Certificate to EN 12642:2006', certificate: 'These values are in the EN 12642 certificate of the body.',
    loops: 'Straps around the front', bar: 'Load bar or net, rear', point: 'Lashing point', filled: { fillFront: 'Void at the front wall filled', fillSide: 'Voids at the sides filled', fillRear: 'Void at the doors filled' }, tooWide: most => `A void wider than ${most} does not count as filled.`,
    points: 'Lashing points', pointKinds: { rings: 'Rings (EN 12640)', frame: 'Perforated side frame' },

    walls: { front: 'Front wall', side: 'Sides', rear: 'Rear' }, why: { weak: 'no strength', gap: gap => `${gap} gap`, narrow: 'little contact', low: 'load too low', part: 'share for 80 cm', brace: daN => `brace ${daN}` },
    gapMore: (gap, fill, slide) => `There is a gap of ${gap} at the front wall, so the wall does not count. ${slide ? `Move the load up to it${fill ? ' or fill the gap with sturdy dunnage' : ''}.` : `${slide === false ? 'Do not slide the load forward: an axle limit would be exceeded.' : 'Check the axle loads before you move the load forward.'} ${fill ? 'Fill the gap with dunnage strong enough to pass the force on to the wall (empty pallets, timber).' : 'Use anti-slip mats or direct lashings.'}`}`,
    narrowMore: 'The load touches less than half of the width of the front wall. The force would act on one spot, so the wall does not count.',
    lowMore: (h, least) => `The load is ${h} high at the front wall. The wall was tested with a load at least ${least} high, so it does not count. If the certificate states a share for 80 cm, enter it under “Other choices”.`,

    places: 'Where the straps go', parts: 'Sections of the load', drawing: n => `Seen from above, ${n} straps. Tap a section to choose it.`, noDrawing: 'The 3D view cannot show this point of the trip; what is left and its straps are in this drawing.',
    section: 'Section', load: 'Load', count: 'Straps', all: 'Total', allRows: n => `All sections (${n})`, enclosed: 'blocked all round',
    reason: { front: 'sliding forward', side: 'sliding sideways', rear: 'sliding backward', tiltFront: 'tilting forward', tiltSide: 'tilting sideways', tiltRear: 'tilting backward', spread: 'spread over the rows', least: 'one strap per 4 t', pair: 'goods standing free', none: 'none needed' },
    positions: 'From the front wall', height: 'Height', profile: cm => `Put edge profiles at least ${cm} long under the straps; they carry the pressure to the rows without a strap.`,
    stops: 'After every stop', stopsMore: 'As goods leave, the load loses its support at the walls. The straps are worked out anew for what is left.', left: 'Load left', noFit: 'not enough',

    around: (n, lc) => `Lay ${n === '1' ? 'one strap' : 'two straps'} around the front of the load and fix the ends on both sides towards the rear; LC at least ${lc}.`, put: daN => `Put a brace, a net or a load bar behind the goods that holds ${daN}.`,
    fill: list => `Fill ${list} so that nothing can move. The dunnage has to be strong enough to pass the force of the goods on to the wall.`, fills: { fillFront: 'the void at the front wall', fillSide: 'the voids at the sides', fillRear: 'the void at the doors' },
    lay: { floor: 'Lay anti-slip mats under the goods.', all: 'Lay anti-slip mats under the goods and between the tiers.' }, before: 'Before leaving', tie: 'When lashing', ties: (full, least) => [
      `Tension every strap to ${full}; on the road it must not fall below ${least === full ? 'that' : least}. Tension them all again after a short drive.`, 'Put edge protectors on sharp edges and edge profiles on cartons; place the ratchets on alternating sides.', 'Hook the straps into lashing points; into the side rail only where its maker allows it.',
    ],
    unknown: 'What the calculation cannot know', unknowns: ['Is the packaging firm, are the goods fixed to their pallets? The calculation takes a pallet as one piece.', 'Is the certificate of the body in the vehicle, are all posts and laths in place?', 'Are straps, lashing points and floor sound?', 'Are the weights right?'],
    note: {
      flat: () => '', crush: () => '', points: () => '', beside: () => '', soft: () => 'If cartons give way under a strap, its tension fades; tension the straps more often on the road.',
      nearTilt: () => 'The goods are close to tilting: they stand at 0.5 g and fall at 0.6 g. A sharp bend leaves no margin.', assumed: v => `No table lists these goods on this floor; μ was taken as ${v}. Get a measured value from the maker of the goods or from a test.`,
      hollow: v => `Voids along the vehicle between the goods add up to ${v}. Fill what exceeds 15 cm, or the goods gather speed and hit each other.`, tension: v => `The chosen tension is above half of the capacity of the strap. ${v} daN were used.`,
    },

    basis: { en: 'Worked out with the equations of EN 12195-1:2010; walls to EN 12642:2016, lashing points to EN 12640:2019.', ctu: 'Worked out with the equations of the CTU Code (IMO/ILO/UNECE). The 2014 edition and the text approved in December 2026 have the same coefficients; numbers of equations and pages are those of the approved text.', vdi: 'Worked out with the formula of VDI 2700 sheet 2 and the accelerations of sheet 16 of 2009. EN 12195-1 does not cover vehicles up to 3.5 t. Sheet 16 was renewed in June 2026; its new figures are not in here yet.' },
    route: legs => `Trip: ${legs}.`, leg: { road: 'road', rail: 'rail', seaA: 'sea area A', seaB: 'sea area B', seaC: 'sea area C' },
    aid: 'This is a calculation aid. It does not replace the judgement of the responsible person who sees the load and the vehicle.',
    reported: 'This calculation is printed in the loading report when “Securing” is ticked there.', full: 'The full calculation',
  },
  de: {
    waiting: 'Plan wird erstellt', nothing: 'Die Gurte werden hier berechnet, sobald die Liste Ware enthält.', unloaded: 'Auf dem Fahrzeug ist keine Ware, es gibt nichts zu sichern.',
    weightless: 'Für die Ware auf dem Fahrzeug fehlt das Gewicht, deshalb lassen sich die Gurte nicht berechnen.', working: 'Wird berechnet', broken: 'Der Rechenkern hat nicht geantwortet. Laden Sie die Seite neu und versuchen Sie es noch einmal.',
    unweighed: names => `Ware ohne Gewicht: ${names}. Es können mehr Gurte nötig sein als angezeigt.`,

    legs: 'Punkt der Tour', start: 'Abfahrt', after: n => `Nach Stopp ${n}`, late: (n, name) => `nach Stopp ${n}${name ? ` (${name})` : ''}`, wrong: 'Gurte reichen nicht:',

    need: n => `${n} ${n === '1' ? 'Gurt' : 'Gurte'} nötig`, needBoth: (n, around) => `${n} ${n === '1' ? 'Gurt' : 'Gurte'} und ${around} um die Stirnseite nötig`, noNeed: 'Keine Gurte nötig', fails: 'Niederzurren reicht nicht',
    how: { road: { front: 'bei einer Vollbremsung', side: 'in der Kurve', rear: 'beim Anfahren' }, rail: 'auf der Schiene', sea: 'bei schwerer See' },
    what: {
      slide: { front: 'Rutschen nach vorn', side: 'Rutschen zur Seite', rear: 'Rutschen nach hinten' }, upper: { front: 'Rutschen der oberen Lagen nach vorn', side: 'Rutschen der oberen Lagen zur Seite', rear: 'Rutschen der oberen Lagen nach hinten' },
      tilt: { front: 'Kippen nach vorn', side: 'Kippen zur Seite', rear: 'Kippen nach hinten' },
    },
    pushes: (what, how, force) => `Maßgebend ist ${what}: ${up(how)} drücken ${force} auf die Ware.`, lifts: (what, how, force) => `Maßgebend ist ${what}: ${up(how)} drücken ${force} auf diese Lagen.`,
    holders: { slide: 'Reibung', tilt: 'Gewicht der Ware', front: 'Stirnwand', side: 'Seitenwand', rear: 'Hecktüren', bar: 'Abstützung hinten', loops: 'Gurt um die Stirnseite', straps: 'Gurte' }, open: { front: 'Stirnwand zählt nicht', side: 'Seitenwand zählt nicht', rear: 'Hecktüren zählen nicht' }, openAbove: 'Diese Lagen lehnen an keiner Wand',
    tilts: {
      front: how => `Maßgebend ist Kippen nach vorn: Die Ware ist hoch für ihre Länge und kann ${how} kippen.`, side: how => `Maßgebend ist Kippen zur Seite: Die Ware ist hoch für ihre Breite und kann ${how} kippen.`,
      rear: how => `Maßgebend ist Kippen nach hinten: Die Ware ist hoch für ihre Länge und kann ${how} kippen.`,
    },
    because: {
      spread: 'Für die Kräfte würden weniger reichen. Aber jede Reihe am Ende braucht einen Gurt, dazwischen jede zweite.', least: 'Reibung und Aufbau halten die Kräfte. Die Ladung liegt nicht an allen vier Seiten an, deshalb braucht es trotzdem einen Gurt je 4 t.',
      pair: 'Für die Kräfte würde einer reichen. Frei stehende Ware braucht aber zwei, damit sie sich nicht dreht.', none: 'Der Aufbau hält die Ladung an allen vier Seiten. Dafür muss sein Zertifikat im Fahrzeug sein und die Ware wie geplant lückenlos an den Wänden stehen.', brace: 'Der Aufbau und die Abstützung hinter der Ware halten die Ladung an allen vier Seiten. Dafür muss das Zertifikat des Aufbaus im Fahrzeug sein, und die Abstützung muss die eingetragene Kraft wirklich halten.', free: 'Die Reibung allein hält diese Ladung.',
    },
    noNeedNow: 'Bei Abfahrt keine Gurte nötig', take: (n, when) => `Mindestens ${n} ${n === '1' ? 'Gurt' : 'Gurte'} mitnehmen, so viele braucht es ${when}.`, failsLater: when => `${up(when)} reicht Niederzurren nicht.`, show: 'Zeigen',
    crush: (n, bear) => `${n} Gurte wären nötig, die Ware trägt aber nur den Druck von ${bear}.`, crushNone: n => `${n} Gurte wären nötig, auf die Ware darf aber nichts drücken.`, crushMore: 'Ware an Wände stellen, palettieren oder ein Fahrzeug mit festerem Aufbau wählen.',
    flat: angle => `Die Gurte stehen in einem Winkel von ${angle} zum Boden, nötig sind mindestens 30°. So niedrige Ware lässt sich nicht niederzurren; Füllmaterial, Ladebalken oder Diagonalzurren verwenden.`,
    short: 'Niederzurren hält diese Ladung auch mit noch so vielen Gurten nicht. Sie muss abgestützt oder direkt gezurrt werden.',
    brace: daN => `Die Ware an den Türen braucht Kanthölzer, ein Netz oder einen Ladebalken, die ${daN} halten.`,
    noPoints: 'So reicht Niederzurren nicht', tooMany: (n, pairs, frame) => `Rechnerisch sind ${n} Gurte nötig; ${frame ? `ein Lochaußenrahmen dieser Länge nimmt aber höchstens ${pairs} je Seite auf (3 je Meter). Stärkere` : `bei einem Fahrzeug dieser Länge kann aber nur mit ${pairs} Paar Zurrpunkten gerechnet werden (EN 12640). Hat Ihres nicht mehr, stärkere`} Ratschen verwenden, die Ware abstützen, Antirutschmatten legen oder direkt zurren.`,
    tooManyBeside: (n, pairs, frame) => `Rechnerisch müssen ${n} Gurte über die Ladung, ${frame ? `der Lochaußenrahmen daneben nimmt aber höchstens ${pairs} je Seite auf (3 je Meter). Stärkere` : `neben ihr liegen aber höchstens ${pairs} Paar Zurrpunkte (ein Gurt läuft höchstens um den halben Punktabstand schräg). Hat das Fahrzeug nicht mehr, stärkere`} Ratschen verwenden, die Ware abstützen, Antirutschmatten legen oder direkt zurren.`,
    overBeside: 'so viele Zurrpunkte liegen aber nicht neben der Ladung',
    counted: (daN, frame) => (frame ? `Mit Lochaußenrahmen gerechnet: höchstens ${daN} je Loch, höchstens 3 Gurte je Meter und Seite. Hat Ihr Auflieger keinen, die Zurrringe wählen.` : 'Mit Zurrringen gerechnet (EN 12640): ein Gurt je Zurrpunkt.'),
    overPoints: (pairs, frame) => (frame ? `auch das sind mehr als die ${pairs} Gurte, die der Lochaußenrahmen aufnimmt` : `auch das sind mehr als die ${pairs} Paar Zurrpunkte`), needsPoints: (pairs, frame) => (frame ? `Prüfen, dass der Lochaußenrahmen Platz für ${pairs} Gurte hat.` : `Prüfen, dass das Fahrzeug mindestens ${pairs} Paar Zurrpunkte hat.`),
    atLeast: n => `Mindestens ${n} ${n === '1' ? 'Gurt' : 'Gurte'} (Gewichte fehlen)`, atLeastBoth: (n, around) => `Mindestens ${n} ${n === '1' ? 'Gurt' : 'Gurte'}, ${around} um die Stirnseite (Gewichte fehlen)`, unsure: 'Gewichte fehlen, das Ergebnis ist vorläufig',
    wall: (daN, body) => `Die Stirnwand ist angesetzt: ${daN} (${body}). Ohne dieses Zertifikat oder Schild am Fahrzeug gilt diese Gurtzahl nicht.`,
    wallPlain: (daN, body) => `Die Stirnwand ist angesetzt: ${daN} (${body}). Ohne dieses Zertifikat oder Schild am Fahrzeug die Wand nicht ansetzen.`,
    wallWithout: n => `Ohne sind ${n} ${n === '1' ? 'Gurt' : 'Gurte'} nötig.`, wallWithoutFails: 'Ohne geht es mit Niederzurren allein nicht.', noWall: 'Kein Zertifikat: Wände nicht ansetzen',
    cross: (kg, daN) => `Anderer Weg für die ${kg}, die allein stehen: vier Diagonalgurte von den Ecken, jeder mit mindestens LC ${daN}, 45° zum Boden und zur Fahrzeuglänge.`,
    crossTwice: (kg, daN) => `Anderer Weg für die ${kg}, die allein stehen: acht Diagonalgurte, zwei je Ecke, jeder mit mindestens LC ${daN}, 45° zum Boden und zur Fahrzeuglänge. Jeder Gurt braucht einen eigenen Ring an der Ladung und einen eigenen Zurrpunkt am Fahrzeug (vier je Seite).`,
    crossNone: (kg, daN, point) => `Auch Diagonalzurren hält die ${kg} nicht: bei vier Gurten trägt jeder ${daN}, bei acht die Hälfte, ein Zurrpunkt dieses Fahrzeugs hält ${point}. Die Ladung gegen die Stirnwand oder einen am Boden befestigten Anschlag stellen, Antirutschmatten darunterlegen oder ein Fahrzeug mit stärkeren Zurrpunkten nehmen.`,

    betterMore: n => `Andere Wege (${n})`, apply: 'So rechnen', instead: (now, then, all) => `${all ? 'für die ganze Tour ' : ''}${then} statt ${now} Gurte`, then: n => `${n} ${n === '1' ? 'Gurt reicht' : 'Gurte reichen'}`, thenNone: 'keine Gurte nötig', helps: (how, then) => `${how}: ${then}`, odd: 'Einige Angaben zur Sicherung aus der Datei sind ungültig und wurden weggelassen.', drop: 'Entfernen',
    measure: {
      sweep: () => 'Boden gefegt, frei von Eis und Schnee', fillFront: () => 'Lücke zur Stirnwand gefüllt', fillRear: () => 'Lücke zu den Türen gefüllt', fillSide: () => 'Lücken an den Seiten gefüllt',
      mats: () => 'Mit Antirutschmatten', matsAll: () => 'Matten auch zwischen den Lagen', loops: v => `Mit ${v === '1' ? 'einem Gurt' : 'zwei Gurten'} um die Stirnseite`, bar: v => `Mit Ladebalken oder Netz für ${v} daN hinter der Ware`,
      ratchet: v => `Mit Gurten, auf denen STF ${v} daN steht`, xl: () => 'Mit einem Aufbau nach EN 12642 XL',
    },
    partly: (then, leg) => `${then} ${leg}. Für den Rest der Tour genügt das nicht.`, leaving: 'bei Abfahrt', together: list => `${list} zusammen:`, means: {
      sweep: () => 'besenreiner Boden', fillFront: () => 'gefüllte Lücke zur Stirnwand', fillRear: () => 'gefüllte Lücke zu den Türen', fillSide: () => 'gefüllte Lücken an den Seiten',
      mats: () => 'Antirutschmatten', matsAll: () => 'Antirutschmatten unter der Ware und zwischen den Lagen', loops: v => `${v === '1' ? 'ein Gurt' : 'zwei Gurte'} um die Stirnseite`, bar: v => `Abstützung oder Netz für ${v} daN hinter der Ware`,
      ratchet: v => `Gurte, auf denen STF ${v} daN steht`, xl: () => 'Aufbau nach EN 12642 XL',
    },

    hand: 'Vorhandene Gurte', handSay: (n, share) => `${n} ${n === '1' ? 'Gurt hält' : 'Gurte halten'} ${share} der nötigen Kraft.`, handAsk: 'Sind es weniger Gurte, die Zahl eintragen; dann steht hier, was sie halten.', handGood: 'Das reicht.', handRule: n => `Für die Kräfte reicht das, die Regeln verlangen aber ${n}.`, handMajor: 'Bei einer Kontrolle gilt das als erheblicher Mangel (2014/47/EU).', handGrave: 'Bei einer Kontrolle gilt das als gefährlicher Mangel (2014/47/EU).',

    options: 'Womit gerechnet wird', body: 'Aufbau', bodies: {
      xl: 'EN 12642 XL', boxL: 'EN 12642 L, Koffer', dropL: 'EN 12642 L, Bordwände', tiltL: 'EN 12642 L, Schiebeplane', tiltL16: 'EN 12642:2016 L, Schiebeplane',
      container: 'ISO-Container', swap: 'EN 283 Wechselbrücke', van: 'Transporter, Trennwand DIN 75410-3', none: 'Kein Zertifikat, ohne Wände', own: 'Eigene Werte',
    }, ofVehicle: 'Werte der Fahrzeugkarte',
    share: { front: 'Stirnwand × P', side: 'Seitenwand × P', rear: 'Hinten × P' }, ownMore: p => `P ist die Prüflast des Zertifikats, jetzt ${p}. Übernehmen Sie die Anteile aus dem Zertifikat: Bei 0,5 hält die Wand die Hälfte von P.`,
    surface: 'Unterseite der Ware und Boden', byKind: floor => `Nach Art der Ware, ${floor}`, floors: { plywood: 'Siebdruckboden', aluminium: 'Riffelboden aus Aluminium', steel: 'Edelstahlboden' }, ownMu: 'Gemessener Wert', mu: 'Reibbeiwert μ',
    pairs: {
      sawn_wood__plywood: 'Holzpalette, Siebdruck', sawn_wood__grooved_aluminium: 'Holzpalette, Riffelaluminium', sawn_wood__shrink_film: 'Holzpalette, Schrumpffolie', sawn_wood__stainless_steel: 'Holzpalette, Edelstahl',
      planed_wood__plywood: 'Hobelholz, Siebdruck', planed_wood__grooved_aluminium: 'Hobelholz, Riffelaluminium', planed_wood__stainless_steel: 'Hobelholz, Edelstahl', pressed_wood__plywood: 'Pressspanpalette, Siebdruck',
      plastic_pallet__plywood: 'Kunststoffpalette, Siebdruck', plastic_pallet__grooved_aluminium: 'Kunststoffpalette, Riffelaluminium', plastic_pallet__stainless_steel: 'Kunststoffpalette, Edelstahl',
      steel_crate__plywood: 'Stahlgestell, Siebdruck', steel_crate__grooved_aluminium: 'Stahlgestell, Riffelaluminium', steel_crate__stainless_steel: 'Stahlgestell, Edelstahl',
      concrete_rough__sawn_wood: 'Rauer Beton, Kantholz', concrete_smooth__sawn_wood: 'Glatter Beton, Kantholz', cardboard__cardboard: 'Karton, Karton', cardboard__wood_pallet: 'Karton, Holzpalette', big_bag__wood_pallet: 'Big Bag, Holzpalette',
      metal_rough__metal_rough: 'Raues Metall, raues Metall', painted_rough__painted_rough: 'Lackiertes raues Metall, ebenso', painted_smooth__painted_smooth: 'Lackiertes glattes Metall, ebenso', metal_smooth__metal_smooth: 'Glattes Metall, glattes Metall',
    },
    mats: 'Antirutschmatten', mat: { none: 'Keine', floor: 'Unter der Ware', all: 'Auch zwischen Lagen' }, clean: 'Boden besenrein; kein Eis, Schnee, Öl',
    strap: 'Gurt: Vorspannkraft STF / Zurrkraft LC, daN', straps: ['Etikett nicht geprüft', 'kurze Ratsche', '', '', 'Langhebelratsche'], ownStrap: 'Auf dem Etikett steht etwas anderes', stf: 'Vorspannkraft STF', lc: 'Zurrkraft LC',
    angle: 'Gurtwinkel', angleMore: 'aus der Ladehöhe', factor: 'Reibbeiwert μ', factorMore: 'auf dem Boden',
    unread: 'Lesen Sie STF und LC auf dem Etikett des Gurts. Ein Gurt ohne lesbares Etikett zählt nicht.',
    matNote: 'Auf schmutzigem Boden helfen Matten nicht. Ihr Zertifikat muss mindestens μ 0,6 nennen.',

    more: 'Weitere Angaben', reset: 'Alle Angaben entfernen', rules: 'Regelwerk', rule: { en: 'EN 12195-1:2010', ctu: 'CTU-Code', vdi: 'VDI 2700' }, usual: 'laut Fahrzeug',
    rail: 'Ein Teil der Strecke auf der Schiene', sea: 'Ein Teil der Strecke auf See', noSea: 'Nein', seas: {
      en: { seaA: 'A: Ostsee', seaB: 'B: Mittelmeer, Nordsee', seaC: 'C: Schwarzes Meer, offene See' }, ctu: { seaA: 'A: Mittelmeer, Schwarzes Meer, Ostsee', seaB: 'B: Nordsee', seaC: 'C: offene See, unbeschränkt' },
    },
    testLoad: 'Prüflast P', lowFront: 'Stirnwand × P, 80 cm', lowSide: 'Seite × P, 80 cm', old: 'Zertifikat nach EN 12642:2006', certificate: 'Diese Werte stehen im EN-12642-Zertifikat des Aufbaus.',
    loops: 'Gurte um die Stirnseite', bar: 'Balken, Netz hinten', point: 'Zurrpunkt', filled: { fillFront: 'Lücke zur Stirnwand gefüllt', fillSide: 'Lücken an den Seiten gefüllt', fillRear: 'Lücke zu den Türen gefüllt' }, tooWide: most => `Eine Lücke von mehr als ${most} gilt nicht als gefüllt.`,
    points: 'Zurrpunkte', pointKinds: { rings: 'Zurrringe (EN 12640)', frame: 'Lochaußenrahmen' },

    walls: { front: 'Stirnwand', side: 'Seiten', rear: 'Hinten' }, why: { weak: 'ohne Festigkeit', gap: gap => `Lücke ${gap}`, narrow: 'kaum Kontakt', low: 'zu niedrig', part: 'Anteil für 80 cm', brace: daN => `Stütze ${daN}` },
    gapMore: (gap, fill, slide) => `Zur Stirnwand bleibt eine Lücke von ${gap}, deshalb zählt sie nicht. ${slide ? `Schieben Sie die Ladung an die Wand${fill ? ' oder füllen Sie die Lücke mit festem Füllmaterial' : ''}.` : `${slide === false ? 'Die Ladung nicht nach vorn schieben: Eine Achslast würde überschritten.' : 'Vor dem Vorschieben der Ladung die Achslasten prüfen.'} ${fill ? 'Die Lücke mit Füllmaterial schließen, das die Kraft an die Wand weitergibt (Leerpaletten, Kanthölzer).' : 'Antirutschmatten oder Direktzurren verwenden.'}`}`,
    narrowMore: 'Die Ladung berührt weniger als die halbe Breite der Stirnwand. Die Kraft würde an einer Stelle wirken, deshalb zählt die Wand nicht.',
    lowMore: (h, least) => `Die Ladung ist an der Stirnwand ${h} hoch. Geprüft ist die Wand mit mindestens ${least} hoher Ladung, deshalb zählt sie nicht. Nennt das Zertifikat einen Anteil für 80 cm, tragen Sie ihn unter „Weitere Angaben“ ein.`,

    places: 'Wo die Gurte sitzen', parts: 'Abschnitte der Ladung', drawing: n => `Von oben gesehen, ${n} Gurte. Zum Auswählen einen Abschnitt antippen.`, noDrawing: 'Die 3D-Ansicht kann diesen Punkt der Tour nicht zeigen; Restladung und Gurte stehen in dieser Zeichnung.',
    section: 'Abschnitt', load: 'Ladung', count: 'Gurte', all: 'Summe', allRows: n => `Alle Abschnitte (${n})`, enclosed: 'ringsum abgestützt',
    reason: { front: 'Rutschen nach vorn', side: 'Rutschen zur Seite', rear: 'Rutschen nach hinten', tiltFront: 'Kippen nach vorn', tiltSide: 'Kippen zur Seite', tiltRear: 'Kippen nach hinten', spread: 'Verteilung auf Reihen', least: 'ein Gurt je 4 t', pair: 'frei stehende Ware', none: 'keine nötig' },
    positions: 'Ab Stirnwand', height: 'Höhe', profile: cm => `Legen Sie mindestens ${cm} lange Kantenprofile unter die Gurte; sie tragen den Druck auch auf die Reihen ohne Gurt.`,
    stops: 'Nach jedem Stopp', stopsMore: 'Mit jeder Entladung verliert die Ladung Halt an den Wänden. Die Gurte wurden für den Rest neu berechnet.', left: 'Restladung', noFit: 'reicht nicht',

    around: (n, lc) => `${n === '1' ? 'Einen Gurt' : 'Zwei Gurte'} um die Stirnseite der Ladung legen und an beiden Seiten nach hinten festzurren; LC mindestens ${lc}.`, put: daN => `Hinter der Ware eine Abstützung, ein Netz oder einen Ladebalken anbringen, der ${daN} hält.`,
    fill: list => `${list} so füllen, dass sich nichts bewegt. Das Füllmaterial muss die Kraft der Ware an die Wand weitergeben können.`, fills: { fillFront: 'die Lücke zur Stirnwand', fillSide: 'die Lücken an den Seiten', fillRear: 'die Lücke zu den Türen' },
    lay: { floor: 'Antirutschmatten unter die Ware legen.', all: 'Antirutschmatten unter die Ware und zwischen die Lagen legen.' }, before: 'Vor der Abfahrt', tie: 'Beim Zurren', ties: (full, least) => [
      `Jeden Gurt auf ${full} spannen; unterwegs darf die Spannung nicht ${least === full ? 'darunter' : `unter ${least}`} fallen. Nach kurzer Fahrt alle nachspannen.`, 'Kantenschützer auf scharfe Kanten legen, Kantenprofile auf Kartons; Ratschen abwechselnd auf beide Seiten setzen.', 'Gurte in Zurrpunkte einhängen; am Außenrahmen nur, wenn der Hersteller es erlaubt.',
    ],
    unknown: 'Was die Rechnung nicht wissen kann', unknowns: ['Ist die Verpackung stabil, ist die Ware mit der Palette verbunden? Eine Palette gilt hier als ein Stück.', 'Liegt das Zertifikat des Aufbaus im Fahrzeug, sind alle Rungen und Latten eingesetzt?', 'Sind Gurte, Zurrpunkte und Boden in Ordnung?', 'Stimmen die Gewichte?'],
    note: {
      flat: () => '', crush: () => '', points: () => '', beside: () => '', soft: () => 'Geben Kartons unter einem Gurt nach, lässt die Spannung nach; unterwegs öfter nachspannen.',
      nearTilt: () => 'Die Ware steht nahe am Kippen: Sie steht bei 0,5 g und kippt bei 0,6 g. In einer scharfen Kurve bleibt keine Reserve.', assumed: v => `Für diese Ware auf diesem Boden gibt es keinen Tabellenwert; gerechnet wurde mit μ ${v}. Lassen Sie sich vom Hersteller einen gemessenen Wert geben.`,
      hollow: v => `Lücken in Längsrichtung zwischen der Ware ergeben zusammen ${v}. Was über 15 cm hinausgeht, füllen, sonst nimmt die Ware Schwung auf.`, tension: v => `Die gewählte Vorspannkraft liegt über der halben Zurrkraft. Gerechnet wurde mit ${v} daN.`,
    },

    basis: { en: 'Gerechnet mit den Gleichungen der EN 12195-1:2010; Wände nach EN 12642:2016, Zurrpunkte nach EN 12640:2019.', ctu: 'Gerechnet mit den Gleichungen des CTU-Codes (IMO/ILO/UNECE). Die Beiwerte sind in der Ausgabe 2014 und im Text vom Dezember 2026 gleich; die Nummern der Gleichungen und Seiten sind die des neuen Textes.', vdi: 'Gerechnet mit der Formel aus VDI 2700 Blatt 2 und den Beschleunigungen aus Blatt 16 von 2009. Fahrzeuge bis 3,5 t liegen außerhalb der EN 12195-1. Blatt 16 wurde im Juni 2026 erneuert, die neuen Werte sind hier noch nicht enthalten.' },
    route: legs => `Strecke: ${legs}.`, leg: { road: 'Straße', rail: 'Schiene', seaA: 'Seegebiet A', seaB: 'Seegebiet B', seaC: 'Seegebiet C' },
    aid: 'Dies ist eine Rechenhilfe. Sie ersetzt nicht das Urteil der verantwortlichen Person, die Ladung und Fahrzeug vor sich hat.',
    reported: 'Diese Rechnung wird in den Ladebericht gedruckt, wenn dort „Ladungssicherung“ angehakt ist.', full: 'Die ganze Rechnung',
  },
})

/** Several things at the start of a sentence. */
export const listed = (all: string[]) => up(new Intl.ListFormat(lang.peek(), { type: 'conjunction' }).format(all))

/** 40 cm, 2,4 m. Nobody measures a void to the millimetre. */
export const long = (mm: number) => (mm < 1000 ? `${num(mm / 10, mm < 100 ? 1 : 0)} cm` : `${num(mm / 1000, 2)} m`)

/** "0,45", or "0,3–0,45" where the values differ. */
export function span(all: number[], digits: number) {
  const a = num(Math.min(...all), digits), b = num(Math.max(...all), digits)
  return a === b ? a : `${a}–${b}`
}

/** Keeps a number on one line with its unit, its straps or its name, 5–12 in one piece, and mı
 *  with the word before it. */
export const tie = (s: string) =>
  s.replace(/(\d) (daN|kN|kg|t|cm|m|g)(?![\p{L}\d])/gu, '$1\u00a0$2').replace(/(μ|STF|LC|EN|DIN|VDI|Blatt|sheet) (?=\d)/g, '$1\u00a0').replace(/(\d) (?=kayış|strap|Gurt)/g, '$1\u00a0').replace(/(\d–)(?=\d)/g, '$1\u2060').replace(/ (?=m[ıiuü][?,])/g, '\u00a0')
