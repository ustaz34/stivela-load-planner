// Every sentence of the opening page in three languages. Facts about the program are measured,
// not claimed; facts about loading name their source.
import { NAME } from '../brand'
import { strings } from '../i18n'

export const words = strings({
  tr: {
    title: `${NAME}: TIR ve konteyner için yük planı`,
    about: 'Çeki listenizi yapıştırın; program kolilerin araçtaki yerini, dingil yükünü, bağlama kayışını ve yükleme sırasını hesaplar. Listeniz cihazınızdan çıkmaz.',
    open: 'Programı aç', whole: 'Hesabın tamamı programda', sample: 'Örnek raporu görün (PDF)',
    hero: {
      title: 'TIR ve konteyner yükünüzün planı, birkaç saniyede',
      text: 'Çeki listenizi yapıştırın; kolilerin araçtaki yerini, dingil yükünü, bağlama kayışını ve yükleme sırasını görün. Listeniz cihazınızdan çıkmaz.',
      note: 'Kurulum ve üyelik yok. «Programı aç» örnek bir yükle başlar.',
      live: (pieces: string, fill: string, seconds: string) => `Bu plan az önce sizin cihazınızda hesaplandı: ${pieces} parça, doluluk ${fill}, ${seconds} saniye.`,
      working: 'Bu plan şu anda sizin cihazınızda hesaplanıyor.',
      stopped: 'Örnek plan hesaplanamadı. Sayfayı yenileyin; yine olmazsa tarayıcınızı güncelleyin.',
    },
    film: {
      title: `${NAME} bir dakikada`, watch: 'Filmi izle',
      text: 'Film programın kendisiyle çekildi: yerleşimi planlayıcı buldu, dingil yüklerini ve kayış sayısını hesap verdi, ani fren programın fren denemesidir.',
    },
    list: {
      title: 'Listeyi Excel’den alın',
      text: 'Satırları Excel’de seçip kopyalayın, programa yapıştırın. Türkçe, İngilizce ve Almanca sütun başlıklarını tanır; bir hücreye yazılmış 60x40x35 gibi ölçüleri ayırır, birimi de anlar.',
      head: ['Ürün', 'Ölçü (cm)', 'Kg', 'Adet', 'Müşteri'],
      own: 'Kendi listenizi programa yapıştırın',
    },
    fit: {
      title: 'Koliler kurallarınıza göre dizilir',
      text: 'Program binlerce yerleşimi dener ve birini seçer. Sırasıyla şunlara bakar: dışarıda en az mal kalması, en az araç ve navlun, son araçta en az yer tutulması. Kolinin hangi yüzüne yatabileceğine, üstüne kaç kilo binebileceğine ve hangi müşteride ineceğine uyar. Önce inecek mal kapıya yakın durur.',
      loaded: 'Yüklenen', fill: 'Doluluk', weight: 'Ağırlık',
    },
    axle: {
      title: 'Dingil yükleri sınırla karşılaştırılır',
      text: 'Toplam ağırlık sınırın altındayken bile bir dingil aşırı yüklenmiş olabilir. Program yerleşimi ararken aracın dingil sınırlarını gözetir, her dingilin yükünü sınırıyla karşılaştırır, aşan varsa uyarır. Türkiye ve AB’nin ağırlık kuralları hazır gelir.',
      tiles: (n: string, t: string) => `Örnek yük burada değişir: ${n} palet karo, ${t} t. Paletler ön duvara dayansa çeker dingil sınırını aşardı. Program bu yüzden önde boşluk bırakır.`,
    },
    strap: {
      title: 'Kayış sayısı her duraktan sonra yeniden hesaplanır',
      text: 'Yarısı inmiş bir yük, yola çıktığı gibi durmaz. Program, kalan mal için kaç kayış gerektiğini her durak için ayrı söyler. Hesap, EN 12195-1:2010 denklemlerinin yayımlanmış rehberlerdeki hâlini kullanır; istenirse formülleriyle rapora basılır.',
    },
    brake: {
      title: 'Ani freni önce ekranda deneyin',
      text: 'Program, planladığınız yükü bilgisayarda ani frene sokar ve nelerin kaydığını gösterir: kayışsız, kayışla ve kayış yetmiyorsa hesabın önerdiği önlemle. Bu bir canlandırmadır; geçerli olan yukarıdaki hesaptır.',
      go: 'Frene bas', about: 'Araç 80 km/sa hızdan tam frenle durur. Hesap bu sayfada yapılır, cihaza göre yarım dakikayı bulabilir.', working: 'Hesaplanıyor', failed: 'Deneme bu tarayıcıda hesaplanamadı.',
      again: 'Yeniden oynat',
    },
    carton: {
      title: 'Koli ölçüsünü birkaç santim değiştirin, araca daha çok koli girsin',
      text: (now: string, size: string, then: string, share: string, volume: string, smaller: boolean) => `Örnekteki 60 × 40 × 40 cm koliden yan yatırmadan bir TIR’a ${now} adet sığıyor. ${size} ölçüsünden ${then} adet sığar: ${share} fazla. Kolinin hacmi yalnız ${volume} ${smaller ? 'azalır' : 'artar'}. Haritada her kare bir koli ölçüsüdür.`,
      none: (now: string) => `Örnekteki 60 × 40 × 40 cm koliden yan yatırmadan bir TIR’a ${now} adet sığıyor. Haritadaki yakın ölçülerin hiçbirinden daha çoğu sığmıyor.`,
      waiting: 'Harita cihazınızda hesaplanıyor.', failed: 'Harita bu tarayıcıda hesaplanamadı.',
      hint: 'Bir kareye dokunun, koli araca o ölçüyle dizilsin.',
    },
    dock: {
      title: 'Depoda telefon yeter',
      text: 'Programın Paylaş penceresindeki kare kodu okutan herkes planı telefonunda açar: hangi blok, nereye, kaç koli. Telefondaki ekran 14 dilde açılır, üyelik gerekmez. Aynı sırayı kısa bir video olarak da gönderebilirsiniz.',
    },
    tests: {
      title: 'Programı bilinen deneme yükleriyle ölçtük',
      text: 'Yerleştirme yazılımları otuz yıldır aynı deneme yükleriyle ölçülür. Kendi sonucumuzu, bulabildiğimiz en yüksek yayımlanmış sonucun yanına koyduk. Bu ölçümde her koli altından tamamen desteklenir, hiçbiri boşa sarkmaz.',
      ours: `${NAME}`, best: 'Yayımlanmış en yüksek sonuç', table: 'Tablo olarak göster', set: 'Deneme grubu', kinds: 'Koli çeşidi',
      how: (n: string, s: string) => `${n} yük, her biri bir işlemci çekirdeğinde ${s} saniye. Yayımlanmış sonuçlar başka bilgisayarlarda ve çoğu çok daha uzun sürede alınmıştır. Her yükün ayrı sonucu kaynak kodunun yanında, bench/results klasöründe durur.`,
    },
    data: {
      title: 'Listeniz sizde kalır',
      text: 'Hesap tarayıcınızda yapılır. Yük listesi, müşteri adları ve fiyatlar hiçbir sunucuya gönderilmez; açık olan program internet kesilse de çalışır.',
    },
    source: {
      title: 'Kodu herkes okuyabilir, kullanım hakkı saklıdır',
      text: 'Programın bütün kodunu okuyabilirsiniz. Kişisel ve ticari olmayan kullanım serbesttir. Bir firmanın işinde kullanmak, kodu değiştirmek ya da dağıtmak için hak sahibinden izin gerekir.',
      look: 'Kaynak kodu', terms: 'Lisansın metni',
    },
    tools: { title: 'Hesaplar ve ölçüler', all: 'Bütün hesaplar' },
    ask: {
      title: 'Sorular',
      list: [
        ['Hesap ne kadar doğru?', 'Plan, girdiğiniz ölçülerle milimetre üzerinden hesaplanır: koliler birbirine girmez, araçtan taşmaz, her birinin tabanının en az dörtte üçü bir yere basar. İsterseniz her kolinin tabanının tamamen desteklenmesini seçersiniz. Gerçek yüklemede koliler şişer, aralık kalır; bunun için pay bırakabilirsiniz. Her plan, planı yapan koddan ayrı yazılmış ikinci bir denetçiden geçer.'],
        ['Bağlama ve dingil hesabı resmî belge yerine geçer mi?', 'Hayır. Hesap, EN 12195-1 denklemlerinin yayımlanmış rehberlerdeki hâlini kullanır ve kaynağını gösterir, ama yüklemeden sorumlu kişinin denetiminin yerini tutmaz.'],
        ['Yüküm ağır, hacmim küçük. İşime yarar mı?', 'Araç sayısını azaltmaz. Dingil dağılımı, bağlama hesabı ve teslimat sırası yine işinize yarar.'],
        ['Kendi aracımı tanımlayabilir miyim?', 'Evet. Hazır listede TIR, konteyner, kamyon ve panelvanlar var; iç ölçüyü, dingilleri ve kullanılamayan bölümleri kendiniz de girebilirsiniz.'],
        ['Malımı paletle gönderiyorum.', 'Hazır paletlerinizi ölçüsüyle yazıp planlayabilirsiniz. Koliler dökmeyse program onları önce palete dizer: palet çeşidini ve yüksekliği siz seçersiniz; kaç palet çıktığını, her paletin kat planını ve paletlerin araçtaki yerini verir.'],
        ['Planı elle değiştirebilir miyim?', 'Evet. Blokları sürükler, döndürür, dışarı alırsınız. Elle koyduğunuz yerinde kalır, program kalanını çevresine yerleştirir.'],
        ['Excel dosyam sizinkine benzemiyor.', 'Sorun değil. Sütunları program tanımaya çalışır, yanılırsa siz seçersiniz; aynı düzende bir dosya yine gelince seçiminizi hatırlar.'],
        ['İnternet olmadan çalışır mı?', 'Evet. Program bir kez açıldıktan sonra tarayıcınızda saklanır; bağlantı yokken de açılır ve plan yapar. Fren denemesini bağlantısız kullanacaksanız, önce bağlantı varken “Fren” bölümünü bir kez açın; tarayıcınız veri tasarrufundaysa denemeyi de bir kez çalıştırın.'],
        ['Firmamda kullanabilir miyim?', 'İzinsiz olmaz. Lisans yalnız kişisel ve ticari olmayan kullanıma açıktır. İzin istemek için kaynak kodunun durduğu sayfada bir konu açın.'],
      ] as [string, string][],
    },
  },
  en: {
    title: `${NAME}: load plans for trailers and containers`,
    about: 'Paste your packing list: the program works out where the cartons go, the axle loads, the straps and the loading order. Your list never leaves your device.',
    open: 'Open the program', whole: 'The whole calculation is in the program', sample: 'See a sample report (PDF)',
    hero: {
      title: 'A load plan for your trailer or container in seconds',
      text: 'Paste your packing list and see where the cartons go, axle loads, straps and loading order. Your list never leaves your device.',
      note: 'No installation, no account. “Open the program” starts with a sample load.',
      live: (pieces, fill, seconds) => `This plan was worked out on your device just now: ${pieces} pieces, ${fill} filled, ${seconds} seconds.`,
      working: 'This plan is being worked out on your device right now.',
      stopped: 'The sample plan could not be worked out. Reload the page; if that does not help, update your browser.',
    },
    film: {
      title: `${NAME} in one minute`, watch: 'Watch the film',
      text: 'The film was made with the program itself: the planner found the layout, the calculation gave the axle loads and the number of straps, and the emergency stop is the braking test of the program.',
    },
    list: {
      title: 'Bring your list from Excel',
      text: 'Select the rows in Excel, copy them and paste them into the program. Headings are understood in Turkish, English and German, sizes such as 60x40x35 in one cell are taken apart, and units are recognised.',
      head: ['Goods', 'Size (cm)', 'kg', 'Pieces', 'Customer'],
      own: 'Paste your own list into the program',
    },
    fit: {
      title: 'Cartons are placed by your rules',
      text: 'The program tries thousands of arrangements and keeps one: what counts first is that the least stays behind, then the fewest or cheapest vehicles, then the least room taken in the last one. It respects which side may face down, how much weight a carton carries and where it is unloaded. What leaves first stands near the doors.',
      loaded: 'Loaded', fill: 'Filled', weight: 'Weight',
    },
    axle: {
      title: 'Axle loads are checked against their limits',
      text: 'A vehicle can be within its total weight and still overload one axle. While it looks for a layout the program keeps the axle limits of the vehicle in view; it compares the load on every axle with its limit and warns when one is over. The weight rules of Türkiye and the EU are built in.',
      tiles: (n, t) => `Now the sample load changes: ${n} pallets of tiles, ${t} t. Placed against the front wall they would overload the driven axle, so the program leaves a gap there.`,
    },
    strap: {
      title: 'Straps are worked out again after every stop',
      text: 'A half-unloaded trailer does not behave like the one that left. The program tells how many straps the remaining goods need after each stop. It uses the equations of EN 12195-1:2010 as published in official guides, and can print them in the report.',
    },
    brake: {
      title: 'Brake hard on the screen first',
      text: 'A physics engine puts your planned load through an emergency stop and shows what slides: without straps, with straps and, where straps are not enough, with what the calculation offers instead. This is an animation; the calculation above is what counts.',
      go: 'Hit the brakes', about: 'The vehicle stops from 80 km/h with full braking. The test runs on this page and can take up to half a minute, depending on the device.', working: 'Computing', failed: 'The test could not be computed in this browser.',
      again: 'Play again',
    },
    carton: {
      title: 'Change the carton by a few centimetres and more of them fit',
      text: (now, size, then, share, volume, smaller) => `Kept upright, ${now} of the 60 × 40 × 40 cm cartons in this example fit a trailer. Of the ${size} size it takes ${then}: ${share} more. The carton itself becomes only ${volume} ${smaller ? 'smaller' : 'larger'}. Every square on the map is one carton size.`,
      none: now => `Kept upright, ${now} of the 60 × 40 × 40 cm cartons in this example fit a trailer. None of the nearby sizes on the map fits more.`,
      waiting: 'The map is being worked out on your device.', failed: 'The map could not be computed in this browser.',
      hint: 'Touch a square and the trailer is loaded with that size.',
    },
    dock: {
      title: 'On the dock, a phone is enough',
      text: 'Whoever scans the code in the program’s Share window opens the plan on a phone: which block, where, how many cartons. The phone screen comes in 14 languages, no account needed. The same order can also be sent as a short video.',
    },
    tests: {
      title: 'Measured on the standard test loads',
      text: 'Loading programs have been measured with the same test loads for thirty years. Here are our results next to the best published ones we could find. In this measurement every carton is fully supported from below.',
      ours: `${NAME}`, best: 'Best published result', table: 'Show as a table', set: 'Test group', kinds: 'Kinds of cartons',
      how: (n, s) => `${n} loads, ${s} seconds each on a single processor core. The published results come from other computers and mostly from much longer runs. The result of every single load lies beside the source code, in bench/results.`,
    },
    data: {
      title: 'Your list stays with you',
      text: 'Everything is worked out in your browser. Packing lists, customers and prices are sent to no server, and an open program keeps working when the connection drops.',
    },
    source: {
      title: 'The source is open to read, the rights are reserved',
      text: 'You can read all of the code. Personal and other noncommercial use is free. To use the program in a business, to change the code or to pass it on you need the permission of its owner.',
      look: 'Source code', terms: 'Text of the licence',
    },
    tools: { title: 'Calculators and sizes', all: 'All calculators' },
    ask: {
      title: 'Questions',
      list: [
        ['How exact is it?', 'The plan is worked out in millimetres from the sizes you enter: no carton overlaps another or sticks out, and at least three quarters of every base stands on something. You can ask for full support instead. Real cartons bulge and leave gaps, so you can allow some room between them. Every plan passes a second checker that was written apart from the engine.'],
        ['Does the lashing or axle calculation replace an official document?', 'No. It uses the equations of EN 12195-1 as published in official guides and names its source, but it does not replace the check by the person in charge of loading.'],
        ['My goods are heavy, not bulky. Is it any use?', 'It will not save vehicles. Weight distribution, lashing and the unloading order still help.'],
        ['Can I define my own vehicle?', 'Yes. Trailers, containers, trucks and vans are in the list; you can also enter inside sizes, axles and room that cannot be used.'],
        ['I ship on pallets.', 'Enter finished pallets with their size and plan them like any other goods. Loose cartons are stacked on pallets first: you choose the pallet and the height, and get the number of pallets, the layers of every pallet and their places in the vehicle.'],
        ['Can I change a plan by hand?', 'Yes. Drag, turn or take out blocks. What you placed stays, and the program arranges the rest around it.'],
        ['My Excel file looks different.', 'That is fine. The program tries to recognise the columns, you correct it where it is wrong, and it remembers your choice for the next file of that kind.'],
        ['Does it work without internet?', 'Yes. Once opened, the program is kept in your browser; it opens and plans without a connection. To use the braking test without a connection, open the “Braking” tab once while you are connected; if your browser is set to save data, run the test once as well.'],
        ['Can I use it in my company?', 'Not without permission. The licence covers personal and other noncommercial use only. To ask, open an issue on the page that holds the source code.'],
      ],
    },
  },
  de: {
    title: `${NAME}: Ladepläne für Lkw und Container`,
    about: 'Packliste einfügen: Das Programm berechnet Stellplan, Achslasten, Zurrgurte und Ladereihenfolge für Lkw und Container, auf Ihrem Gerät.',
    open: 'Programm öffnen', whole: 'Die ganze Berechnung steht im Programm', sample: 'Beispielbericht ansehen (PDF)',
    hero: {
      title: 'Der Ladeplan für Lkw und Container in Sekunden',
      text: 'Packliste einfügen und Stellplan, Achslasten, Zurrgurte und Ladereihenfolge sehen. Ihre Liste verlässt Ihr Gerät nicht.',
      note: 'Ohne Installation und ohne Konto. „Programm öffnen“ beginnt mit einer Beispielladung.',
      live: (pieces, fill, seconds) => `Dieser Plan wurde eben auf Ihrem Gerät berechnet: ${pieces} Stück, ${fill} gefüllt, ${seconds} Sekunden.`,
      working: 'Dieser Plan wird gerade auf Ihrem Gerät berechnet.',
      stopped: 'Der Beispielplan ließ sich nicht berechnen. Laden Sie die Seite neu; hilft das nicht, aktualisieren Sie den Browser.',
    },
    film: {
      title: `${NAME} in einer Minute`, watch: 'Film ansehen',
      text: 'Der Film ist mit dem Programm selbst gemacht: Die Planung fand die Anordnung, die Berechnung lieferte Achslasten und Gurtzahl, die Vollbremsung ist der Bremstest des Programms.',
    },
    list: {
      title: 'Die Liste aus Excel übernehmen',
      text: 'Zeilen in Excel markieren, kopieren und im Programm einfügen. Überschriften werden auf Deutsch, Englisch und Türkisch erkannt, Maße wie 60x40x35 in einer Zelle zerlegt und Einheiten verstanden.',
      head: ['Ware', 'Maße (cm)', 'kg', 'Stück', 'Kunde'],
      own: 'Eigene Liste im Programm einfügen',
    },
    fit: {
      title: 'Kartons stehen nach Ihren Regeln',
      text: 'Das Programm probiert Tausende Anordnungen und behält eine: Zuerst zählt, dass am wenigsten zurückbleibt, dann die wenigsten oder günstigsten Fahrzeuge, dann die kürzeste belegte Länge im letzten. Es beachtet, welche Seite unten liegen darf, wie viel ein Karton trägt und wo er abgeladen wird. Was zuerst raus muss, steht an der Tür.',
      loaded: 'Geladen', fill: 'Füllgrad', weight: 'Gewicht',
    },
    axle: {
      title: 'Achslasten werden mit ihren Grenzen verglichen',
      text: 'Ein Lkw kann im Gesamtgewicht liegen und trotzdem eine Achse überladen. Das Programm beachtet beim Suchen die Achsgrenzen des Fahrzeugs, vergleicht jede Achslast mit ihrer Grenze und warnt, wenn eine darüber liegt. Die Gewichtsregeln der Türkei und der EU sind hinterlegt.',
      tiles: (n, t) => `Hier wechselt das Beispiel: ${n} Paletten Fliesen, ${t} t. An der Stirnwand würden sie die Antriebsachse überladen, deshalb lässt das Programm dort Platz.`,
    },
    strap: {
      title: 'Nach jedem Stopp wird die Gurtzahl neu berechnet',
      text: 'Eine halb abgeladene Ladung verhält sich anders als die, die losgefahren ist. Das Programm nennt für jeden Stopp die nötige Zahl der Gurte. Gerechnet wird mit den Gleichungen der EN 12195-1:2010, wie amtliche Leitfäden sie wiedergeben; auf Wunsch stehen die Formeln im Bericht.',
    },
    brake: {
      title: 'Die Vollbremsung zuerst am Bildschirm',
      text: 'Eine Physik-Simulation bremst Ihre geplante Ladung hart ab und zeigt, was rutscht: ohne Gurte, mit Gurten und, wo Gurte nicht reichen, mit dem, was die Berechnung stattdessen vorschlägt. Das ist eine Darstellung; maßgeblich ist die Berechnung oben.',
      go: 'Vollbremsung', about: 'Das Fahrzeug hält aus 80 km/h mit voller Bremskraft. Der Test läuft auf dieser Seite und kann je nach Gerät bis zu einer halben Minute dauern.', working: 'Wird berechnet', failed: 'Der Test ließ sich in diesem Browser nicht berechnen.',
      again: 'Noch einmal abspielen',
    },
    carton: {
      title: 'Ein paar Zentimeter am Karton ändern, und mehr davon passen hinein',
      text: (now, size, then, share, volume, smaller) => `Aufrecht gestellt passen von den Kartons mit 60 × 40 × 40 cm in diesem Beispiel ${now} in einen Auflieger. Vom Maß ${size} sind es ${then}: ${share} mehr. Der Karton selbst wird nur ${volume} ${smaller ? 'kleiner' : 'größer'}. Jedes Feld der Karte ist ein Kartonmaß.`,
      none: now => `Aufrecht gestellt passen von den Kartons mit 60 × 40 × 40 cm in diesem Beispiel ${now} in einen Auflieger. Von keinem nahen Maß auf der Karte passen mehr hinein.`,
      waiting: 'Die Karte wird auf Ihrem Gerät berechnet.', failed: 'Die Karte ließ sich in diesem Browser nicht berechnen.',
      hint: 'Ein Feld antippen, und der Auflieger wird mit diesem Maß beladen.',
    },
    dock: {
      title: 'An der Rampe genügt ein Telefon',
      text: 'Wer den Code im Fenster „Teilen“ scannt, öffnet den Plan auf dem Telefon: welcher Block, wohin, wie viele Kartons. Die Texte liegen in 14 Sprachen vor, ohne Konto. Dieselbe Reihenfolge lässt sich auch als kurzes Video senden.',
    },
    tests: {
      title: 'An den üblichen Testladungen gemessen',
      text: 'Ladeprogramme werden seit dreißig Jahren mit denselben Testladungen gemessen. Hier stehen unsere Ergebnisse neben den besten veröffentlichten, die wir gefunden haben. Bei dieser Messung steht jeder Karton mit der ganzen Fläche auf.',
      ours: `${NAME}`, best: 'Bestes veröffentlichtes Ergebnis', table: 'Als Tabelle zeigen', set: 'Testgruppe', kinds: 'Kartonarten',
      how: (n, s) => `${n} Ladungen, je ${s} Sekunden auf einem einzelnen Prozessorkern. Die veröffentlichten Ergebnisse stammen von anderen Rechnern und meist aus viel längeren Läufen. Die Ergebnisse jeder einzelnen Ladung liegen beim Quellcode, in bench/results.`,
    },
    data: {
      title: 'Ihre Liste bleibt bei Ihnen',
      text: 'Gerechnet wird in Ihrem Browser. Packlisten, Kunden und Preise gehen an keinen Server, und das geöffnete Programm arbeitet auch weiter, wenn die Verbindung abbricht.',
    },
    source: {
      title: 'Der Quellcode ist einsehbar, die Rechte bleiben vorbehalten',
      text: 'Der ganze Code lässt sich lesen. Private und andere nichtkommerzielle Nutzung ist frei. Wer das Programm im Betrieb einsetzen, den Code ändern oder weitergeben möchte, braucht die Erlaubnis des Rechteinhabers.',
      look: 'Quellcode', terms: 'Lizenztext',
    },
    tools: { title: 'Rechner und Maße', all: 'Alle Rechner' },
    ask: {
      title: 'Fragen',
      list: [
        ['Wie genau ist das?', 'Der Plan wird mit Ihren Maßen auf den Millimeter gerechnet: Kein Karton überschneidet einen anderen oder ragt heraus, und mindestens drei Viertel jeder Grundfläche liegen auf. Auf Wunsch auch die ganze Fläche. Echte Kartons bauchen aus und lassen Lücken; dafür lässt sich ein Abstand vorgeben. Jeder Plan geht durch eine zweite Prüfung, die unabhängig vom Planer geschrieben wurde.'],
        ['Ersetzt die Berechnung ein amtliches Dokument?', 'Nein. Sie verwendet die Gleichungen der EN 12195-1, wie amtliche Leitfäden sie wiedergeben, und nennt ihre Quelle, ersetzt aber nicht die Kontrolle durch die für die Verladung verantwortliche Person.'],
        ['Meine Ware ist schwer, nicht sperrig. Hilft es trotzdem?', 'Fahrzeuge spart es dann nicht. Lastverteilung, Ladungssicherung und Entladefolge helfen weiterhin.'],
        ['Kann ich ein eigenes Fahrzeug anlegen?', 'Ja. Auflieger, Container, Lkw und Transporter sind hinterlegt; Innenmaße, Achsen und gesperrte Bereiche lassen sich selbst eintragen.'],
        ['Ich versende auf Paletten.', 'Fertige Paletten tragen Sie mit ihren Maßen ein und planen sie wie jede andere Ware. Lose Kartons packt das Programm zuerst auf Paletten: Sie wählen Palette und Höhe und erhalten die Zahl der Paletten, den Lagenplan jeder Palette und ihren Platz im Fahrzeug.'],
        ['Kann ich den Plan von Hand ändern?', 'Ja. Blöcke ziehen, drehen oder herausnehmen. Was Sie gesetzt haben, bleibt stehen, das Programm ordnet den Rest darum herum.'],
        ['Meine Excel-Datei sieht anders aus.', 'Kein Problem. Das Programm versucht die Spalten zu erkennen, Sie berichtigen es, wo nötig, und bei der nächsten Datei dieser Art erinnert es sich.'],
        ['Läuft es ohne Internet?', 'Ja. Einmal geöffnet, bleibt das Programm im Browser gespeichert; es öffnet und plant ohne Verbindung. Für den Bremstest ohne Verbindung öffnen Sie vorher einmal mit Verbindung den Reiter „Bremsen“; spart Ihr Browser Daten, starten Sie den Test auch einmal.'],
        ['Darf ich es in meiner Firma nutzen?', 'Nicht ohne Erlaubnis. Die Lizenz gilt nur für private und andere nichtkommerzielle Nutzung. Fragen Sie auf der Seite, auf der der Quellcode liegt, mit einem neuen Issue.'],
      ],
    },
  },
})
