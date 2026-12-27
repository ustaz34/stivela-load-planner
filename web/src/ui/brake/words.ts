// Words of the braking test, for its panel and for the opening page of the site.
import { num } from '../../format'
import { lang, strings } from '../../i18n'
import type { Lashed, Means, Remedy } from '../../physics/lashed'

/** For a name at the start of a sentence. */
export const up = (s: string) => s.charAt(0).toLocaleUpperCase(lang.value) + s.slice(1)

export const words = strings({
  tr: {
    intro: 'Test, planı sert bir fren, viraj ya da kalkışla sarsar ve bağlanmamış yükün nereye gideceğini gösterir. Bu bir canlandırmadır: koliler ezilmez, kayışlar kopmaz; bağlamanın yetip yetmediğine Bağlama sekmesindeki hesap karar verir.',
    nothing: 'Yük listesine kalem ekleyince test burada başlatılır.', waiting: 'Plan hazırlanıyor',
    move: 'Hareket', moves: { brake: 'Tam fren', left: 'Sol viraj', right: 'Sağ viraj', start: 'Kalkış' },
    acc: 'İvme', speed: 'Hız', kmh: 'km/sa', ground: 'Zemin', straps: 'Üstten kayış', tension: 'Ön gerdirme (STF)',
    grounds: { plywood: 'Kontrplak, süpürülmüş', grooved: 'Oluklu alüminyum', steel: 'Paslanmaz sac', mat: 'Kaydırmaz mat', dirty: 'Süpürülmemiş ya da buzlu', oily: 'Yağlı' },
    kinds: { carton: 'koli', pallet: 'palet', crate: 'sandık', drum: 'varil' }, mu: (s: string) => `Sürtünme katsayısı: ${s}`,
    stops: (v: string, s: string, m: string) => `Araç ${v} km/sa hızdan ${s} saniyede, ${m} metrede durur.`, cut: (s: string) => `Frenin ilk ${s} saniyesi hesaplanır.`,
    bend: (r: string, v: string) => `Yarıçapı ${r} m olan bir virajı ${v} km/sa hızla dönmek gibi.`, starts: (v: string, s: string) => `Araç ${s} saniyede ${v} km/sa hıza çıkar.`,
    go: 'Testi başlat', working: 'Hesaplanıyor', cancel: 'Vazgeç', firstUse: 'İlk testte hesap bölümü yüklenir; bu birkaç saniye sürebilir.',
    back: 'Plana dön', loose: 'Kayışsız', tied: (n: number) => `${num(n)} kayışla`, instead: 'Önlemle', runs: 'Aynı hareket, aynı yük', shifted: 'Yerinden oynayan',
    verdict: (all: number, a: number) => (all === 1 && a ? 'Kayışsız tek parça yerinden oynadı' : `Kayışsız ${num(all)} parçanın ${a === all ? 'tümü' : `${num(a)} tanesi`} yerinden oynadı`), onlyTied: (n: string, b: string) => `Kayışsız hiçbir parça yerinden oynamadı, ${n} kayışla ${b} parça oynadı.`, still: 'Yük yerinde kaldı.', stillMore: (s: string) => `Hiçbir parça ${s} cm’den çok kaymadı.`, leant: (wall: string) => `${wall} yükü tuttu.`,
    kept: (n: number) => `${num(n)} kayış yükü yerinde tuttu.`, keptOnly: (n: number) => `Testte ${num(n)} kayış yetti, hesaba göre yetmiyor.`, even: (n: number, b: string) => `${num(n)} kayışla da ${b} parça yerinden oynadı.`, keptBy: (what: string) => `${up(what)} yükü yerinde tuttu.`, others: 'Başka hareketle dene', othersMore: 'Yük her harekette başka yöne itilir.',
    early: (n: string) => `${n} parça, hareket başlamadan yerinden oynadı: bu istif duran araçta da ayakta kalmıyor.`, pulled: (n: string) => `Kayışlar gerilirken ${n} parça yerinden çekildi: malların arasında boşluk var.`,
    block: 'Hesap, kayışın altındaki malları tek blok sayar; testte her parça ayrı oynar. Kayışın basmadığı mallar (iki kayışın arası, sıranın ortası) ve bir yanı boş duranlar kayabilir; biri çıkınca kayış gevşer, gerisi de oynar.', rolls: 'Variller, komşularının arasından dönerek de çıkabilir.',
    asks: (need: string) => `Hesap bu yük için ${need} kayış istiyor.`, counts: 'Geçerli olan hesaptır.', harder: (g: string) => `Karayolu hesabı bu yönde ${g} g ile yapılır; bu deneme ondan sert.`,
    byCalc: 'Hesaba göre tutar.', certificate: 'Aracın EN 12642 XL belgesi olmalı.', profile: (s: string) => `Kayışların altında en az ${s} cm uzunluğunda kenar profili var.`, also: 'Hesaba göre bunlar da tutar', take: 'Bağlama hesabına aktar', nothingHolds: 'Hesaba göre kaydırmaz mat, dolgu ya da daha güçlü kayış da yetmiyor: dayama ya da doğrudan bağ gerekir.',
    play: 'Oynat', pause: 'Duraklat', slow: 'Ağır çekim', film: 'Testin zamanı', at: (t: string, all: string) => `${t} / ${all} sn`, seconds: (t: string) => `${t} saniye`, curve: (s: string) => `${s} cm’den çok kayan parça`, pullCurve: 'İvme',
    now: 'Şu anda', moved: 'Kayan', tipped: 'Devrilen', left: 'İstiften ayrılan', off: 'Araçtan düşen',
    walls: { front: 'Ön duvar', left: 'Sol yan', right: 'Sağ yan', rear: 'Arka kapı' }, sides: 'Yanlar', held: 'dayandı', bent: (s: string) => `${s} cm esnedi`, broke: 'dayanmadı',
    movers: 'En çok yer değiştirenler', moversNone: 'Bu denemede yerinden oynayan parça yok.', of: (a: number, b: number) => (b === 1 ? 'Tek parça' : a === b ? `${num(b)} parçanın tümü oynadı` : `${num(b)} parçanın ${num(a)} tanesi oynadı`),
    note: 'Sonuç bir hesap yardımıdır, yükten sorumlu kişinin kararının yerini tutmaz.', decide: 'Bağlama hesabına git',
    from: {
      calc: 'Kayış sayısı ve yerleri Bağlama sekmesindeki hesaptan geliyor.', none: 'Bağlama hesabına göre bu yüke kayış gerekmiyor.', unweighed: 'Ağırlığı girilmemiş kalem var: gerçekte daha çok kayış gerekebilir. Test o parçaları neredeyse ağırlıksız sayar; sonucuna güvenmeyin.', rule: 'Kayış sayısı: her 4 tona bir, en az iki.',
      points: (n: string, p: string) => `Hesap ${n} kayış istiyor, bu araçta ise en az ${p} çift bağlama noktası beklenir.`, beside: (n: string, p: string, part: boolean, frame: boolean) => `Hesap ${part ? 'yükün bir bölümünün' : 'yükün'} üzerinden ${n} kayış geçiriyor, yanına ise en çok ${p} ${frame ? 'kayış takılabiliyor' : 'çift bağlama noktası düşüyor'}.`, bears: (n: string, b: string) => `Hesap ${n} kayış istiyor, mallar ise ancak ${b} kayışın baskısını taşır.`, bearsNone: (n: string) => `Hesap ${n} kayış istiyor, malların üstüne ise yük konamıyor.`,
      fails: 'Hesaba göre üstten geçen kayışlar, sayıları ne olursa olsun bu yükü tutmuyor.', test: (n: string) => `Test ${n} kayışla yapılır.`, instead: (what: string) => `Hesaba göre yükü tutan çözüm de denenir: ${what}.`,
    },
    basis: 'Hesaba girenler', filled: 'Doldurulan boşluk', muFloor: 'Zeminde sürtünme', muPiece: 'Parçalar arasında sürtünme', upTo: (f: string) => `${f} daN’a kadar tutar`, nothingHeld: 'yük tutmaz sayılır', firm: 'dayanımı belli değil, sağlam sayılır',
    strap: 'Kayış', strapMore: (t: string, lc: string, s: string) => `iki yanında ${t} daN gergi, en çok ${lc} daN; o yükte ${s} uzar`, rise: 'İvmenin artışı', riseMore: (s: string) => `${s} saniyede tam değerine çıkar`, shiftedMore: (s: string, gap: string, wall: string) => `${s} cm’den çok kayan parça; ${gap} cm’ye kadar boşluk kurallara uygun, ${wall} cm’yi de duvar tam yükte esner`,
    joined: (n: string, m: string) => `Yük ${n} parça. Hesap için komşu parçalar ${m} blokta birleştirildi.`,
    unknown: 'Bu aracın duvarlarının ne kadar yük tuttuğu belli değil. Test onları sağlam sayar; bu, yükü tutacakları anlamına gelmez.',
    trouble: {
      many: 'Bu yük test için çok parçalı: en çok 2.500 ayrı blok hesaplanabilir.', broken: 'Planda üst üste binen ya da araçtan taşan bloklar var. Önce planı düzeltin, sonra testi başlatın.',
      failed: 'Test hesaplanamadı. Sayfayı yenileyip yeniden deneyin.', changed: 'Plan değiştiği için test kapandı.',
    },
  },
  en: {
    intro: 'The test shakes the plan with hard braking, a bend or a start and shows where goods without lashing would go. It is an illustration: cartons do not crush and straps do not break; whether the lashing is enough is decided by the calculation in the Lashing tab.',
    nothing: 'The test starts here as soon as the list has goods.', waiting: 'Preparing the plan',
    move: 'Manoeuvre', moves: { brake: 'Full braking', left: 'Left bend', right: 'Right bend', start: 'Starting' },
    acc: 'Acceleration', speed: 'Speed', kmh: 'km/h', ground: 'Floor', straps: 'Top-over straps', tension: 'Tension (STF)',
    grounds: { plywood: 'Plywood, swept', grooved: 'Grooved aluminium', steel: 'Stainless steel', mat: 'Anti-slip mats', dirty: 'Not swept, or icy', oily: 'Oily or greasy' },
    kinds: { carton: 'cartons', pallet: 'pallets', crate: 'crates', drum: 'drums' }, mu: s => `Friction factor: ${s}`,
    stops: (v, s, m) => `The vehicle stops from ${v} km/h in ${s} seconds and ${m} metres.`, cut: s => `The first ${s} seconds of braking are computed.`,
    bend: (r, v) => `Like taking a bend with a radius of ${r} m at ${v} km/h.`, starts: (v, s) => `The vehicle reaches ${v} km/h in ${s} seconds.`,
    go: 'Start the test', working: 'Computing', cancel: 'Cancel', firstUse: 'The first test loads the computing part, which can take a few seconds.',
    back: 'Back to the plan', loose: 'Without straps', tied: n => `With ${num(n)} ${n === 1 ? 'strap' : 'straps'}`, instead: 'With remedy', runs: 'Same manoeuvre, same load', shifted: 'Pieces shifted',
    verdict: (all, a) => (all === 1 && a ? 'Without straps the only piece shifted' : a === all ? `Without straps all ${num(all)} pieces shifted` : `Without straps ${num(a)} of ${num(all)} pieces shifted`), onlyTied: (n, b) => `Without straps no piece shifted, but with ${n} ${n === '1' ? 'strap' : 'straps'} ${b} did.`, still: 'The load stayed in place.', stillMore: s => `No piece moved by more than ${s} cm.`, leant: wall => `${wall}: held the load.`,
    kept: n => `${num(n)} ${n === 1 ? 'strap' : 'straps'} kept the load in place.`, keptOnly: n => `${num(n)} ${n === 1 ? 'strap was' : 'straps were'} enough in the test, but not by the calculation.`, even: (n, b) => `Even with ${num(n)} ${n === 1 ? 'strap' : 'straps'}, ${b} ${b === '1' ? 'piece' : 'pieces'} shifted.`, keptBy: what => `${up(what)} kept the load in place.`, others: 'Try another manoeuvre', othersMore: 'Each one pushes the load another way.',
    early: n => `${n} ${n === '1' ? 'piece' : 'pieces'} shifted before the manoeuvre began: this stack does not stand even in a parked vehicle.`, pulled: n => `Tightening the straps pulled ${n} ${n === '1' ? 'piece' : 'pieces'} out of place: there is a gap between the goods.`,
    block: 'The calculation takes the goods below a strap as one block; in the test every piece moves by itself. Goods no strap presses on (between two straps, in the middle of a row) and goods with a void on one side can shift; once one of them is out, the strap goes slack and the rest follows.', rolls: 'Drums can also roll out between their neighbours.',
    asks: need => `The calculation asks for ${need} ${need === '1' ? 'strap' : 'straps'} for this load.`, counts: 'The calculation is what counts.', harder: g => `The road calculation uses ${g} g in this direction; this run is harder than that.`,
    byCalc: 'Holds by the calculation.', certificate: 'The vehicle needs an EN 12642 XL certificate.', profile: s => `Edge profiles at least ${s} cm long lie under the straps.`, also: 'These hold by the calculation as well', take: 'Use in the lashing calculation', nothingHolds: 'By the calculation, anti-slip mats, filled voids or stronger ratchets are not enough either: the goods need blocking or direct lashing.',
    play: 'Play', pause: 'Pause', slow: 'Slow motion', film: 'Time in the test', at: (t, all) => `${t} / ${all} s`, seconds: t => `${t} seconds`, curve: s => `Pieces moved by more than ${s} cm`, pullCurve: 'Acceleration',
    now: 'At this moment', moved: 'Shifted', tipped: 'Tipped over', left: 'Left their stack', off: 'Fell off the vehicle',
    walls: { front: 'Front wall', left: 'Left side', right: 'Right side', rear: 'Rear doors' }, sides: 'Sides', held: 'held', bent: s => `bent ${s} cm`, broke: 'gave way',
    movers: 'Moved farthest', moversNone: 'No piece shifted in this run.', of: (a, b) => (b === 1 ? 'Single piece' : a === b ? `All ${num(b)} pieces moved` : `${num(a)} of ${num(b)} pieces moved`),
    note: 'The result is a calculation aid. It does not replace the judgement of the person responsible for the load.', decide: 'Go to the lashing calculation',
    from: {
      calc: 'Number and places of the straps come from the calculation in the Lashing tab.', none: 'According to the lashing calculation this load needs no straps.', unweighed: 'Some goods have no weight: more straps may be needed than counted here. The test takes those pieces as almost weightless; do not rely on its outcome.', rule: 'Straps: one for every 4 tonnes, at least two.',
      points: (n, p) => `The calculation asks for ${n} ${n === '1' ? 'strap' : 'straps'}, but only ${p} pairs of lashing points can be expected on this vehicle.`, beside: (n, p, part, frame) => `The calculation puts ${n} straps over ${part ? 'one part of the load' : 'the load'}, but ${frame ? `the side frame beside it takes ${p} at most` : `no more than ${p} pairs of lashing points can lie beside it`}.`, bears: (n, b) => `The calculation asks for ${n} ${n === '1' ? 'strap' : 'straps'}, but the goods bear the pressure of no more than ${b}.`, bearsNone: n => `The calculation asks for ${n} ${n === '1' ? 'strap' : 'straps'}, but nothing may press on these goods.`,
      fails: 'By the calculation, straps over the top do not hold this load, however many there are.', test: n => `The test uses ${n}.`, instead: what => `What does hold by the calculation is tried as well: ${what}.`,
    },
    basis: 'What the test is based on', filled: 'Filled void', muFloor: 'Friction on the floor', muPiece: 'Friction between pieces', upTo: f => `holds up to ${f} daN`, nothingHeld: 'counted as holding nothing', firm: 'strength not known, taken as firm',
    strap: 'Straps', strapMore: (t, lc, s) => `${t} daN tension on both sides, ${lc} daN at most, where they stretch by ${s}`, rise: 'Build-up', riseMore: s => `full acceleration after ${s} seconds`, shiftedMore: (s, gap, wall) => `pieces that moved by more than ${s} cm: the rules allow voids of up to ${gap} cm, and a wall gives by ${wall} cm at full load`,
    joined: (n, m) => `The load has ${n} pieces. For the computation neighbours were joined into ${m} blocks.`,
    unknown: 'It is not known how much the walls of this vehicle hold. The test lets them stand; that does not mean they will.',
    trouble: {
      many: 'This load has too many parts for the test: at most 2,500 separate blocks can be computed.', broken: 'Some blocks in the plan overlap or stick out of the vehicle. Correct the plan first, then start the test.',
      failed: 'The test could not be computed. Reload the page and try again.', changed: 'The test was closed because the plan changed.',
    },
  },
  de: {
    intro: 'Der Test setzt den Plan einer Vollbremsung, einer Kurve oder dem Anfahren aus und zeigt, wohin ungesicherte Ware wandert. Er ist eine Veranschaulichung: Kartons werden nicht gestaucht, Gurte reißen nicht; ob die Sicherung reicht, entscheidet die Berechnung unter „Sicherung“.',
    nothing: 'Der Test startet hier, sobald die Liste Ware enthält.', waiting: 'Plan wird erstellt',
    move: 'Fahrmanöver', moves: { brake: 'Vollbremsung', left: 'Linkskurve', right: 'Rechtskurve', start: 'Anfahren' },
    acc: 'Beschleunigung', speed: 'Geschwindigkeit', kmh: 'km/h', ground: 'Ladeboden', straps: 'Niederzurrgurte', tension: 'Vorspannung (STF)',
    grounds: { plywood: 'Siebdruckboden, besenrein', grooved: 'Aluminium, gerillt', steel: 'Edelstahlblech', mat: 'Antirutschmatten', dirty: 'Nicht besenrein oder vereist', oily: 'Ölig oder fettig' },
    kinds: { carton: 'Kartons', pallet: 'Paletten', crate: 'Kisten', drum: 'Fässer' }, mu: s => `Reibbeiwert: ${s}`,
    stops: (v, s, m) => `Das Fahrzeug steht aus ${v} km/h nach ${s} Sekunden und ${m} Metern.`, cut: s => `Berechnet werden die ersten ${s} Sekunden der Bremsung.`,
    bend: (r, v) => `Wie eine Kurve mit ${r} m Radius bei ${v} km/h.`, starts: (v, s) => `Das Fahrzeug erreicht ${v} km/h in ${s} Sekunden.`,
    go: 'Test starten', working: 'Wird berechnet', cancel: 'Abbrechen', firstUse: 'Beim ersten Test wird der Rechenteil geladen; das kann einige Sekunden dauern.',
    back: 'Zurück zum Plan', loose: 'Ohne Gurte', tied: n => `Mit ${num(n)} ${n === 1 ? 'Gurt' : 'Gurten'}`, instead: 'Mit Abhilfe', runs: 'Gleiches Manöver, gleiche Ladung', shifted: 'Verrutscht',
    verdict: (all, a) => (all === 1 && a ? 'Ohne Gurte ist das einzige Stück verrutscht' : a === all ? `Ohne Gurte sind alle ${num(all)} Stück verrutscht` : `Ohne Gurte sind ${num(a)} von ${num(all)} Stück verrutscht`), onlyTied: (n, b) => `Ohne Gurte ist nichts verrutscht, mit ${n} ${n === '1' ? 'Gurt' : 'Gurten'} aber ${b} Stück.`, still: 'Die Ladung blieb an ihrem Platz.', stillMore: s => `Kein Stück hat sich um mehr als ${s} cm bewegt.`, leant: wall => `${wall}: hielt die Ladung.`,
    kept: n => `${num(n)} ${n === 1 ? 'Gurt hielt' : 'Gurte hielten'} die Ladung an ihrem Platz.`, keptOnly: n => `Im Test ${n === 1 ? 'reichte ein Gurt' : `reichten ${num(n)} Gurte`}, laut Berechnung nicht.`, even: (n, b) => `Auch mit ${num(n)} ${n === 1 ? 'Gurt' : 'Gurten'} ${b === '1' ? 'verrutschte' : 'verrutschten'} ${b} Stück.`, keptBy: what => `Das hielt die Ladung an ihrem Platz: ${what}.`, others: 'Anderes Fahrmanöver testen', othersMore: 'Jedes drückt die Ladung in eine andere Richtung.',
    early: n => `${n} Stück ${n === '1' ? 'verrutschte' : 'verrutschten'}, bevor das Manöver begann: Dieser Stapel steht auch im parkenden Fahrzeug nicht.`, pulled: n => `Beim Spannen zogen die Gurte ${n} Stück von ihrem Platz: Zwischen der Ware ist eine Lücke.`,
    block: 'Die Berechnung behandelt die Ware unter einem Gurt als einen Block; im Test bewegt sich jedes Stück für sich. Ware, auf die kein Gurt drückt (zwischen zwei Gurten, in der Mitte einer Reihe), und Ware mit einer Lücke an einer Seite kann verrutschen; ist ein Stück draußen, wird der Gurt locker und der Rest folgt.', rolls: 'Fässer können auch zwischen ihren Nachbarn herausrollen.',
    asks: need => `Die Berechnung verlangt für diese Ladung ${need} ${need === '1' ? 'Gurt' : 'Gurte'}.`, counts: 'Maßgeblich ist die Berechnung.', harder: g => `Für die Straße wird in dieser Richtung mit ${g} g gerechnet; dieser Lauf ist härter.`,
    byCalc: 'Hält laut Berechnung.', certificate: 'Das Fahrzeug braucht ein Zertifikat EN 12642 XL.', profile: s => `Unter den Gurten liegen mindestens ${s} cm lange Kantenprofile.`, also: 'Laut Berechnung hält auch', take: 'In die Berechnung übernehmen', nothingHolds: 'Laut Berechnung reichen auch Antirutschmatten, gefüllte Lücken oder stärkere Ratschen nicht: Die Ware braucht eine Abstützung oder Direktzurrung.',
    play: 'Abspielen', pause: 'Pause', slow: 'Zeitlupe', film: 'Zeitpunkt im Test', at: (t, all) => `${t} / ${all} s`, seconds: t => `${t} Sekunden`, curve: s => `Stück, um mehr als ${s} cm bewegt`, pullCurve: 'Beschleunigung',
    now: 'In diesem Moment', moved: 'Verrutscht', tipped: 'Umgekippt', left: 'Vom Stapel gerutscht', off: 'Vom Fahrzeug gefallen',
    walls: { front: 'Stirnwand', left: 'Linke Seite', right: 'Rechte Seite', rear: 'Hecktüren' }, sides: 'Seiten', held: 'hielt', bent: s => `${s} cm gebogen`, broke: 'gab nach',
    movers: 'Am weitesten bewegt', moversNone: 'In diesem Lauf ist kein Stück verrutscht.', of: (a, b) => (b === 1 ? 'Einzelnes Stück' : a === b ? `Alle ${num(b)} Stück bewegt` : `${num(a)} von ${num(b)} Stück bewegt`),
    note: 'Das Ergebnis ist eine Rechenhilfe und ersetzt nicht das Urteil der Person, die für die Ladung verantwortlich ist.', decide: 'Zur Berechnung der Sicherung',
    from: {
      calc: 'Zahl und Lage der Gurte stammen aus der Berechnung unter „Sicherung“.', none: 'Laut Berechnung braucht diese Ladung keine Gurte.', unweighed: 'Bei einigen Waren fehlt das Gewicht: Es können mehr Gurte nötig sein, als hier gezählt sind. Der Test rechnet diese Stücke fast ohne Gewicht; auf sein Ergebnis ist kein Verlass.', rule: 'Gurte: einer je 4 Tonnen, mindestens zwei.',
      points: (n, p) => `Die Berechnung verlangt ${n} ${n === '1' ? 'Gurt' : 'Gurte'}, an diesem Fahrzeug sind aber nur ${p} Paar Zurrpunkte zu erwarten.`, beside: (n, p, part, frame) => `Die Berechnung legt ${n} Gurte über ${part ? 'einen Teil der Ladung' : 'die Ladung'}, ${frame ? `der Lochaußenrahmen daneben nimmt aber höchstens ${p} auf` : `daneben liegen aber höchstens ${p} Paar Zurrpunkte`}.`, bears: (n, b) => `Die Berechnung verlangt ${n} ${n === '1' ? 'Gurt' : 'Gurte'}, die Ware trägt aber nur den Druck von ${b}.`, bearsNone: n => `Die Berechnung verlangt ${n} ${n === '1' ? 'Gurt' : 'Gurte'}, auf die Ware darf aber nichts drücken.`,
      fails: 'Laut Berechnung halten Gurte über der Ladung sie nicht, auch nicht mit noch so vielen.', test: n => `Der Test rechnet mit ${n}.`, instead: what => `Getestet wird auch, was laut Berechnung hält: ${what}.`,
    },
    basis: 'Grundlagen des Tests', filled: 'Gefüllte Lücke', muFloor: 'Reibung am Boden', muPiece: 'Reibung zwischen den Stücken', upTo: f => `hält bis ${f} daN`, nothingHeld: 'gilt als nicht tragend', firm: 'Festigkeit unbekannt, als fest angenommen',
    strap: 'Gurte', strapMore: (t, lc, s) => `${t} daN Vorspannung auf beiden Seiten, höchstens ${lc} daN; dabei ${s} Dehnung`, rise: 'Anstieg', riseMore: s => `volle Beschleunigung nach ${s} Sekunden`, shiftedMore: (s, gap, wall) => `Stücke, die sich um mehr als ${s} cm bewegt haben: Lücken bis ${gap} cm lassen die Regeln zu, und eine Wand gibt bei voller Last ${wall} cm nach`,
    joined: (n, m) => `Die Ladung hat ${n} Stück. Für die Berechnung wurden Nachbarn zu ${m} Blöcken zusammengefasst.`,
    unknown: 'Wie viel die Wände dieses Fahrzeugs halten, ist nicht bekannt. Der Test lässt sie stehen; das heißt nicht, dass sie halten.',
    trouble: {
      many: 'Diese Ladung hat zu viele Teile für den Test: höchstens 2.500 einzelne Blöcke sind möglich.', broken: 'Im Plan überschneiden sich Blöcke oder ragen aus dem Fahrzeug. Bitte zuerst den Plan berichtigen, dann den Test starten.',
      failed: 'Der Test konnte nicht berechnet werden. Bitte die Seite neu laden und noch einmal versuchen.', changed: 'Der Test wurde geschlossen, weil sich der Plan geändert hat.',
    },
  },
})

const measures = strings({
  tr: {
    straps: (n: number) => `${num(n)} kayış`,
    means: {
      sweep: 'süpürülmüş zemin', fillFront: 'ön boşluğa dolgu', fillRear: 'arka boşluğa dolgu', fillSide: 'yan boşluklara dolgu', mats: 'kaydırmaz mat', matsAll: 'her katın altına kaydırmaz mat', ratchet: '500 daN ön gerdirmeli kayış', xl: 'XL gövde',
    } as Record<Means, string>,
  },
  en: {
    straps: n => `${num(n)} ${n === 1 ? 'strap' : 'straps'}`,
    means: {
      sweep: 'swept floor', fillFront: 'filled void at the front', fillRear: 'filled void at the rear', fillSide: 'filled voids at the sides', mats: 'anti-slip mats', matsAll: 'anti-slip mats under every tier', ratchet: '500 daN tension', xl: 'XL body',
    },
  },
  de: {
    straps: n => `${num(n)} ${n === 1 ? 'Gurt' : 'Gurte'}`,
    means: {
      sweep: 'besenreiner Boden', fillFront: 'gefüllte Lücke vorn', fillRear: 'gefüllte Lücke hinten', fillSide: 'gefüllte Lücken an den Seiten', mats: 'Antirutschmatten', matsAll: 'Antirutschmatten unter jeder Lage', ratchet: '500 daN Vorspannung', xl: 'XL-Aufbau',
    },
  },
})

/** "XL body, filled void at the rear and 4 straps", for the middle of a sentence. The body
 *  first: it is what gets chosen first. */
export function nameOf({ means, lashed }: Remedy) {
  const w = measures(), list = [...means].reverse().map(m => w.means[m])
  if (lashed.count) list.push(w.straps(lashed.count))
  return new Intl.ListFormat(lang.value, { type: 'conjunction' }).format(list)
}

/** Why straps over the top are not enough by the calculation. */
export function limit(l: Lashed) {
  const w = words().from, need = num(l.count)
  if (l.bear !== null && l.bear <= l.pairs) return l.bear ? w.bears(need, num(l.bear)) : w.bearsNone(need)
  if (l.holds && l.beside && l.count <= l.pairs) return w.beside(num(l.beside.need), num(l.beside.have), l.beside.need < l.count, l.beside.frame)
  return l.holds ? w.points(need, num(l.pairs)) : w.fails
}
