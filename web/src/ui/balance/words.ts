// Words of the panel for weight distribution and axle loads.
import { cm, metres, num } from '../../format'
import { lang, strings } from '../../i18n'
import type { Law } from '../../data/legal'
import type { AxleGroup } from '../../model'
import type { Legal } from '../../state/doc'

/** `tractor` stands for the tractor with everything that rests on it. */
export type Name = AxleGroup | 'payload' | 'tractor' | 'chassis' | 'load'

const LAWS: Record<string, Record<Legal, string>> = {
  tr: { TR: 'Türkiye’nin', EU: 'AB’nin', 'TR+EU': 'Türkiye ve AB' },
  en: { TR: 'Turkish', EU: 'EU', 'TR+EU': 'Turkish and EU' },
  de: { TR: 'türkischen', EU: 'EU-', 'TR+EU': 'türkischen und EU-' },
}

/** A full stop, unless a shortened name ends in three already. */
const end = (s: string) => (s.endsWith('…') ? s : `${s}.`)

export const words = strings({
  tr: {
    waiting: 'Plan hazırlanıyor', nothing: 'Yük listesine kalem ekleyince dingil yükleri burada görünür.', unloaded: 'Araca yüklenen mal yok, bu yüzden dingil yükü hesaplanamıyor.', weightless: 'Araçtaki kalemlerin ağırlığı girilmemiş, bu yüzden dingil yükü hesaplanamıyor.',
    names: { steer: 'Ön dingil', drive: 'Çeker dingil', trailer: 'Dorse dingili', chassis: 'Şasi dingili', kingpin: 'King pin', tractor: 'Çekici toplamı', front: 'Ön dingil', rear: 'Arka dingil', gross: 'Toplam ağırlık', payload: 'Taşıma sınırı', load: 'Bütün yük' } as Record<Name, string>,
    many: { drive: 'Çeker dingiller', trailer: 'Dorse dingilleri', chassis: 'Şasi dingilleri', front: 'Ön dingiller', rear: 'Arka dingiller' } as Partial<Record<Name, string>>,

    legs: 'Yolun neresinde', wrong: 'Uygun değil:', start: 'Çıkışta', after: (n: number) => `${n}. duraktan sonra`,
    startLoad: (kg: string) => `Çıkışta araçta ${kg} yük var.`, legLoad: (n: number, name: string, kg: string) => `${n}. duraktan${name ? ` (${name})` : ''} sonra araçta ${kg} yük kalıyor.`, allShown: 'Görünümde yine bütün yük duruyor.', working: 'Hesaplanıyor', broken: 'Hesap yapılamadı. Sayfayı yenileyip yeniden deneyin.',

    fine: 'Hiçbir dingil sınırı aşmıyor', fineLoad: 'Yük taşıma sınırını aşmıyor', over: (name: string, kg: string) => `${name} sınırın ${kg} üstünde`, overLoad: (kg: string) => `Yük taşıma sınırının ${kg} üstünde`, notLater: (n: number) => `Çıkışta uygun, ${n}. duraktan sonra değil`, overs: (n: number) => `${n} sınıra uyulmuyor`,
    legal: (l: Legal, start: boolean) => `Girdiğiniz ölçülere göre yük ${start ? 'çıkışta ' : ''}${LAWS.tr[l]} ağırlık sınırlarını aşmıyor.`, loaded: (kg: string, most: string) => `Araçta ${kg} yük var, taşıma sınırı ${most}.`, nearest: (name: string, kg: string) => `Sınıra en yakın: ${name}, ${kg} pay var.`, laterFine: 'Her duraktan sonra da öyle.', thin: (name: string, kg: string) => `${name}: sınıra yalnız ${kg} kaldı.`, none: (name: string) => `${name}: tam sınırda, hiç pay yok.`, weigh: 'Bir ağırlık tam tutmazsa sınır aşılır; yüklü aracı kantarda tartın.',
    unsure: 'Ağırlıklar eksik, sonuç kesin değil', bare: 'Aracın boş ağırlığı girilmemiş, dingillerde yalnız yükün payı görünüyor. Gerçek dingil yükleri daha fazladır.', unweighed: (names: string) => `Ağırlığı girilmemiş kalem var: ${end(names)} Araç gerçekte daha ağırdır, dingil yükleri de farklı çıkar. Ağırlığı yük listesine yazın.`,
    light: (name: string) => `${name} az yük taşıyor`, lightMore: (share: string, least: string, kg: string) => `Toplam ağırlıktaki payı ${share}, en az ${least} olmalı. ${kg} eksik.`,
    lightSoft: 'Türkiye’de ceza listesinde ayrı bir satırı yok; şart, araç yapım yönetmeliğinden geliyor.',
    emptyShort: (empty: string, least: string) => `Bu araç boşken de çeker dingil payını sağlamıyor: boşta ${empty}, istenen ${least}. Yük bu payı düşürmedikçe sınır aşılmış sayılmaz.`,
    lightShort: (share: string, empty: string, kg: string) => `Toplam ağırlıktaki payı ${share}. Araç boşken de ${empty}; yük bunu daha aşağı çekmemeli. ${kg} eksik.`,
    steerMore: (share: string, least: string, kg: string, tractor: boolean) => `${tractor ? 'Çekicinin' : 'Aracın'} ağırlığındaki payı ${share}; direksiyonun tutması için en az ${least} olmalı. ${kg} eksik. Bu bir yasa sınırı değil, Lüksemburg’un yük güvenliği rehberinden (2025) alındı.`,
    lifted: (name: string) => `${name} yerden kalkıyor`, liftedMore: 'Hesaba göre üstünde ağırlık kalmıyor. Araç bu yükle yola çıkamaz.', lifts: 'yerden kalkar',
    off: 'Yükün ağırlık merkezi konteynerin ortasından uzak', offMore: (far: string, most: string, front: boolean) => `Ortadan ${far} ${front ? 'önde' : 'arkada'}. CTU Kodu en çok ${most} (boyun %5’i) diyor.`,
    later: (n: number, name: string, what: string) => `${n}. duraktan${name ? ` (${name})` : ''} sonra: ${what}.`, show: 'Göster', and: 've', alsoLater: (list: string, _many: boolean) => `${list} duraktan sonra da uygun değil.`,

    slide: (far: string, back: boolean, rest: boolean) => `${rest ? 'Kalan yükü' : 'Bütün yükü'} ${far} ${back ? 'kapıya' : 'ön duvara'} doğru kaydırmak yeter. ${back ? 'Arkada bunun için yer var; önde açılan boşluğu dolgu ya da bağla kapatın.' : 'Önde bunun için yer var.'}`,
    shift: (far: string, back: boolean) => `Bütün yükü ${far} ${back ? 'kapıya' : 'ön duvara'} doğru kaydırırsanız her duraktan sonra da uygun kalır. ${back ? 'Arkada bunun için yer var; önde açılan boşluğu dolgu ya da bağla kapatın.' : 'Önde bunun için yer var.'}`,
    move: (kg: string, m: string, back: boolean, kg2: string, m2: string) => `${kg} yükü ${m} ${back ? 'kapıya' : 'ön duvara'} doğru alın. Yer yoksa aralarında ${kg} fark olan ağır ve hafif iki yükün yerini değiştirin.${kg2 && ` ${kg2} için ${m2} yeter.`}`,
    one: (what: string, far: string, back: boolean) => `${what} ${far} ${back ? 'kapıya' : 'ön duvara'} doğru alın.`,
    swap: (a: string, b: string) => `İki parçanın yerini değiştirin: ${a} ile ${b}.`,
    piece: (name: string, kg: string, at: string) => `${name ? `${name}, ` : ''}${kg}, ${at ? `ön duvardan ${at}` : 'ön duvarda'}`, moveIt: (piece: string) => `Şu parçayı (${piece})`,
    order: (list: string, from: string) => `Parçaları ön duvardan başlayarak şu sırayla art arda dizin: ${list}. ${from ? `İlki ön duvardan ${from} geride başlasın.` : 'İlki ön duvara dayansın.'}`,
    stuck: (single: boolean, sure: boolean, firm: boolean): string => (single ? 'Bu parçanın bu araçta sınırlara uyacağı bir yer yok. Daha uygun bir araç seçin.' : sure ? (firm ? 'Bu parçalar hangi sırayla dizilirse dizilsin sınır aşılıyor. Yükü bölün ya da başka bir araç seçin.' : 'Bu parçalar hangi sırayla dizilirse dizilsin ağırlık merkezi ortaya yeterince yaklaşmıyor.') : 'Bir parçayı kaydırmak ya da iki parçanın yerini değiştirmek yetmiyor. Yükü baştan dizin ya da başka bir araç seçin.'),
    less: (kg: string, most: string, a: string, b: string) => `Yer değiştirmek yetmez: en az ${kg} yük araçtan inmeli. Bu araç en çok ${most} taşır, o da ağırlık merkezi ön duvardan ${a === b ? `${a} uzaktayken` : `${a} ile ${b} arasındayken`}.`,
    thinLater: (n: number, name: string, what: string, kg: string) => `${n}. duraktan${name ? ` (${name})` : ''} sonra sınıra yalnız ${kg} kalıyor (${what}).`,
    loosen: (far: string, back: boolean, kg: string) => `Bütün yükü ${far} ${back ? 'kapıya' : 'ön duvara'} doğru kaydırırsanız her dingilde en az ${kg} pay kalır.`, apply: 'Planda kaydır',
    rule: 'Planlama dingil sınırlarını gözetmiyor.', ruleOn: 'Gözetsin',

    axles: 'Dingil yükleri', empty: 'boş', load: 'yük', room: (kg: string) => `${kg} pay var`, full: 'tam sınırda', tooMuch: (kg: string) => `${kg} fazla`,
    share: (name: string) => `${name}in payı`, atLeast: (v: string) => `en az ${v}`, missing: (kg: string) => `${kg} eksik`, why: (name: string) => `${name}: sınır nereden geliyor`,
    noAxles: 'Bu araçta dingil hesabı yapılamıyor', noAxlesMore: 'Dingillerin yeri ve boş ağırlıkları araç bilgilerinde yok.', oddAxles: 'Araç bilgilerindeki dingil ölçüleri birbirini tutmuyor, düzeltilmesi gerek.', onlyLoad: 'Yalnız toplam yük ve ağırlık merkezi denetlendi.', openVehicles: 'Araç bilgileri',

    limits: 'Geçerli sınırlar', law: { TR: 'Türkiye', EU: 'AB', 'TR+EU': 'İkisi birden' } as Record<Legal, string>, laws: { TR: 'Türkiye', EU: 'AB' } as Record<Law, string>,
    abroad: 'AB ülkeleri Türk plakalı araca kendi sınırlarını uygulayabilir. Güzergâhtaki ülkeleri ayrıca kontrol edin.',
    own: 'Belgedeki sınır', least: (v: string) => `En küçük sınır geçerlidir: ${v}. Belgedeki sınırı ruhsattan ya da üreticinin verdiği değerden yazın.`, silent: 'Metinde bu durum için sayı yok; araç belgesindeki değer geçer.',
    spacing: 'Dingil arası', assumed: (cm: string) => `Dingil arası girilmediği için ${cm} cm sayıldı; aralıklar eşit değilse en kısasını yazın.`,
    wrongSpacing: (a: string, b: string) => `Dingil arası ${a} cm ile ${b} cm arasında olmalı.`, wrongOwn: (empty: string, most: string) => `Sınır ${empty} (boş ağırlık) ile ${most} arasında olmalı.`,
    eased: 'Çeker dingilde çift lastik ve havalı süspansiyon var (ya da çift lastik var ve hiçbir dingilin sınırı 9,5 tonu geçmiyor)', easedFour: 'İki dingil dümenleniyor; çeker dingilde çift lastik ve havalı süspansiyon var (ya da çift lastik var ve hiçbir dingilin sınırı 9,5 tonu geçmiyor)',
    intermodal: 'Bu sefer AB’nin kombine taşıma tanımına giriyor (örneğin konteyneri limana götüren en çok 150 km’lik yol)',
    texts: { KTY: 'Karayolları Trafik Yönetmeliği m.', AITM: 'Araçların İmal, Tadil ve Montajı Yönetmeliği Ek\u00a0I,\u00a0', EU: '96/53/EC Ek\u00a0I,\u00a0' } as Record<string, string>,
    single: (driven: boolean) => `Tek dingil, ${driven ? 'tahrikli' : 'tahriksiz'}`, group: (n: number, range: string) => `${n === 2 ? 'İki' : 'Üç'} dingilli grup, aralık ${range}`,
    range: { below: (b: string) => `${b} altında`, upTo: (b: string) => `en çok ${b}`, from: (a: string) => `en az ${a}`, between: (a: string, b: string) => `${a} ile ${b} arası` },
    whole: (n: number, t: number) => (t ? `${n} dingilli çekici ve ${t} dingilli dorse` : `${n} dingilli motorlu araç`), box40: '40’ konteyner ile', combined: 'kombine taşımada', perMetre: (m: string) => `4 dingilli araçta ilk ve son dingil arası ${m}, metre başına 5 t`, exception: 'şartlı değer',
    tractorMore: 'Çekici de bir motorlu araçtır: dorseden binen yükle birlikte kendi toplam sınırını aşamaz.',
    leastMore: (all: boolean) => `Çeker dingiller toplam ağırlığın en az %25’ini taşımalı.${all ? ' Gruptaki bütün dingiller çeker sayıldı.' : ''}`,

    curve: 'Yük dağılımı', zone: (kg: string, a: string, b: string, x: string) => `${kg} yükün ağırlık merkezi ön duvardan ${a} ile ${b} arasında olmalı. Şu anda ${x}.`, zoneMost: (kg: string, b: string, x: string) => `${kg} yükün ağırlık merkezi ön duvardan en çok ${b} uzakta olmalı. Şu anda ${x}.`, zoneLeast: (kg: string, a: string, x: string) => `${kg} yükün ağırlık merkezi ön duvardan en az ${a} uzakta olmalı. Şu anda ${x}.`, zoneAny: (kg: string, x: string) => `${kg} yük için ağırlık merkezinin yeri serbest. Şu anda ön duvardan ${x}.`, zoneAt: (kg: string, a: string, x: string) => `${kg} yükün ağırlık merkezi ön duvardan tam ${a} uzakta olmalı. Şu anda ${x}.`, zoneNone: (kg: string) => `Bu araç ${kg} yükü hiçbir dizilişle taşıyamaz.`,
    axisX: 'Ağırlık merkezinin ön duvardan uzaklığı, m', axisY: 'Yük, t', doors: 'kapı', reading: (x: string, t: string, name: string) => `${x}: en çok ${t}. Belirleyen: ${name}.`, chart: 'Yük dağılımı eğrisi. Ok tuşlarıyla okuyun.', tractor: 'Çekici', middle: 'orta ±%5',

    centre: 'Ağırlık merkezi', left: 'Sol', right: 'Sağ', aside: (cm: string, left: boolean) => `Ortadan ${cm} cm ${left ? 'solda' : 'sağda'}`, centred: 'Tam ortada', suggest: (cm: string) => `önerimiz en çok ${cm} cm.`, asideMore: 'Sol ve sağ, sürücünün baktığı yöne göredir. Paylar, ağırlık merkezinin iki yan duvara uzaklığından hesaplanır.', lopsided: (left: boolean, far: string) => `Ağırlık ${left ? 'solda' : 'sağda'} toplanmış, merkezi ortadan ${far} uzakta. Ağır parçaları ${left ? 'sağa' : 'sola'} alın.`, topHeavy: (m: string, half: string) => `Yükün ağırlık merkezi yüksek: tabandan ${m}. CTU Kodu yarı yüksekliğin (${half}) altında olmasını istiyor. Ağır kalemleri alta alın.`,
    fromWall: 'Ön duvardan', fromFloor: 'Tabandan', fromMiddle: 'Boyuna ortadan', half: (m: string) => `yarı yükseklik ${m}`, most: (far: string) => `CTU Kodu: en çok ${far} (boyun %5’i)`, ahead: 'önde', behind: 'arkada', length: (m: string) => `iç boy ${m}`,

    note: 'Bu bir hesap yardımıdır. Girdiğiniz ölçü ve ağırlıklara dayanır; kantarın ve sorumlu kişinin kararının yerini tutmaz.', asOf: (date: string) => `Sınırlar ${date} tarihinde yürürlükte olan metinlerden alındı.`,
    mark: 'Ağırlık merkezi',
  },
  en: {
    waiting: 'Preparing the plan', nothing: 'Axle loads appear here as soon as the list has goods.', unloaded: 'No goods are on the vehicle, so there are no axle loads to work out.', weightless: 'The goods on the vehicle have no weight entered, so axle loads cannot be worked out.',
    names: { steer: 'Front axle', drive: 'Drive axle', trailer: 'Trailer axle', chassis: 'Chassis axle', kingpin: 'Kingpin', tractor: 'Tractor in all', front: 'Front axle', rear: 'Rear axle', gross: 'Gross weight', payload: 'Payload limit', load: 'Whole load' },
    many: { drive: 'Drive axles', trailer: 'Trailer axles', chassis: 'Chassis axles', front: 'Front axles', rear: 'Rear axles' },

    legs: 'Point of the trip', wrong: 'Not within the limits:', start: 'Leaving', after: n => `After stop ${n}`,
    startLoad: kg => `The vehicle leaves with ${kg} of goods.`, legLoad: (n, name, kg) => `After stop ${n}${name ? ` (${name})` : ''} ${kg} of goods are left.`, allShown: 'The picture still shows the whole load.', working: 'Working it out', broken: 'The engine did not answer. Reload the page and try again.',

    fine: 'No axle is over its limit', fineLoad: 'The load is within the payload limit', over: (name, kg) => `${name} ${kg} over the limit`, overLoad: kg => `Load ${kg} over the payload limit`, notLater: n => `Fine when leaving, not after stop ${n}`, overs: n => `${n} limits not met`,
    legal: (l, start) => `With the measurements you entered the load stays within the ${LAWS.en[l]} weight limits${start ? ' when leaving' : ''}.`, loaded: (kg, most) => `${kg} of goods on board, the payload limit is ${most}.`, nearest: (name, kg) => `Closest to its limit: ${name}, ${kg} left.`, laterFine: 'The same holds after every stop.', thin: (name, kg) => `${name}: only ${kg} left.`, none: name => `${name}: exactly at the limit.`, weigh: 'If a weight is slightly off, the limit is exceeded; weigh the loaded vehicle.',
    unsure: 'Weights are missing, so this is not final', bare: 'The empty weight of the vehicle is missing, so the axles show only their share of the load. The real axle loads are higher.', unweighed: names => `Goods without a weight: ${end(names)} The vehicle is heavier than shown, and the axle loads differ. Enter the weight in the list of goods.`,
    light: name => `Too little weight on the ${low(name)}`, lightMore: (share, least, kg) => `The share of the gross weight is ${share}, at least ${least} is needed. ${kg} missing.`,
    lightSoft: 'The Turkish list of fines has no line of its own for this; the rule comes from the regulation on how vehicles are built.',
    emptyShort: (empty, least) => `The empty vehicle already misses the share asked of the driven axles: ${empty} empty, ${least} asked. The limit counts as broken only when the load takes the share lower.`,
    lightShort: (share, empty, kg) => `The share of the gross weight is ${share}. The empty vehicle has ${empty}; the load must not take it lower. ${kg} missing.`,
    steerMore: (share, least, kg, tractor) => `The share of the ${tractor ? 'tractor' : 'truck'}’s weight is ${share}; to steer safely it should be at least ${least}. ${kg} missing. This is not a legal limit, it comes from Luxembourg’s guide to load securing (2025).`,
    lifted: name => `No weight left on the ${low(name)}`, liftedMore: 'By this calculation the wheels leave the road. The vehicle must not drive like this.', lifts: 'no weight left',
    off: 'The centre of gravity is far from the middle of the container', offMore: (far, most, front) => `It lies ${far} ${front ? 'ahead of' : 'behind'} the middle. The CTU Code allows ${most} (5% of the length).`,
    later: (n, name, what) => `After stop ${n}${name ? ` (${name})` : ''}: ${what}.`, show: 'Show', and: 'and', alsoLater: (list, many) => `Not within the limits after ${many ? 'stops' : 'stop'} ${list} either.`,

    slide: (far, back, rest) => `It is enough to slide the ${rest ? 'remaining' : 'whole'} load ${far} towards the ${back ? 'doors' : 'front wall'}. There is room for that${back ? '; fill or lash the gap this leaves at the front' : ''}.`,
    shift: (far, back) => `Slide the whole load ${far} towards the ${back ? 'doors' : 'front wall'} and it stays within the limits after every stop, too. There is room for that${back ? '; fill or lash the gap this leaves at the front' : ''}.`,
    move: (kg, m, back, kg2, m2) => `Move ${kg} of goods ${m} towards the ${back ? 'doors' : 'front wall'}. If there is no room, swap heavy goods for light ones that differ by ${kg}.${kg2 && ` For ${kg2}, ${m2} is enough.`}`,
    one: (what, far, back) => `${what} ${far} towards the ${back ? 'doors' : 'front wall'}.`,
    swap: (a, b) => `Let two pieces change places: ${a} and ${b}.`,
    piece: (name, kg, at) => `${name ? `${name}, ` : ''}${kg}, ${at ? `${at} from the front wall` : 'at the front wall'}`, moveIt: piece => `Move this piece (${piece})`,
    order: (list, from) => `Set the pieces one behind the other in this order, starting at the front wall: ${list}. ${from ? `The first one begins ${from} behind the wall.` : 'The first one stands against the wall.'}`,
    stuck: (single, sure, firm) => (single ? 'There is no place in this vehicle where this piece keeps to the limits. Choose a vehicle that suits it.' : sure ? (firm ? 'In whatever order these pieces stand, a limit is exceeded. Split the load or take another vehicle.' : 'In whatever order these pieces stand, the centre of gravity stays too far from the middle.') : 'Neither sliding one piece nor swapping two is enough. Arrange the load anew or take another vehicle.'),
    less: (kg, most, a, b) => `Moving goods is not enough: at least ${kg} has to come off. This vehicle carries ${most} at most, with the centre of gravity ${a === b ? a : `between ${a} and ${b}`} from the front wall.`,
    thinLater: (n, name, what, kg) => `After stop ${n}${name ? ` (${name})` : ''} only ${kg} is left (${what}).`,
    loosen: (far, back, kg) => `Slide the whole load ${far} towards the ${back ? 'doors' : 'front wall'} and at least ${kg} is left on every axle.`, apply: 'Slide it in the plan',
    rule: 'Planning does not keep to the axle limits.', ruleOn: 'Keep to them',

    axles: 'Axle loads', empty: 'empty', load: 'goods', room: kg => `${kg} left`, full: 'at the limit', tooMuch: kg => `${kg} too much`,
    share: name => `Share on ${low(name)}`, atLeast: v => `at least ${v}`, missing: kg => `${kg} missing`, why: name => `${name}: where the limit comes from`,
    noAxles: 'No axle calculation for this vehicle', noAxlesMore: 'The vehicle details do not say where the axles are and what they weigh empty.', oddAxles: 'The axle measurements in the vehicle details contradict each other and have to be corrected.', onlyLoad: 'Only total load and centre of gravity were checked.', openVehicles: 'Vehicle details',

    limits: 'Limits that apply', law: { TR: 'Türkiye', EU: 'EU', 'TR+EU': 'Both' }, laws: { TR: 'Türkiye', EU: 'EU' },
    abroad: 'EU countries may apply limits of their own to vehicles registered in Türkiye. Check the countries on the route separately.',
    own: 'Limit in papers', least: v => `The smallest limit applies: ${v}. Take the limit in the papers from the registration or the manufacturer.`, silent: 'The text has no number for this case; the vehicle papers decide.',
    spacing: 'Axle spacing', assumed: cm => `No axle spacing entered, ${cm} cm assumed; if the distances differ, enter the shortest.`,
    wrongSpacing: (a, b) => `The axle spacing must be between ${a} cm and ${b} cm.`, wrongOwn: (empty, most) => `The limit must be between ${empty} (empty weight) and ${most}.`,
    eased: 'The driven axle has twin tyres and air suspension (or twin tyres, and no axle may carry more than 9.5 t)', easedFour: 'Two axles steer, and the driven axle has twin tyres and air suspension (or twin tyres, and no axle may carry more than 9.5 t)',
    intermodal: 'This trip is an intermodal transport operation as the EU defines it (for example at most 150 km by road to a port)',
    texts: { KTY: 'Turkish Road Traffic Regulation, art.\u00a0', AITM: 'Turkish vehicle construction regulation, annex\u00a0I,\u00a0', EU: 'Directive 96/53/EC, annex\u00a0I,\u00a0' },
    single: driven => `Single axle, ${driven ? 'driven' : 'not driven'}`, group: (n, range) => `Group of ${n === 2 ? 'two' : 'three'} axles, spacing ${range}`,
    range: { below: b => `below ${b}`, upTo: b => `up to ${b}`, from: a => `${a} or more`, between: (a, b) => `${a} to ${b}` },
    whole: (n, t) => (t ? `Tractor with ${n} axles, trailer with ${t}` : `Motor vehicle with ${n} axles`), box40: 'with a 40’ container', combined: 'in intermodal transport', perMetre: m => `Four axles, ${m} from first to last, 5 t per metre`, exception: 'conditional value',
    tractorMore: 'The tractor is a motor vehicle too: with what rests on it from the trailer it must stay below its own total limit.',
    leastMore: all => `The driven axles must carry at least 25% of the gross weight.${all ? ' All axles of the group are taken as driven.' : ''}`,

    curve: 'Load distribution', zone: (kg, a, b, x) => `For ${kg} the centre of gravity must lie between ${a} and ${b} from the front wall. It is at ${x}.`, zoneMost: (kg, b, x) => `For ${kg} the centre of gravity must lie no more than ${b} from the front wall. It is at ${x}.`, zoneLeast: (kg, a, x) => `For ${kg} the centre of gravity must lie at least ${a} from the front wall. It is at ${x}.`, zoneAny: (kg, x) => `For ${kg} the centre of gravity may lie anywhere. It is ${x} from the front wall.`, zoneAt: (kg, a, x) => `For ${kg} the centre of gravity must lie right at ${a} from the front wall. It is at ${x}.`, zoneNone: kg => `This vehicle cannot carry ${kg} in any arrangement.`,
    axisX: 'Centre of gravity from the front wall, m', axisY: 'Load, t', doors: 'doors', reading: (x, t, name) => `${x}: ${t} at most. Set by: ${name}.`, chart: 'Load distribution curve. Read it with the arrow keys.', tractor: 'Tractor', middle: 'middle ±5%',

    centre: 'Centre of gravity', left: 'Left', right: 'Right', aside: (cm, left) => `${cm} cm ${left ? 'left' : 'right'} of the middle`, centred: 'In the middle', suggest: cm => `we suggest ${cm} cm at most.`, asideMore: 'Left and right as seen by the driver. The shares follow from the distance of the centre of gravity to the two side walls.', lopsided: (left, far) => `The weight sits on the ${left ? 'left' : 'right'}, its centre is ${far} off the middle. Move heavy goods to the ${left ? 'right' : 'left'}.`, topHeavy: (m, half) => `The centre of gravity is high: ${m} above the floor. The CTU Code asks for less than half the height (${half}). Put heavy goods at the bottom.`,
    fromWall: 'From front wall', fromFloor: 'Above floor', fromMiddle: 'From mid-length', half: m => `half the height ${m}`, most: far => `CTU Code: at most ${far} (5% of the length)`, ahead: 'ahead', behind: 'behind', length: m => `inside length ${m}`,

    note: 'This is a calculation aid. It rests on the measurements and weights you entered and does not replace the weighbridge or the judgement of the person responsible.', asOf: date => `Limits as in force on ${date}.`,
    mark: 'Centre of gravity',
  },
  de: {
    waiting: 'Plan wird erstellt', nothing: 'Die Achslasten erscheinen hier, sobald die Liste Ware enthält.', unloaded: 'Auf dem Fahrzeug steht keine Ware, deshalb gibt es keine Achslasten zu berechnen.', weightless: 'Für die Ware auf dem Fahrzeug ist kein Gewicht eingetragen, deshalb lassen sich keine Achslasten berechnen.',
    names: { steer: 'Vorderachse', drive: 'Antriebsachse', trailer: 'Aufliegerachse', chassis: 'Chassis-Achse', kingpin: 'Sattellast', tractor: 'Zugmaschine gesamt', front: 'Vorderachse', rear: 'Hinterachse', gross: 'Gesamtgewicht', payload: 'Nutzlastgrenze', load: 'Gesamte Ladung' },
    many: { drive: 'Antriebsachsen', trailer: 'Aufliegerachsen', chassis: 'Chassis-Achsen', front: 'Vorderachsen', rear: 'Hinterachsen' },

    legs: 'Abschnitt der Fahrt', wrong: 'Nicht in Ordnung:', start: 'Abfahrt', after: n => `Nach Stopp ${n}`,
    startLoad: kg => `Bei der Abfahrt sind ${kg} geladen.`, legLoad: (n, name, kg) => `Nach Stopp ${n}${name ? ` (${name})` : ''} bleiben ${kg} auf dem Fahrzeug.`, allShown: 'Das Bild zeigt weiterhin die ganze Ladung.', working: 'Wird berechnet', broken: 'Der Rechenkern antwortet nicht. Bitte die Seite neu laden und erneut versuchen.',

    fine: 'Keine Achse über der Grenze', fineLoad: 'Ladung innerhalb der Nutzlastgrenze', over: (name, kg) => `${name} ${kg} über der Grenze`, overLoad: kg => `Ladung ${kg} über der Nutzlastgrenze`, notLater: n => `Bei der Abfahrt in Ordnung, nach Stopp ${n} nicht mehr`, overs: n => `${n} Grenzen nicht eingehalten`,
    legal: (l, start) => `Nach Ihren Angaben hält die Ladung ${start ? 'bei der Abfahrt ' : ''}die ${LAWS.de[l]}${l === 'TR' ? ' ' : ''}Gewichtsgrenzen ein.`, loaded: (kg, most) => `Geladen sind ${kg}, die Nutzlastgrenze liegt bei ${most}.`, nearest: (name, kg) => `Am nächsten an der Grenze: ${name}, noch ${kg} frei.`, laterFine: 'Das gilt auch nach jedem Stopp.', thin: (name, kg) => `${name}: nur noch ${kg} frei.`, none: name => `${name}: genau an der Grenze.`, weigh: 'Weicht ein Gewicht etwas ab, ist die Grenze überschritten; das beladene Fahrzeug wiegen.',
    unsure: 'Gewichte fehlen, das Ergebnis ist vorläufig', bare: 'Das Leergewicht des Fahrzeugs fehlt, die Achsen zeigen nur ihren Anteil an der Ladung. Die wirklichen Achslasten sind höher.', unweighed: names => `Ware ohne Gewicht: ${end(names)} Das Fahrzeug ist schwerer als angezeigt, auch die Achslasten sind andere. Bitte das Gewicht in der Ladeliste eintragen.`,
    light: name => `${name} zu wenig belastet`, lightMore: (share, least, kg) => `Der Anteil am Gesamtgewicht beträgt ${share}, nötig sind mindestens ${least}. Es fehlen ${kg}.`,
    lightSoft: 'Der türkische Bußgeldkatalog nennt das nicht eigens; die Vorgabe stammt aus der Fahrzeugbauverordnung.',
    emptyShort: (empty, least) => `Schon das leere Fahrzeug erreicht den verlangten Anteil der Antriebsachsen nicht: leer ${empty}, verlangt ${least}. Die Grenze gilt erst als verletzt, wenn die Ladung den Anteil weiter senkt.`,
    lightShort: (share, empty, kg) => `Der Anteil am Gesamtgewicht beträgt ${share}. Leer sind es ${empty}; die Ladung darf ihn nicht weiter senken. Es fehlen ${kg}.`,
    steerMore: (share, least, kg, tractor) => `Der Anteil am Gewicht ${tractor ? 'der Zugmaschine' : 'des Fahrzeugs'} beträgt ${share}; zum sicheren Lenken sollten es mindestens ${least} sein. Es fehlen ${kg}. Das ist keine gesetzliche Grenze, der Wert stammt aus Luxemburgs Leitfaden zur Ladungssicherung (2025).`,
    lifted: name => `${name} ohne Last`, liftedMore: 'Rechnerisch heben die Räder ab. So darf das Fahrzeug nicht fahren.', lifts: 'ohne Last',
    off: 'Schwerpunkt weit von der Containermitte', offMore: (far, most, front) => `Er liegt ${far} ${front ? 'vor' : 'hinter'} der Mitte. Der CTU-Code erlaubt ${most} (5 % der Länge).`,
    later: (n, name, what) => `Nach Stopp ${n}${name ? ` (${name})` : ''}: ${what}.`, show: 'Zeigen', and: 'und', alsoLater: list => `Auch nach Stopp ${list} nicht in Ordnung.`,

    slide: (far, back, rest) => `Es genügt, die ${rest ? 'restliche' : 'ganze'} Ladung ${far} in Richtung ${back ? 'Tür' : 'Stirnwand'} zu schieben. Platz dafür ist da${back ? '; die Lücke vorn füllen oder verzurren' : ''}.`,
    shift: (far, back) => `Die ganze Ladung ${far} in Richtung ${back ? 'Tür' : 'Stirnwand'} schieben, dann passt sie auch nach jedem Stopp. Platz dafür ist da${back ? '; die Lücke vorn füllen oder verzurren' : ''}.`,
    move: (kg, m, back, kg2, m2) => `${kg} Ware ${m} in Richtung ${back ? 'Tür' : 'Stirnwand'} umladen. Ist dort kein Platz, schwere gegen leichte Ware tauschen, die sich um ${kg} unterscheidet.${kg2 && ` Bei ${kg2} genügen ${m2}.`}`,
    one: (what, far, back) => `${what} um ${far} in Richtung ${back ? 'Tür' : 'Stirnwand'} versetzen.`,
    swap: (a, b) => `Zwei Stücke tauschen die Plätze: ${a} und ${b}.`,
    piece: (name, kg, at) => `${name ? `${name}, ` : ''}${kg}, ${at ? `${at} ab Stirnwand` : 'an der Stirnwand'}`, moveIt: piece => `Dieses Stück (${piece})`,
    order: (list, from) => `Die Stücke in dieser Reihenfolge hintereinander stellen, beginnend an der Stirnwand: ${list}. ${from ? `Das erste beginnt ${from} hinter der Wand.` : 'Das erste steht an der Wand.'}`,
    stuck: (single, sure, firm) => (single ? 'In diesem Fahrzeug gibt es keinen Platz, an dem dieses Stück die Grenzen einhält. Ein passendes Fahrzeug wählen.' : sure ? (firm ? 'In welcher Reihenfolge diese Stücke auch stehen, eine Grenze wird überschritten. Die Ladung teilen oder ein anderes Fahrzeug nehmen.' : 'In welcher Reihenfolge diese Stücke auch stehen, der Schwerpunkt bleibt zu weit von der Mitte.') : 'Ein Stück verschieben oder zwei tauschen genügt nicht. Die Ladung neu ordnen oder ein anderes Fahrzeug nehmen.'),
    less: (kg, most, a, b) => `Umladen reicht nicht: Mindestens ${kg} müssen herunter. Dieses Fahrzeug trägt höchstens ${most}, wenn der Schwerpunkt ${a === b ? a : `zwischen ${a} und ${b}`} hinter der Stirnwand liegt.`,
    thinLater: (n, name, what, kg) => `Nach Stopp ${n}${name ? ` (${name})` : ''} sind nur noch ${kg} frei (${what}).`,
    loosen: (far, back, kg) => `Die ganze Ladung ${far} in Richtung ${back ? 'Tür' : 'Stirnwand'} schieben, dann bleiben an jeder Achse mindestens ${kg} frei.`, apply: 'Im Plan verschieben',
    rule: 'Die Planung beachtet die Achslastgrenzen nicht.', ruleOn: 'Beachten',

    axles: 'Achslasten', empty: 'leer', load: 'Ladung', room: kg => `noch ${kg} frei`, full: 'genau an der Grenze', tooMuch: kg => `${kg} zu viel`,
    share: name => `Lastanteil: ${name}`, atLeast: v => `mindestens ${v}`, missing: kg => `${kg} fehlen`, why: name => `${name}: Herkunft der Grenze`,
    noAxles: 'Keine Achslastberechnung für dieses Fahrzeug', noAxlesMore: 'In den Fahrzeugdaten fehlen Lage und Leergewicht der Achsen.', oddAxles: 'Die Achsmaße in den Fahrzeugdaten widersprechen sich und müssen berichtigt werden.', onlyLoad: 'Geprüft wurden nur Gesamtladung und Schwerpunkt.', openVehicles: 'Fahrzeugdaten',

    limits: 'Geltende Grenzen', law: { TR: 'Türkei', EU: 'EU', 'TR+EU': 'Beide' }, laws: { TR: 'Türkei', EU: 'EU' },
    abroad: 'EU-Länder können für in der Türkei zugelassene Fahrzeuge eigene Grenzen anwenden. Bitte die Länder auf der Strecke gesondert prüfen.',
    own: 'Laut Papieren', least: v => `Die kleinste Grenze gilt: ${v}. Den Wert laut Papieren aus der Zulassung oder vom Hersteller übernehmen.`, silent: 'Der Text nennt für diesen Fall keine Zahl; es gelten die Fahrzeugpapiere.',
    spacing: 'Achsabstand', assumed: cm => `Kein Achsabstand eingetragen, ${cm} cm angenommen; bei ungleichen Abständen zählt der kleinste.`,
    wrongSpacing: (a, b) => `Der Achsabstand muss zwischen ${a} cm und ${b} cm liegen.`, wrongOwn: (empty, most) => `Die Grenze muss zwischen ${empty} (Leergewicht) und ${most} liegen.`,
    eased: 'Die Antriebsachse hat Zwillingsreifen und Luftfederung (oder Zwillingsreifen, und keine Achse darf über 9,5 t tragen)', easedFour: 'Zwei Achsen lenken, und die Antriebsachse hat Zwillingsreifen und Luftfederung (oder Zwillingsreifen, und keine Achse darf über 9,5 t tragen)',
    intermodal: 'Die Fahrt ist intermodaler Verkehr im Sinne der EU (zum Beispiel höchstens 150 km Straße bis zum Hafen)',
    texts: { KTY: 'Türkische Straßenverkehrsordnung, Art.\u00a0', AITM: 'Türkische Fahrzeugbauverordnung, Anhang\u00a0I,\u00a0', EU: 'Richtlinie 96/53/EG, Anhang\u00a0I,\u00a0' },
    single: driven => `Einzelachse, ${driven ? 'angetrieben' : 'nicht angetrieben'}`, group: (n, range) => `Gruppe aus ${n === 2 ? 'zwei' : 'drei'} Achsen, Abstand ${range}`,
    range: { below: b => `unter ${b}`, upTo: b => `bis ${b}`, from: a => `ab ${a}`, between: (a, b) => `${a} bis ${b}` },
    whole: (n, t) => (t ? `Zugmaschine mit ${n}, Auflieger mit ${t} Achsen` : `Kraftfahrzeug mit ${n} Achsen`), box40: 'mit 40’-Container', combined: 'im intermodalen Verkehr', perMetre: m => `Vier Achsen, ${m} von der ersten zur letzten, 5 t je Meter`, exception: 'bedingter Wert',
    tractorMore: 'Auch die Zugmaschine ist ein Kraftfahrzeug: Mit der Last vom Auflieger darf sie ihr eigenes Gesamtgewicht nicht überschreiten.',
    leastMore: all => `Die Antriebsachsen müssen mindestens 25 % des Gesamtgewichts tragen.${all ? ' Alle Achsen der Gruppe gelten als angetrieben.' : ''}`,

    curve: 'Lastverteilung', zone: (kg, a, b, x) => `Bei ${kg} muss der Schwerpunkt zwischen ${a} und ${b} hinter der Stirnwand liegen. Zurzeit ${x}.`, zoneMost: (kg, b, x) => `Bei ${kg} darf der Schwerpunkt höchstens ${b} hinter der Stirnwand liegen. Zurzeit ${x}.`, zoneLeast: (kg, a, x) => `Bei ${kg} muss der Schwerpunkt mindestens ${a} hinter der Stirnwand liegen. Zurzeit ${x}.`, zoneAny: (kg, x) => `Bei ${kg} darf der Schwerpunkt überall liegen. Zurzeit ${x} hinter der Stirnwand.`, zoneAt: (kg, a, x) => `Bei ${kg} muss der Schwerpunkt genau ${a} hinter der Stirnwand liegen. Zurzeit ${x}.`, zoneNone: kg => `Dieses Fahrzeug kann ${kg} in keiner Anordnung tragen.`,
    axisX: 'Schwerpunkt ab Stirnwand, m', axisY: 'Ladung, t', doors: 'Tür', reading: (x, t, name) => `${x}: höchstens ${t}. Maßgeblich: ${name}.`, chart: 'Lastverteilungskurve. Mit den Pfeiltasten ablesen.', tractor: 'Zugmaschine', middle: 'Mitte ±5 %',

    centre: 'Schwerpunkt', left: 'Links', right: 'Rechts', aside: (cm, left) => `${cm} cm ${left ? 'links' : 'rechts'} der Mitte`, centred: 'Genau in der Mitte', suggest: cm => `unsere Empfehlung: höchstens ${cm} cm.`, asideMore: 'Links und rechts aus Sicht des Fahrers. Die Anteile ergeben sich aus dem Abstand des Schwerpunkts zu den beiden Seitenwänden.', lopsided: (left, far) => `Das Gewicht liegt ${left ? 'links' : 'rechts'}, der Schwerpunkt ${far} neben der Mitte. Schwere Ware nach ${left ? 'rechts' : 'links'} nehmen.`, topHeavy: (m, half) => `Der Schwerpunkt liegt hoch: ${m} über dem Boden. Der CTU-Code verlangt weniger als die halbe Höhe (${half}). Schwere Ware nach unten nehmen.`,
    fromWall: 'Ab Stirnwand', fromFloor: 'Über Boden', fromMiddle: 'Längs zur Mitte', half: m => `halbe Höhe ${m}`, most: far => `CTU-Code: höchstens ${far} (5 % der Länge)`, ahead: 'davor', behind: 'dahinter', length: m => `Innenlänge ${m}`,

    note: 'Dies ist eine Rechenhilfe. Sie beruht auf Ihren Maßen und Gewichten und ersetzt weder die Waage noch das Urteil der verantwortlichen Person.', asOf: date => `Grenzen nach dem Stand vom ${date}.`,
    mark: 'Schwerpunkt',
  },
})

/** A name in the middle of a sentence. German nouns keep their capital. */
export function low(name: string) {
  return lang.value === 'de' ? name : name.charAt(0).toLocaleLowerCase(lang.value) + name.slice(1)
}

/** A distance in the unit that reads best. */
export const far = (mm: number) => (mm < 995 ? `${num(mm / 10)} cm` : metres(mm))
/** How far to move goods. Where every millimetre counts none is rounded away. */
export const way = (mm: number) => (mm % 10 ? `${cm(mm)} cm` : far(mm))

/** Numbers of stops in a sentence: "1., 2. ve 5." in Turkish, "3–7 and 9" in English. */
export function listed(nos: number[]) {
  const dot = lang.value === 'tr' ? '.' : '', runs: [number, number][] = []
  for (const n of nos) {
    const last = runs[runs.length - 1]
    if (last && n === last[1] + 1) last[1] = n
    else runs.push([n, n])
  }
  const all = runs.flatMap(([a, b]) => (b - a > 1 ? [`${num(a)}${dot}–${num(b)}${dot}`] : a < b ? [num(a) + dot, num(b) + dot] : [num(a) + dot]))
  const end = all.pop() ?? ''
  return all.length ? `${all.join(', ')} ${words().and} ${end}` : end
}

/** Keeps a number and its unit on one line. */
export const tie = (s: string) => s.replace(/(\d) (?=(kg|t|m|cm|%)(?!\p{L}))/gu, '$1\u00a0')

/** Name of an axle group, in the plural where it has several axles. */
export function called(by: Name, axles = 1, container = false) {
  const w = words(), name = by === 'trailer' && container ? 'chassis' : by
  return (axles > 1 && w.many[name]) || w.names[name]
}
