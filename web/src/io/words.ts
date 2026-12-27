// The words and figures of a message about goods, as people write them in Turkish, English and German:
// what each of them stands for, whatever its letters, its case and its ending. phrases.ts puts them
// together to quantities, sizes and weights, prose.ts makes goods of those.
import type { Kind } from '../model'
import type { Row } from './rows'

export type Axis = 'length' | 'width' | 'height' | 'depth' | 'across'

/** What goods are counted in. Pallets (2) carry the others (1); a piece (0) may be any of them. */
export interface Pack {
  kind: Kind | ''
  level: 0 | 1 | 2
  /** The same for words that mean the same, whatever the language. */
  key: string
  /** The word for the quantity column. */
  say: string
  /** Rolls, reels and coils. */
  round?: boolean
}

/** `is` is one letter for what a word does, so that a run of words can be searched like a string:
 *  n number, x times, u unit of length, k unit of weight, y any other unit, a side, p package, e each,
 *  s sum, l all, g gross, t net, r empty, q "quantity", m "size", h "weight", c about, o the others,
 *  f "of them", N "the first", v vehicle, i and, ! correction, ~ cancelled, z date, price or telephone,
 *  w word, _ word that names nothing, d code, R row of a table, H its heading. Line breaks, bullets and
 *  signs stand for themselves. */
export interface Word {
  is: string
  /** As it stands in the text, and in plain letters. */
  raw: string
  text: string
  at: number
  end: number
  /** Right behind the word before it, without a blank. */
  glued: boolean
  /** The value of a number that is written out, or which one of several. */
  n?: number
  unit?: string
  axis?: Axis
  pack?: Pack
  /** Turkish endings: "yirmiye" (e: by twenty), "yirmişer" (er: twenty each), "yirmisi" (i: twenty of
   *  them), "yirmilik" (li). */
  ending?: string
  /** More than one: "paletler", "pallets". */
  many?: boolean
  /** What rows.ts made of a row. */
  row?: Row
  /** Figures of a line of a table that say nothing about goods. */
  left?: number
  /** A figure that somebody takes back: "12, not 10". */
  wrong?: boolean
}

const SIGNS: Record<string, string> = {
  '×': 'x', '✕': 'x', '✖': 'x', '⨯': 'x', 'х': 'x', 'Х': 'x', '’': "'", '‘': "'", '´': "'", '`': "'", '′': "'", 'ʼ': "'", '“': '"', '”': '"', '„': '"', '″': '"', '«': '"', '»': '"', '–': '-', '—': '-', '−': '-', '‐': '-', '‑': '-', '‒': '-',
  'ı': 'i', 'İ': 'i', 'ß': 's', 'æ': 'a', 'ø': 'ø', 'Ø': 'ø', '∅': 'ø', '⌀': 'ø', 'ł': 'l', 'đ': 'd', '²': '2', '³': '3', '‚': ',', '：': ':', '，': ',', '…': '.', '·': '•', '●': '•', '▪': '•', '◦': '•', '►': '•', '➤': '•', '→': '>', '\t': '\t', '\n': '\n',
}
const seen = new Map<string, string>()
/** Lower case without accents, letter for letter, so that places stay the same. The text has to be
 *  composed (NFC). */
export function flat(s: string): string {
  if (!/[^\0-\x7f]/.test(s)) return s.toLowerCase()
  let out = ''
  for (const c of s) {
    let f = seen.get(c)
    if (f === undefined) {
      f = SIGNS[c] ?? (/[\s\u0000-\u001f\u200b-\u200f\u2060\ufeff]/.test(c) ? ' ' : c.normalize('NFD')[0].toLowerCase())
      f = (f + ' '.repeat(c.length)).slice(0, c.length)
      if (seen.size < 5000) seen.set(c, f)
    }
    out += f
  }
  return out
}

/** Endings of a Turkish noun: "paletler", "paletimizin", "sandıkta". Not "paletsiz". */
const TR = '(?:l[ae]r)?(?:[iu]?m[iu]z|[iu]n[iu]z)?(?:[iu]n?|s[iu]n?|y[iu])?(?:n?[iu]n|n?[dt][ae]n?|n?[ae]|y[ae]|l[ae]|yl[ae]|l[iu]k?)?(?:k[iu](?:l[ae]r)?)?'
type Rule = [is: string, words: RegExp, more?: Partial<Word>]
const rule = (is: string, words: string, more?: Partial<Word>): Rule => [is, new RegExp(`^(?:${words})$`), more]
const packs = (key: string, words: string, say: string, kind: Kind | '', level: 0 | 1 | 2 = 1): Rule => rule('p', words, { pack: { key, kind, level, say, ...(key === 'roll' ? { round: true } : {}) } })

const RULES: Rule[] = [
  rule('v', 'lastwagen|kastenwagen|sattelzug|auflieger'),
  packs('pallet', `(?:euro?|epal|sanayi|plastik|ahsap)?palet${TR}|pal`, 'palet', 'pallet', 2),
  packs('pallet', '(?:euro?|epal|chep)?-?(?:pallets?|palets)|plts?|skids?', 'pallets', 'pallet', 2),
  packs('pallet', '(?:euro?|epal|industrie|chemie|einweg|mehrweg|halb|viertel|chep|holz|kunststoff|gitter|misch|sonder|dusseldorfer)?-?palett?en?s?', 'Paletten', 'pallet', 2),
  packs('carton', `(?:mukavva)?koli${TR}|karton${TR}|kutu${TR}|paket${TR}`, 'koli', 'carton'),
  packs('carton', 'cartons?|ctns?|box(?:es)?|boxed|packages?|pkgs?|packs?|cases?|parcels?|cardboards?', 'cartons', 'carton'),
  packs('carton', '\\w*kartons?|\\w*kartonen|\\w*pakete?n?|schachteln?|krt', 'Kartons', 'carton'),
  packs('crate', `sandi[kg]${TR}|kasa${TR}`, 'sandık', 'crate'),
  packs('crate', 'crates?|chests?|flightcases?|hardcases?', 'crates', 'crate'),
  packs('crate', '\\w*kisten?|\\w*verschlage?n?|gitterbox(?:en)?|gibos?|klt', 'Kisten', 'crate'),
  packs('drum', `varil${TR}|fici${TR}|bidon${TR}`, 'varil', 'drum'),
  packs('drum', 'drums?|barrels?|kegs?', 'drums', 'drum'),
  packs('drum', '\\w*fas+(?:er)?n?', 'Fässer', 'drum'),
  packs('roll', `rulo${TR}|bobin${TR}|makara${TR}|kangal${TR}|top${TR}`, 'rulo', ''),
  packs('roll', 'rolls?|reels?|coils?|spools?', 'rolls', ''),
  packs('roll', '(?:\\w*(?<!kont))?rollen?|\\w*trommeln?', 'Rollen', ''),
  packs('bag', `cuval${TR}|torba${TR}|bigbag${TR}`, 'çuval', ''),
  packs('bag', 'bags?|bigbags?|sacks?', 'bags', ''),
  packs('bag', '\\w*sacke?n?', 'Säcke', ''),
  packs('unit', `balya${TR}|demet${TR}|deste${TR}|teneke${TR}|kova${TR}|kap(?:l[ae]r[iu]?)?|ibcs?|ibc${TR}|tank${TR}|bag(?:l[ae]r)[iu]?|bagi|sehpa${TR}|damacana${TR}`, 'kap', ''),
  packs('unit', 'bales?|bundles?|bdls?|bndls?|stacks?|totes?|tins?|cans?|jerrycans?|trolleys?|cages?|stillages?|a-?frames?|colli|collis|colis|kolli|kollis|racks?', 'pcs', ''),
  packs('unit', 'ballen|bunde?l?n?|packstucke?n?|stapeln?|\\w*behaltern?|\\w*wagen|kanistern?|eimern?|gestelle?n?|ladungstragern?', 'Stk', ''),
  packs('piece', `ad|adt|adet${TR}|adedi|tane${TR}|parca${TR}|dane|unite${TR}|takim${TR}|set${TR}`, 'adet', '', 0),
  packs('piece', 'pcs?|pces?|pieces?|units?|sets?|pairs?', 'pcs', '', 0),
  packs('piece', 'stk|stck|st|stucke?n?', 'Stk', '', 0),

  rule('a', 'boy(?:u|un?da|l[ae]r[iu]?)?|uzunlu[kg]\\w*|uz|lengths?|long|lange?n?|laenge|len|l|u', { axis: 'length' }),
  rule('a', 'en(?:i|l[ae]r[iu]?|inde)?|genisli[kg]\\w*|gen|widths?|wide|breiten?|breit|w|b|e|g', { axis: 'width' }),
  rule('a', 'yuksekli[kg]\\w*|yuks?|yuksek|heights?|high|tall|hohen?|hoehe|hoch|hgt|ht|h|y|kalinli[kg]\\w*|thick|thickness|dicke|dick|starke', { axis: 'height' }),
  rule('a', 'derinli[kg]\\w*|depth|deep|tiefe?|d|t', { axis: 'depth' }),
  rule('a', '(?:dis)?cap(?:i|lari|inda|li)?|diameters?|diam|dia|\\w*durchmesser|ø', { axis: 'across' }),

  rule('u', 'mm|mil[iu]m(?:etre)?(?:lik|ye)?|millimet(?:er|re)s?', { unit: 'mm' }),
  rule('u', 'cms?|cm(?:lik|ye)|santim(?:etre)?(?:l[iu]k|ye|e|i)?|sm|[cz]entimet(?:er|re)s?', { unit: 'cm' }),
  rule('u', 'm|mt|mts|mtr|mtrs|met(?:re|er)(?:s|lik|ye|yi|si|n)?', { unit: 'm' }),
  rule('u', 'inch(?:es)?|inc|zoll|in', { unit: 'in' }),
  rule('u', 'ft|feet|foot|fus+', { unit: 'ft' }),
  rule('k', 'kgs?|kg(?:l[iu]k|dir)|kilo(?:s|gram\\w*|l[iu]k|su|yu|ya|dur|dir)?', { unit: 'kg' }),
  rule('k', 'gr|grams?|gramm|g|graml[iu]k', { unit: 'g' }),
  rule('k', 'ton(?:s|ne|nes|nen|luk|lik|u|a|dur|dir)?|to|t|tn', { unit: 't' }),
  rule('k', 'lbs?|pounds?|libre|pfund', { unit: 'lb' }),
  rule('y', 'lt|ltr|litre\\w*|liter\\w*|l|ml|cl|gal|gallons?|m[23]|cbm|metrekup|metrekare|qm|sqm|cuft|sqft|ldm|lademeter|desi|kva|kw|kwh|hp|watt|w|volt|v|bar|btu|hz|derece\\w*|grad|degrees?|c|gun(?:l[ue]k|de|dur|u)?|days?|tagen?|tage|hours?|hrs?|saat\\w*|stunden?|dakika\\w*|min|mins|minutes?|minuten|hafta\\w*|weeks?|wochen?|ay|aylik|months?|monate?n?|yil(?:lik|i|da|in|dan|lar|a)?|years?|jahre?|km|kat|katli|lagen|layers?|kere|kez|faz\\w*|phasen?|phases?|sefer\\w*|kisi\\w*|persons?|people|leute|mann|dpi|gb|tb|rampali?|ramps?|rampen|nusha|bin'),

  rule('e', 'tanesi|taneleri|beher\\w*|basi|basina|her|herbir\\w*|birim|each|ea|per|apiece|je|jeweils|pro|jede[rsnm]?|tekil|einzeln|every'),
  rule('s', 'toplam(?:i|da|dir|daki|ca|imiz|lari|larda|inda|i?ni)?|topl|totals?|ttl|tot|\\w*gesamt\\w*|zusammen|insg|altogether|together|combined|sum|summe|yekun|birlikte|beraber|birden'),
  rule('l', 'hepsi\\w*|tumu\\w*|tamami\\w*|butun\\w*|tum|all|alle[sn]?|both|beide[sn]?|samtliche[rn]?|cumlesi'),
  rule('g', 'brut\\w*|gross|gw|gwt|bruto|dolu|dolusu|voll|volle|full'),
  rule('t', 'nett?|nett?o\\w*|nw|nwt'),
  rule('r', 'dara\\w*|tara|tare|leergewicht|bos|leer|empty'),
  rule('q', 'miktar\\w*|quantity|quantities|qty|anzahl|menge|sayi(?:si|lari)?|number|count|kac'),
  rule('m', 'olcu\\w*|ebat\\w*|ebad\\w*|boyut\\w*|sizes?|dims?|dimensions?|meas|measures?|measuring|measurements?|masen?|mase|abmessung\\w*|taban(?:i|lari)?|footprint|grundmas\\w*|kesit\\w*|format|lxbxh|lxwxh|exbxy|bxexy|exb|lxb|lxw'),
  rule('h', 'agirli[kg]\\w*|weights?|weigh(?:s|ing)?|wt|wgt|\\w*gewicht\\w*|wieg[te]n?|tonaj\\w*'),
  rule('c', 'yaklasik|takriben|civari\\w*|falan|filan|gibi|kadar|kusur|ortalama|ca|circa|approx|approximately|about|around|roughly|abt|etwa|ungefahr|rund|maks\\w*|max\\w*|azami|tahmini|tahminen|ish|maybe|perhaps|probably|vielleicht|avg|average|say|nearly|almost|just|under|over|fazla|bis|fast|knapp|gut|gute'),
  rule('o', 'kalan\\w*|gerisi\\w*|geriye|diger\\w*|obur\\w*|oteki\\w*|rest|restliche[nr]?|remaining|remainder|others?|ubrige[nr]?|andere[nr]?'),
  rule('N', 'birinci(?:si)?|ilki|first|erste[rs]?|1st', { n: 1 }), rule('N', 'ikinci(?:si)?|second|zweite[rs]?|2nd', { n: 2 }), rule('N', 'ucuncu(?:su)?|third|dritte[rs]?|3rd', { n: 3 }), rule('N', 'dorduncu(?:su)?|fourth|vierte[rs]?', { n: 4 }), rule('N', 'besinci(?:si)?|fifth|funfte[rs]?', { n: 5 }),
  rule('v', `tir(?:l[ae]r|in|i|a|da|dan|lik)?|kamyon\\w*|dorse${TR}|arac(?:i|a|in|la|imiz|l[ae]r\\w*)?|konteyn[ei]r\\w*|containers?|cntr|trucks?|trailers?|lorry|lorries|lkws?|panelvan\\w*|van|vans|reefers?|curtainsiders?|tenteli|tautliners?|artics?|hgvs?|sprinter|kirkayak|waggon`),
  rule('i', 've|and|und|arti|plus|sowie|&'),
  rule('i', 'ayrica|yaninda|yanina|aus+erdem|ausserdem|dazu|zusatzlich|also|birde|ilaveten|additionally|besides', { unit: 'more' }),
  rule('f', 'davon|darunter|hiervon|bunlardan|iclerinden|whereof|thereof|including'),
  rule('!', 'pardon|sorry|duzeltme\\w*|correction|korrektur|yanlis\\w*'),
  rule('~', 'iptal\\w*|cancel+ed|storniert|entfal+t|entfal+en'),
]

/** Words that name no goods: who, when, where, and what happens with them. */
const IDLE = new Set((
  // Turkish
  'ab abd abi abicim lik luk abim ablam acele acil adi adres agustos aksam aksamlar alacak aldik alici alinabilir alinacak alinir alti altina altinda ama ambalajlanmis ancak arac araca aracta aralik arasinda arkadas arkadasim arkadaslar arkasi arkasinda artik aynen ayni aynisi '
  + 'az baglanacak baglandi bana baska bedel bekliyor bekliyoruz belki belli ben bende benim beraberinde bey beyim beyler bile bilgi bilgiler bilgisi bir biraz birazdan birbirinin bircok birer birkac birsey bisey biz bizde bizden bize bizim '
  + 'bosaltma boyle bu bugun bugunku buna bunlar bunu bunun burada buradan buraya calismalar carsamba cikacak cikar cikis cikisi cikisli cikti cins cinsi cok cuma cumartesi cunku da dagitim daha dakika de dedi dedigi dedigim dedigin '
  + 'degil degildir depo depoda depodan detay detaylar diger disinda diyor dizdik dizildi dizili dizilmis dolayi dun dunku edecek eder ederim ederiz edildi edilecek eger ekim dostlar dostum eklendi emtia en esya esyalar etti ettik ettim evvel '
  + 'eylul fabrika fabrikada fabrikadan fabrikasi fakat fazla firma firmasi fiyat fiyati fiyatlar galiba gece geceler geldi gelecek gelir geliyor gelsin gerek gerekir gerekiyor gerekli gibi gidecek gidecekler gider gidiyor gitsin gitti '
  + 'gonderdik gonderdim gonderecegim gonderecegiz gonderecek gonderi gonderici gonderilecek gonderiler gonderim gonderimi gonderiyoruz gore gumruk gumrukten gun gunaydin gunler hafta haftalar haftasonu haftaya hangi hanim hazir '
  + 'haziran hazirdir hazirlanmis hazirmis hem hemen hep hepimiz her herhalde hic hicbir hicbiri hocam icerigi icerik icin icinde icindeki icine ile indirme ise iste isteriz istiyor istiyorum istiyoruz iyi kac kadar kalem kanka kardes '
  + 'kardesim kasim kayit kendi kendisi kesin kesinlikle ki kim kimin konulacak konuldu konulmus koyduk koyun lakin lazim liman limani limanina liste listeleri listesi lutfen mal mali malimiz mallar malzeme malzemeler mart mayis '
  + 'merhaba merhabalar merkez mi mu mumkun mumkunse musait musteri musteriye nasil navlun navlunu ne neden nerede nereden neresi nereye neyse nicin nisan niye not notu o ocak ogle ogleden oglen olacak olan olarak oldu olmak olmasin '
  + 'olmaz olmus olsun olup olur olursa oluyor once onceki oncelik onemli onlar onlarin onu onunde orada oradan oraya oyle paletlenmis patron pazar pazartesi peki persembe plaka randevu rica saat sabah sabahi sadece sagol sagolun '
  + 'sali sana sanirim sardik sarilmis sayin seklinde selam selamlar sen sende senin sesle sevk sevkedilecek sevkiyat sevkiyati sey seyler simdi siz sizde sizden size sizin sn sofor sonra sonraki soyle streclenmis su subat sube subesi '
  + 'suna sunlar sunu sunun surada tam tamam tarafindan tarih tarihi tarihinde tarihli tasima tasinacak tasiyacak tasiyacaz teklif teklifi telefon temmuz tesekkur tesekkurler teslim teslimat teslimati teslimi tl toplama toplaminda '
  + 'ucret urun urunler urunu urunumuz usd usta ustam uste ustu ustunde ustundeki ustune uygun uzere uzerinde uzerindeki uzerine var vardi varis varisi varisli varmis ve verdik verecek verir veya ya yalniz yalnizca yani yanina yaninda '
  + 'yapacagiz yapalim yapilacak yapilmis yaptik yarin yarinki yerden yok yoktu yolda yoldayim yollayacagiz yollayalim yuk yukle yukledik yukleme yuklemesi yuklenebilir yuklenecek yuklenir yuklenmis yukler yuku yukum yukumuz yukuyle zaten '
  // English
  + 'a about above actually after afternoon again ago all almost already also although always am an another any anything april are arent around arrange arranged arranging as asap ask asked asking asks at attached attachment august '
  + 'available aw away back basically be because been before behind being below best better between bigger biggest bit booking boss both bring bro brought btw but by call called calling calls came can cannot cant cargo charge charges '
  + 'check checked checking checks cheers client colegue colleague collect collected collection collects come comes coming commodity concerning confirm confirmed content contents correct cost costs could couldnt current currently '
  + 'customer customers date day days dear december deliver delivered delivers delivery detail details did didnt different do does doesnt doing done dont driver drivers during each earlier earliest early easier easiest easy eg email '
  + 'enough etc even evening ever every everybody everything exact exactly except far february few find finds first fixed following for forget forgot forgotten found freight fri friday friend from fw fwd fyi gave get gets getting give '
  + 'given gives giving go goes going gone good goods got gotten guy guys had hadnt hallo hard harder has hasnt have havent having he heavier heaviest heavy held hello help helping helps here hers hey hi higher highest him his hiya '
  + 'hold holding hope hopes hoping hour hours how however i ie if im including info information inside instead into invoice is ish isnt it item items its january july june just keep keeping keeps kept kind kindly knew know known knows '
  + 'larger largest last late later latest least leave leaves leaving left less let lets lighter like liked likes list lists load loaded loading loads longer longest look looked looking looks lot lots lower lowest madam made make makes '
  + 'making many march mate may maybe me message might mine minute minutes mon monday month months more morning most move moved moves moving mr mrs ms much must my near nearby necessary need needed needs never new next night no nobody '
  + 'none nope note notes nothing notice november now number numbers obviously october of off offer ok okay on one ones only onto or order ordered orders other otherwise our ours out outside over pack packed packing paid pay payment '
  + 'per perhaps pick picked picking pickup please pls pm possible possibly pretty previous price prices pricing probably pull pulled push put puts putting quite quotation quote quotes rate rates rather re ready really reference '
  + 'referring regarding regards replied reply right room said same sat saturday saw saying says see seen send sending sends sent september several shall she ship shipment shipped shipping ships shorter shortest should since single sir '
  + 'smaller smallest so some someone something soon sooner space standing stay stayed staying stays still store stored storing strapped sun sunday sure take taken taking talk taller tallest team tell tells than thank thanks that thats '
  + 'the their theirs them then there therefore theres these they theyre think thinks this those though thought thu thursday thx tied till time times to today told tomorrow tonight too took tried try trying tue tuesday under unload '
  + 'unloading until up upon urgent us use used useful using very via wait waited waiting want wanted wants was wasnt we wed wednesday week weekend weeks well went were wg what whatever whats when whenever where wherever whether which '
  + 'while who whom whose why wider widest will wish with within without wont work worked working works would wouldnt write written wrong wrote yeah year years yep yes yesterday yet you youll your yours '
  // German
  + 'abend aber abgeholt abholen abholung alle alles als andere anderen anderer anderes anfrage angebot angebote anrufen artikel auch auf auftrag aus bald bei beide beiden beinhaltet bekommen bekommt beladen bereit bestatigen bestatigt '
  + 'beste bestehen bestehend besteht bestellung besten bin bis bist bitte bleiben bleibt blieb brauche brauchen braucht brauchte brauchten bringen bringt buchen buchung dabei dafur damen damit dank danke dann daran darauf darf darin '
  + 'daruber darunter das dass davon davor dazu dein deine dem den denken denn der des dezember dich die dienstag dies diese diesem diesen dieser dieses diesmal dir doch donnerstag dort dringend du durch durfen durfte eben eigentlich '
  + 'eilig ein eine einem einen einer eines enthalten entladen er erfassen erfasst es etwas euch euer eure fahren fahrer fahrt falls februar fertig finden findet fracht frachtkosten frage fragen fragt frau freitag freue freuen '
  + 'freundliche freundlichen fruh fruhestens fur gab ganz geben geblieben gebracht gebucht gedacht geehrte geehrter gefahren gefunden gegangen gegeben gegen gehabt gehen geht gekommen geladen geliefert gemacht gemeldet genau genommen '
  + 'geplant gern gerne gesagt geschickt geschrieben gesehen gesendet gestanden gestern getan gewesen gewusst gibt ging gleiche gleichen gleicher grundmas grus gruss grusse gut guter habe haben habt halt handelt hast hat hatte hatten '
  + 'herr herren herzliche herzlichen heute hier hinter hoffe hoffen holen holt ich ihm ihn ihnen ihr ihre ihren immer in inhalt ins insgesamt ist ja jahr januar jede jeder jedes jene jener jetzt jeweils juli juni kam kann kannst kein '
  + 'keine keinen keiner kommen kommt konnen konnt konnte konnten kosten kriegen kriegt kunde kunden laden ladt lag lager lass lassen lasst leider letzte letzten letzter lg liebe lieber liefern liefert lieferung lieferungen liegen '
  + 'liegt machen macht mag marz mehr mein meine meinen meisten melden meldet mfg mich mir mit mittag mittwoch mochte mochten mogen moglich moin monat montag morgen muss mussen musste mussten nach nachmittag nachste nachsten nachster '
  + 'nacht neben nehmen nein nicht nichts nie niemals nimmt noch normal normale normalen notig nun nur ob oder ohne oktober planen platz preis preise rechnung restliche sagen sagt samstag schicken schickt schon schreiben schreibt '
  + 'schrieb sehen sehr seid sein seine seinen seit senden sendet sendung sendungen servus sich sie sieht sind sofort soll sollen sollte sollten sonntag spatestens statt stehen steht tag tage tagen termin terminiert transport '
  + 'transportieren transportiert trotz tun uber ubermorgen ubrige ubrigens uhr um und ungefahr uns unser unsere unserem unseren unter verfugbar verladen verladung verpackt verpackung versand verschickt versenden vg viel viele vielen '
  + 'vielleicht vom von vor vormittag wahrscheinlich wann war ware waren warum weil weis weiss welche welchen welcher welches wenig weniger wenn wer werde werden wichtig wie wieder wir wird wissen wo wobei woche wochen woher wohin '
  + 'wollen wollte wollten womit worden wunsch wunschen wurde wurden ziemlich zu zum zur zwischen '
  // Places, and what is left
  + 'adana adiyaman afyon afyonkarahisar agri aksama aksaray alanya aliaga almanya amasya ambarli amsterdam ankara antalya antwerp antwerpen ardahan arnavutluk artvin asagida asagidaki athen athens atina austria avusturya aydin ayri '
  + 'azerbaycan bagdat baku balikesir barcelona bartin basel basra batman bayburt beim belcika belgien belgium belgrad belgrade benotigen berlin beyrut bezeichnung bilecik bingol birmingham bitlis bodrum bologna bolu bornova bosna '
  + 'bozuyuk bremen bruksel brussel bucharest budapest budapeste bukres bulgaria bulgarien bulgaristan burdur burgas bursa canakkale cankiri cekya cerkezkoy cesme cezayir cologne corlu corum danimarka denizli denmark derince '
  + 'deutschland dilovasi diyarbakir dortmund dublin dudullu duhok dusseldorf duzce edirne elazig elimde elimizde england erbil erzincan erzurum esenyurt eskisehir estonya fethiye finland finlandiya france frankfurt frankreich fransa '
  + 'gaziantep gebze geehrten gemlik gerade germany giresun glasgow graz greece griechenland gruse gumushane gurcistan guten hab habur hadimkoy hakkari halinde halkali hamburg hannover hatay helsinki hollanda hungary id igdir ikitelli '
  + 'inegol ingiltere irak iran ireland irlanda iskenderun ispanya isparta istanbul isvec isvicre italien italy italya izmir kahramanmaras kapikule karabuk karaman kars kastamonu kayseri kazakistan kemalpasa kiev kilis kirikkale '
  + 'kirklareli kirsehir kocaeli koln konya kopenhag kosova krakow kusadasi kutahya ladung leeds leipzig letonya libya liegend litvanya liverpool ljubljana london londra lubnan luleburgaz lyon macaristan madrid mailand makedonya '
  + 'malatya manchester manisa mannheim mardin marseille mersin milan milano moldova moscow moskova mugla munchen munich munih muratbey napoli netherlands nevsehir niederlande nigde norvec norway nurnberg odessa onda ordu oslo osmaniye '
  + 'osterreich ozbekistan paris pendik plovdiv poland polen polonya portekiz poznan prag prague projeleri projesi rize roma romania romanya rostock rotterdam rumanien rusya sakarya salzburg samsun sanliurfa sarajevo schweiz scotland '
  + 'selanik siirt sinop sirbistan sirnak sivas skopje slovakya sofia sofya soke spain spanien stehend stockholm stuttgart suriye sweden switzerland tahran tarsus tbilisi tekirdag thessaloniki tiflis tokat torbali torino trabzon '
  + 'trieste tunceli tunus turkei turkey turkiye turkmenistan ukrayna ungarn unserer urdun urfa usak uskup valencia varna varsova venedig verona vienna viyana warsaw warszawa wien wroclaw yalova yozgat yunanistan zagreb zonguldak '
  + 'zurich '
  + 'dahil haric incl inkl inklusive inclusive excl exkl palletised palletized palettiert '
  + 'dediler demis demisler demistiniz demistin diye diyorlar sormustunuz sormustun sormustum nakliye nakliyesi nakliyat siparis siparisi siparisimiz schwer yerine '
).split(' '))
/** What happens, happened or shall not happen: "gönderiyoruz", "binmesin", "yükledik", "depodayız". */
const VERB = /^(?!(?:yi|gi)yecek|icecek|acacak)\w*(?:\w\ws[iu]z|[iu]yor(?:um|uz|lar|du|mus)?|[ae]c[ae](?:k(?:l[ae]r|t[iu]r?)?|g[iu][mz])|m[ae]s[iu]n(?:l[ae]r)?|m[ae]y[iu]n(?:[iu]z)?|[ae]bil[iu]r(?:s[ae]|[iu][mz]|m[iu])?|[ln]m[ae]l[iu](?:d[iu]r)?|[ln][ae]d[iu](?:k|m|l[ae]r)|[ln]m[iu]st[iu]r?|[ae]nd[iu](?:k|m|l[ae]r)?|d[ae]y[iu][mz]|(?:l[ae]r|k|r|po|sel)[dt][ae]n|m[iu]s[iu]n(?:[iu]z)?|[iu]r[iu]z|(?<!ye)m[iu]s(?:t[iu](?:k|m|n[iu]z|l[ae]r)|l[ae]r)|[dt][iu]g[iu](?:m[iu]z|n[iu]z|m|n))$/
/** Whether a word can name goods at all. */
export const idle = (w: string) => IDLE.has(w) || VERB.test(w)

/** Endings that say more than one. */
const PLURAL = /l[ae]r|(?:[^s]s|xes)$|(?:kisten|paletten|rollen|fasser|sacke|ballen|stucke|bunde|kolli|colli)$/

const TENS: Record<string, number> = { on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90, zehn: 10, zwanzig: 20, dreisig: 30, dreissig: 30, vierzig: 40, funfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90, ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const ONES: Record<string, number> = {
  bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, bi: 1, ein: 1, eine: 1, einen: 1, einer: 1, einem: 1, eins: 1, zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, a: 1, an: 1, tek: 1,
}
const TEENS: Record<string, number> = { elf: 11, zwolf: 12, dreizehn: 13, vierzehn: 14, funfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, dozen: 12, dutzend: 12, duzine: 12 }
const DOZEN = /^(?:dozens?|dutzend|duzine)$/
const MORE: Record<string, number> = { yuz: 100, bin: 1000, hundred: 100, thousand: 1000, hundert: 100, tausend: 1000 }
interface Numeral { ones?: number; tens?: number; teens?: number; more?: number; half?: boolean; ending?: string }
const has = (list: Record<string, number>, t: string) => Object.hasOwn(list, t)
const plain = (t: string, ending?: string): Numeral | null =>
  has(ONES, t) ? { ones: ONES[t], ending } : has(TENS, t) ? { tens: TENS[t], ending } : has(TEENS, t) ? { teens: TEENS[t], ending } : has(MORE, t) ? { more: MORE[t], ending } : /^(bucuk|half|halbe|yarim)$/.test(t) ? { half: true, ending } : null
const DIGITS = 'bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz', DECADES = 'on|yirmi|otuz|kirk|elli|altmis|yetmis|seksen|doksan'
const JOINED = new RegExp(`^(${DECADES})(${DIGITS})$`), HUNDREDS = /^(iki|uc|dort|bes|alti|yedi|sekiz|dokuz|zwei|drei|vier|funf|sechs|sieben|acht|neun|ein)(yuz|bin|hundert|tausend)$/
const UND = /^(ein|zwei|drei|vier|funf|sechs|sieben|acht|neun)und(zwanzig|dreis+ig|vierzig|funfzig|sechzig|siebzig|achtzig|neunzig)$/
const BENT = new RegExp(`^(${DIGITS}|dord|${DECADES}|yuz|bin|bucug|bucuk|(?:${DIGITS})yuz)(y?[ae]|(?:[sn])?[ae]r|s?[iu]n?(?:[iu]n)?|s?[iu]nd[ae]n?|l[iu]k?)$`)
const EACH = /(?:birer|ikiser|ucer|dorder|beser|altisar|yediser|sekizer|dokuzar|onar|yirmiser|otuzar|kirkar|elliser|altmisar|yetmiser|seksener|doksanar|yuzer|biner|bucukar)$/
/** A word for a number, with what a Turkish ending adds to it. */
export function numeral(w: string): Numeral | null {
  const own = plain(w)
  if (own) return own
  // "on iki" is often written as one word, and German always does.
  const two = JOINED.exec(w), und = two ? null : UND.exec(w), many = two || und ? null : HUNDREDS.exec(w)
  if (two) return { teens: TENS[two[1]] + ONES[two[2]] }
  if (und) return { teens: ONES[und[1]] + TENS[und[2]] }
  if (many) return { teens: ONES[many[1]] * MORE[many[2]] }
  if (w === 'anderthalb' || w === 'eineinhalb') return { teens: 1.5 }
  const bent = BENT.exec(w)
  // "onun", "ona": of it, to it. "uçar" and "besser" only look like "üçer" and "beşer".
  if (!bent || /^(onun?|ona|yuzun?|bin[ie]|binin|binsin|elle)$/.test(w) || (/[ae]r$/.test(w) && !EACH.test(w))) return null
  const e = bent[2], ending = /r$/.test(e) ? 'er' : /^y?[ae]$/.test(e) ? 'e' : e[0] === 'l' ? 'li' : 'i', root = bent[1].replace('dord', 'dort').replace('bucug', 'bucuk'), base = plain(root) ?? numeral(root)
  return base && { ...base, ending }
}

const known = new Map<string, Rule[]>()
/** All that a word may be. */
function look(w: string): Rule[] {
  let all = known.get(w)
  if (!all) {
    all = RULES.filter(r => r[1].test(w))
    if (known.size < 20000) known.set(w, all)
  }
  return all
}

const MONTH = '(?:ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik|january?|february?|march|april|may|june?|july?|august|september|october|november|december|jan|feb|apr|aug|sept?|oct|nov|dec|januar|februar|marz|mai|juni|juli|oktober|dezember|dez|okt)'
/** What makes a number one of goods. */
const GOODS = '\\s*(?:x|\\*|(?:mm|cm|mt?|metre|kgs?|kilo\\w*|t|ton\\w*|lbs?|pal\\w*|plts?|koli\\w*|kolli|ctns?|cartons?|cases?|crates?|box(?:es)?|adet|tane|sandik|kasa|varil|kutu|cuval|torba|paket|parca|bidon|rulo|balya|rolls?|drums?|bags?|pcs|pieces?|kisten?|kartons?|sacke?|fasser|stk|stuck|ea|each|skids?|wooden)\\b)'
/** The pattern without line breaks among its blanks. */
function inLine(r: RegExp): RegExp {
  let listed = false
  return new RegExp(r.source.replace(/\\.|[[\]]/g, c => { if (c === '[' || c === ']') listed = c === '['; return c !== '\\s' ? c : listed ? ' \\t' : '[ \\t]' }), 'y')
}
/** What is said in figures but not about goods: dates, times, telephones, addresses, prices. */
const NOISE: RegExp[] = ([
  /(?:https?:\/\/|www\.)\S+|[\w.+-]{1,64}@[\w-]{1,64}\.[\w.-]{1,64}/y,
  // Dates: 28.12.2026, 28/12, 5 Ocak, Jan 5th, the 8th, KW 2
  /(?:20\d\d-(?:0\d|1[0-2])-[0-3]\d|(?:0?[1-9]|[12]\d|3[01])([./-])(?:0?[1-9]|1[0-2])\1(?:20)?[2-4]\d|(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])\/20[2-4]\d)(?![\d.,]*\d)(?:'\w+)?/y,
  new RegExp(`(?:0?[1-9]|[12]\\d|3[01])(?:\\s*-\\s*(?:0?[1-9]|[12]\\d|3[01]))?(?:\\.|st\\b|nd\\b|rd\\b|th\\b)?(?:\\s+of\\b)?\\s*${MONTH}\\b(?:'\\w+)?(?:\\s+20[2-4]\\d)?|${MONTH}\\s+(?:0?[1-9]|[12]\\d|3[01])(?!\\d)(?:st|nd|rd|th)?(?![.,]\\d|${GOODS})(?:,?\\s+20[2-4]\\d)?`, 'y'),
  new RegExp(`(?:kw|week|hafta)\\s*\\d{1,2}\\b(?!${GOODS})|\\d{1,2}\\.\\s*hafta\\w*|(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)\\b|ayin\\s+\\d{1,2}(?:'?\\w+)?`, 'y'),
  /(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])\.(?!\d)/y,
  new RegExp(`20[2-4]\\d\\b(?!${GOODS})`, 'y'),
  // Times: 14:30, saat 10'da, 2 pm, 7-15 Uhr
  /(?:saat\w*|between|zwischen|von|from)\s+(?:[01]?\d|2[0-4])[:.][0-5]\d\s*(?:-|ile|and|und|bis|to)\s*(?:[01]?\d|2[0-4])[:.][0-5]\d(?!\d)/y,
  new RegExp(`(?:saat\\w*|um|at)\\s+\\d{1,2}(?:[:.]\\d\\d)?(?!\\d|[.,]\\d)(?:'?[dt][ae]n?\\b|\\s*(?:uhr|am|pm|h)\\b)?(?!${GOODS})`, 'y'),
  /(?:[01]?\d|2[0-4])[:.][0-5]\d\s*(?:-\s*(?:[01]?\d|2[0-4])[:.][0-5]\d\s*)?(?:uhr|am|pm|h)\b|(?:[01]?\d|2[0-4]):[0-5]\d(?::[0-5]\d)?(?:\s*-\s*(?:[01]?\d|2[0-4]):[0-5]\d)?(?:'?[dt][ae]n?\b)?(?!\d)|\d{1,2}\s*(?:-|bis|to|und)\s*\d{1,2}\s*(?:uhr|am|pm)\b|\d{1,2}\s*(?:uhr|am|pm)\b|(?:[01]?\d|2[0-4])'?[dt][ae]n?\b/y,
  // "before 12.", "nach 14 Uhr"
  /(?<!\d\s{0,3})(?:before|after|until|till|vor|nach|bis|ab|gegen)\s+(?:[01]?\d|2[0-4])(?![.,]?\d)(?=\s*(?:[.,;!?)]|\n|$))/y,
  // Money
  /(?:[€$£₺]|(?:eur|usd|gbp|chf|tl|try)\b)\s*\d[\d.,]*(?:\s*(?:bin|k|mio)\b)?(?:\s*\+\s*(?:kdv|vat|mwst))?(?:\s*\/\s*\w+)?/y,
  /(?<!pal\w{0,8}\s{0,2}:\s{0,3})\d[\d.,]*\s?(?:(?:bin|k|mio)\s+)?(?:[€$£₺](?!\s?\d)|(?:eur|euro)\b(?!-?\s*(?:pal(?!et\w*\s+bas\w*\b(?!\s*\d))|plt|norm|tip|size|skid))(?=\s*(?:$|[\n,.;:)/+]|pro|per|je|navlun|fracht|freight|kdv|plus|zzgl|all|pal\w*\s+bas\w*\b(?!\s*\d)))|(?:usd|dolar\w*|dollars?|tl|try|gbp|chf|lira\w*|kurus|cent)\b)(?:'\w+)?(?:\s*\/\s*\w+)?/y,
  // Telephones: at least ten figures, beginning with + or 0 or an area code in brackets
  /(?:\+|00|0|\(\d)(?:[\s()/.-]{0,2}\d){9,14}(?!\d)|\(\d{3}\)\s?\d{3}[- ]\d{4}|0\d{3,4}[ /-]\d{3,8}(?:[ -]\d{2,4}){0,3}(?!\d|\s*(?:x|\*|kg|cm|mm))/y,
  // Containers: 1x40 HC, 2 x 20' DC
  /(?:\d{1,2}\s*x\s*)?(?:20|40|45)\s*(?:'|ft\b|feet\b)?\s*(?:hc|hq|dc|dv|gp|ot|fr|rf|std|reefer|high ?cube|open top|flat rack|dry)\b/y,
  // Percent, degrees and accounts
  /%\s*\d[\d.,]*|\d[\d.,]*\s*%/y,
  new RegExp(`(?<=[\\s(])-\\d{1,2}(?!\\d|[.,]\\d|${GOODS})(?=[\\s,.;)]|$)`, 'y'),
  /[a-z]{2}\d\d(?:\s?\d{4}){3,7}(?:\s?\d{1,3})?/y,
  /[+-]?\s?\d[\d.,]*\s*°\s*[cf]?\b|(?<=[\s(])[+-]\d{1,2}(?=\s*(?:c|derece\w*|grad)\b)\s*(?:c|derece\w*|grad)\b/y,
  // Houses: "1450 W Fulton St", "Speicherstraße 6"
  new RegExp(`\\d{1,5}(?!${GOODS})\\s+(?:[nsew]\\.?\\s+)?(?:[a-z]{2,20}\\s+){1,3}(?:st|ave|avenue|street|rd|road|blvd|dr|ln|hwy|highway|pkwy|parkway)\\b(?=\\.?\\s*(?:[,;\\n]|$))`, 'y'),
  /[a-z]{3,20}(?:strasse|str\.|gasse|allee|platz|damm|ufer)\s+\d{1,4}\s?[a-z]?\b(?!\s*(?:x|\*|mm|cm|kg))/y,
  // Numbers of pages, documents and materials
  /(?:seite|sayfa|page|blatt|sheet)\s*\d{1,3}\s*(?:\/|von|of)\s*\d{1,3}(?!\d)/y,
  /(?:tel|telefon|gsm|cep|fax|faks|phone|mobil|mobile|mob)\b[.:\s]*\+?\d[\d\s()/.-]{5,}\d/y,
  /(?:un|gtip|hs|hs code|iban|vkn|mersis|po|p\.?o\.?|inv|ref|zip|plz|posta kodu|adr|iso|din|astm|ispm)\s*(?:no|nr|code|kodu)?\s*[.:#]*\s*(?:[a-z]{0,3}\s?-?\d{4,}(?!\d)[\w./-]*(?:\s\d{2,4}(?!\d|\s*(?:x|\*|mm|cm)))*|#\s*\d+)(?!\s*(?:x|\*|mm|cm|kg))/y,
  new RegExp(`(?:siparis|fatura|irsaliye|order|invoice|bestellung|auftrag|lieferschein|rechnung|teklif|proforma|konsimento|kunden|ladeliste|packliste|packing list|ceki listesi|vergi|stock|stok|parti|lot|seal|muhur|referans|dosya)\\w*\\s*(?:no|nr|number|nummer|numara\\w*|kodu|code|#)?\\s*[.:#]*\\s*(?:[a-z]{1,4}[-/]\\d[\\w./-]*|\\d{4,}(?!\\d|${GOODS})[\\w/-]*)`, 'y'),
  // Postcodes: IP11 3QA
  /[a-z]{1,2}\d[a-z\d]?\s\d(?!mm|cm|kg|lt|ft|in|pc|ad|st|pl)[a-z]{2}(?![a-z\d])/y,
  new RegExp(`(?:no|nr|kapi|daire|gate|dock|door|tor|rampe|rampa|ramp|peron|halle|tour|route|sefer|trip|schicht|vardiya|shift|koridor|aisle|gang)\\s?[.:]?\\s*\\d+(?!\\d|[.,]\\d|${GOODS})(?:[/-]\\w+)*(?:\\s*[a-z]?\\s*(?:d|k|kat|daire|blok)\\s*[.:]\\s*\\d+)?`, 'y'),
  /\d+\.?\s*(?:sokak|sok|sk|cadde\w*|cad|cd|mahalle\w*|mah|osb|etap|blok|street|str|road|organize|nolu|numarali|km)\b\.?|(?:sokak|sok|cadde\w*|cad|street|road|strasse|str)\.?\s+(?:no\.?)?\s*\d+/y,
  /\d[\d./-]{0,20}\s*(?:sayili|nolu|numarali|no'?lu)\b/y,
  // What a floor bears and a lorry carries: "500 kg/m²", "Nutzlast mind. 5 t", "12-Tonner", "24 ton kapasiteli"
  /\d[\d.,]*\s?(?:kgs?|t|to|ton\w*|kn)\s?(?:\/|per|pro|je)\s?(?:m2|qm|sqm|m3|cbm|metrekare|metrekup|square met\w+)\b/y,
  /(?:nutzlast|zuladung|tragkraft|tragfahigkeit|payload|capacity|kapasite(?:si)?|istiap haddi|hubkraft|lifting capacity|kaldirma kapasitesi)\s*[:=]?\s*(?:(?:mindestens|mind|min|max|maks|en az|en fazla|bis zu|bis|up to|at least|ca|von|of|is|ist)\.?\s*){0,2}\d[\d.,]*\s*(?:kgs?|t|to|ton\w*)\b/y,
  /\d[\d.,]*\s*(?:kgs?|t|to|ton)\s+(?:nutzlast|zuladung|payload|kapasite\w*|istiap\w*|capacity|tasima kapasite\w*|tragkraft)\b/y,
  /\d{1,2}(?:[.,]\d)?\s?-?\s?(?:tonn?er|tonner)\b|\d{1,2}(?:[.,]\d)?\s?tonluk\s+(?:kamyon\w*|arac\w*|tir\w*|lowbed|vinc\w*|forklift\w*)\b/y,
  // "3 men + tail lift", "Laderaum mind. 6,20 x 2,45 x 2,40 m", "en az 6 spanzet getirin"
  /\d{1,2}\s*(?:men|man|people|persons?|workers?|drivers?|porters?|helpers?|mann|leute|personen|fahrer|helfer|kisi(?!lik)\w*|adam\w*|hamal\w*|isci\w*|sofor\w*|surucu\w*)\b/y,
  /(?:laderaum|ladeflache|ladelange|loading (?:space|area|bed)|load (?:space|area|bed)|cargo (?:space|area|hold)|yukleme alani|(?:kasa|dorse|arac) ici|(?:dorse|arac|kamyon|tir)\w* (?:kasa\w* )?olcu\w*|ic olcu\w*)\s*[:=]?\s*(?:(?:mindestens|mind|minimum|min|en az|at least|ca)\.?\s*)?\d[\d.,]*\s*(?:m|cm|mm|mt)?\s*[x*]\s*\d[\d.,]*\s*(?:m|cm|mm|mt)?(?:\s*[x*]\s*\d[\d.,]*\s*(?:m|cm|mm|mt)?)?(?![\w.,]*\d)/y,
  // "max 2 drops", "3 adrese dağıtım"
  /\d{1,2}\s*(?:drops?|drop-?offs?|stops?|stopps?|deliver(?:y|ies)|(?:ab|be|ent)?ladestellen?|nokta\w*|adres\w*|durak\w*|teslimat\w*|indirme\w*|bosaltma\w*|ugrama\w*)\b/y,
  /\d{1,3}\s*(?:(?:adet|tane|stk|stuck|pcs)\.?\s*)?(?:spanzet\w*|gergi\w*|kayis\w*|zurrgurte?n?|spanngurte?n?|ratchet straps?|lashing straps?|straps?|antirutschmatten?|kaydirmaz\w*|kantenschutz\w*|kantenschoner|kose koruyucu\w*|edge protectors?|corner protectors?)\b(?=[^\n]{0,40}\b(?:getir\w*|olsun|olmali\w*|lazim|gerek\w*|sart|mitbring\w*|mitzubringen|benotig\w*|erforderlich|notwendig|bring|needed|need|required?|necessary|please|bitte|lutfen)\b)/y,
  /\d{2,3}\s?x\s?\d{2,3}\s?'?\s?l[iu]k\b(?!\s*(?:euro?\s*)?(?:pal|plt|koli|kutu|kasa|sandik|karton|carton|box))/y,
  // "118 ada 4 parsel", "2009 model", "EORI GB 4471 09"
  /\d+\s*(?:ada|parsel|pafta)\b(?:\s*[,/]?\s*\d+\s*(?:parsel|ada))?/y,
  /(?:19|20)\d\d\s*(?:model\w*|yapimi|uretim\w*|built|baujahr)\b|(?:model(?: yili)?|baujahr|bj|uretim yili|year of (?:manufacture|construction)|year)\s*[:.]?\s*(?:19|20)\d\d(?!\d)/y,
  /(?:eori|vat|ust-?id(?:nr)?|tckn|steuernummer)\s*(?:no|nr)?\s*[.:]?\s*[a-z]{0,2}\s?\d(?:[\s\d]{4,16}\d)?(?!\d)/y,
  // "3. kattan", "2. Stock"
  /\d{1,2}\.\s*(?:kat(?:t?[ae]n?|[iu]n?|[iu]nd[ae]n?|[iu]n[ae])?|stock|etage|og|obergeschoss)\b/y,
  /#\s?\d+/y,
] as RegExp[]).map(inLine)

const ABBREVIATED = /(?:t\.?\s?)?([gn])\s?[./]\s?w\.?(?:t\.?)?(?![a-z\d])/y, NUMBER = /\d{1,3}(?:'\d{3})+(?![\d'])(?:[.,]\d+)?|\d+(?:[.,]\d+)*/y, LETTERS = /[a-zø]+(?:'[a-z]+)*/y, CODE = /[a-z]+(?:[-./]?\d\w*(?:[-./x+]\w+)*)/y, TAIL = /[-./]?[a-z]\w*(?:[-./]\w+)*/y
/** Date, time and sender in front of a message copied from a chat. */
const STAMP = /^[ \t]*(?:\[[\d.:/, \t]{4,24}(?:[ap]m)?\][ \t]*|\d{1,2}[./]\d{1,2}[./]\d{2,4},?[ \t]+\d{1,2}:\d{2}(?::\d{2})?(?:[ \t]*[ap]m)?[ \t]*-[ \t]*)(?:~[ \t]*)?[^:|\d\n]{1,40}:[ \t]+/
/** The sign or number in front of a line of a list. */
const BULLET = /^[ \t]*(?:[-*•>~§\uf000-\uf0ff]+(?=[ \t]*\S)|\+(?=[ \t]+\S)|o(?=\t)|\(?\d{1,2}(?:\)|[.-](?=[ \t])|\.(?=(?:sandik|kasa|palet|koli|kap|parca|kalem|kutu|paket|varil|makin[ae]|urun)\b))|[a-z]\)|#\d+(?=[ \t]))[ \t]*/

/** Cuts a text into its words. */
export function wordsOf(raw: string): Word[] {
  const s = flat(raw), out: Word[] = []
  let at = 0
  const put = (is: string, end: number, more: Partial<Word> = {}) => {
    const last = out[out.length - 1]
    out.push({ is, raw: raw.slice(at, end), text: s.slice(at, end), at, end, glued: !!last && last.end === at && last.is !== '\n', ...more })
    at = end
  }
  const begins = () => {
    const stamp = STAMP.exec(s.slice(at, at + 90))
    if (stamp) put('•', at + stamp[0].length, { unit: 'stamp' })
    const b = BULLET.exec(s.slice(at, at + 14))
    if (b) put(b[0].includes('>') ? '>' : '•', at + b[0].length, /\d/.test(b[0]) ? { n: Number(b[0].replace(/\D/g, '')) } : {})
  }
  begins()
  while (at < s.length) {
    const c = s[at]
    if (c === '\n') {
      let end = at, lines = 0
      while (end < s.length && /\s/.test(s[end])) { if (s[end] === '\n') lines++; end++ }
      // The blanks that set a line in belong to it.
      end = end < s.length ? s.lastIndexOf('\n', end - 1) + 1 : end
      put('\n', end, { n: lines })
      begins()
      continue
    }
    // "1250 | KG": the unit has a column of its own.
    if (c === '\t') { if (out[out.length - 1]?.is === 'n' && /^\t(?:kgs?|to?n?s?|gr?|lbs?|mm|cm|mt?|adet|pcs|stk)\.?(?=\t|\n|$)/.test(s.slice(at, at + 9))) at++; else put('\t', at + 1); continue }
    // "900# ea": pounds.
    if (c === '#' && out[out.length - 1]?.is === 'n' && out[out.length - 1].end === at) { put('k', at + 1, { unit: 'lb' }); continue }
    if (/\s/.test(c)) {
      let end = at
      while (s[end] === ' ') end++
      // "900 x   90 x 1700" is one size.
      if (end - at > 2 && out.length && !/^[\nx*]$/.test(out[out.length - 1].text) && !/^[x*]\s*\d/.test(s.slice(end, end + 9)) && end < s.length && s[end] !== '\n') put('\t', end)
      else at = Math.max(end, at + 1)
      continue
    }
    const before = out[out.length - 1], glued = !!before && before.end === at
    if (!(glued && /[nwdu]/.test(before.is))) {
      let hit = 0
      for (const r of NOISE) { r.lastIndex = at; const m = r.exec(s); if (m && m[0].length > hit) hit = m[0].length }
      if (!hit) hit = proper()
      if (hit) { put('z', at + hit); continue }
    }
    if (c >= '0' && c <= '9') {
      NUMBER.lastIndex = at
      const n = NUMBER.exec(s)![0]
      // "4'340" is Swiss for 4.340.
      put('n', at + n.length, n.includes("'") ? { text: n.replace(/'/g, '') } : {})
      continue
    }
    if ((c >= 'a' && c <= 'z') || c === 'ø') { letters(glued ? before : undefined); continue }
    // "Fırın ....... 35 adet", "Ocak .. 50 adet": dots that lead to the next field.
    if (c === '.' && s[at + 1] === '.') {
      let end = at + 2
      while (s[end] === '.') end++
      if (end - at > 3 || (/\s/.test(s[at - 1] ?? 'x') && /^ +\d/.test(s.slice(end, end + 9)))) { put('\t', end); continue }
    }
    // An exclamation mark ends a sentence; the class of that sign is for "pardon".
    put(c === '!' ? '.' : c, at + 1)
  }
  return cubed(settled(out, raw))

  /** Figures that only the capital letters beside them tell from goods: the code of a town, a number plate
   *  and the number of a house in front of its street. */
  function proper(): number {
    if (s[at] < '0' || s[at] > '9') return 0
    const here = s.slice(at, at + 70), upper = (i: number) => /\p{Lu}/u.test(raw[at + i] ?? '')
    // "50667 Köln", "34947 Tuzla/İstanbul"
    const town = /^\d{5}[ \t]+([a-z]{3,})(?=(?:[ \t]+[a-z]+)?[ \t]*(?:[\n,/(.;]|$))/.exec(here)
    if (town && upper(town[0].length - town[1].length) && !look(town[1]).length) return 5
    // "Çekici 59 TR 884, dorse 59 DRS 12"
    const plate = /^((?:0[1-9]|[1-7]\d|8[01])\s?)([a-z]{1,3})\s?\d{2,5}(?![\d*]|[.,]\d|\s?(?:x|cm|mm|mt?|kgs?|ah|v|kw|lt|l|gr|g|adet|pal\w*|koli)\b)/.exec(here)
    if (plate && [...plate[2]].every((_, k) => upper(plate[1].length + k)) && !look(plate[2]).length && plate[2] !== 'x') {
      const front = s.slice(Math.max(0, at - 50), at), rest = s.slice(at + plate[0].length, at + plate[0].length + 3)
      if (/\b(?:cekici|dorse|plaka\w*|arac\w*|tir|kamyon\w*|sofor\w*|surucu\w*|truck|trailer|lorry|reg|plates?)\b[^\n]*$/.test(front) || (/(?:^|[,;:\n(/|-])\s*$/.test(front) && /^\s*(?:$|[,;\n)/|.-])/.test(rest)) || /^\s*(?:geldi|gelecek|gelir|gelmis|geliyor|yolda|kapida|cikti|cikis|rampa|yanast|bekliyor|is here|has arrived|arrived|ist da|ist hier|steht)/.test(s.slice(at + plate[0].length, at + plate[0].length + 16))) return plate[0].length
    }
    // "66 Borough High Street"
    const street = /^(\d{1,4}[a-z]?(?:\s?-\s?\d{1,4})?\s+)((?:[a-z][a-z'.-]+\s+){1,3})(?:street|st|road|rd|lane|ln|avenue|ave|drive|close|court|square|terrace|gardens|hill|boulevard|blvd|crescent|highway|wharf|quay|way|park|place|yard|mews|row)\b/.exec(here)
    if (street && !/\n/.test(street[0])) {
      const names = [...street[2].matchAll(/[a-z][a-z'.-]*/g)]
      if (names.every(m => upper(street[1].length + m.index) && !look(m[0]).some(r => r[0] === 'p'))) return street[0].length
    }
    return 0
  }

  function letters(before?: Word) {
    // "G.W.", "N/W"
    ABBREVIATED.lastIndex = LETTERS.lastIndex = at
    const short = ABBREVIATED.exec(s)
    if (short) { put(short[1] === 'g' ? 'g' : 't', at + short[0].length); return }
    let w = LETTERS.exec(s)![0]
    if (w[0] === 'ø') w = 'ø'
    const after = s[at + w.length] ?? '', apart = before?.is === "'" && out[out.length - 2]?.is === 'n' && out[out.length - 2].end === before.at
    if (before?.is === 'n' || apart) {
      // "120x80", "120cmx80", "1m80"
      const sign = /^(mm|cm|m|mt|in)?x(?=(?:[hlwbdeyug]|yuk|boy|en)?$)/.exec(w)
      if (sign && (w === 'x' || /^[\s.:=]*[\dø(hlwbdeyup]/.test(s.slice(at + w.length, at + w.length + 9)))) {
        if (sign[1]) put('u', at + sign[1].length, { unit: sign[1] === 'mt' ? 'm' : sign[1] })
        put('x', at + 1)
        return
      }
      // "18er kg", "100e 120", "3'ü 100x120x150", "6'lı"
      const e = /^(?:([sn]?[ae]r)|(y?[ae])|(s?[iu]n?|n[iu]n|[iu]n[iu]n|s[iu]n[iu]n)|(l[iu](?:k|[gk]\w*)?))$/.exec(w)
      if (e && !(w === 'e' && /^\s*[x)]/.test(s.slice(at + 1, at + 9))) && !(w === 'in' && !apart)) {
        const kind = e[1] ? 'er' : e[2] ? 'e' : e[3] ? 'i' : 'li'
        if (apart) out.pop()
        if (kind === 'li') { joined(at + w.length); return }
        put(kind === 'er' ? 'e' : kind === 'e' ? 'x' : kind === 'i' ? 'f' : '_', at + w.length, { ending: kind })
        return
      }
      if (apart && w === 's') { out.pop(); joined(at + 1); return }
      if (/^[dt][ae]n?$/.test(w) || apart) { if (apart) out.pop(); put('_', at + w.length); return }
      // "6plt" and "120cm" are known; "3M" and "220V" are names.
      if (!look(w).length && !numeral(w)) { TAIL.lastIndex = at; put('d', at + (TAIL.exec(s)?.[0].length ?? w.length)); return }
      if (w === 'm' && /[23]/.test(after) && !/\d/.test(s[at + 2] ?? '')) { put('y', at + 2); return }
    } else if (/\d/.test(after) || (/[-./]/.test(after) && /\d/.test(s[at + w.length + 1] ?? ''))) {
      // "KT-118", "DN25", "M8x40", but "h145", "kg12", "x3"
      if (!(w === 'x' || w === 'n' || w === 'ø' || look(w).some(r => (r[0] === 'a' && !/^[tdg]$/.test(w)) || (w.length > 2 && r[0] !== 'p')))) {
        CODE.lastIndex = at
        const m = CODE.exec(s)
        if (m) { put('d', at + m[0].length); return }
      }
    }
    // "20 lik boru": the same with a blank between them.
    if (/^l[iu]k?$/.test(w) && out[out.length - 1]?.is === 'n') { joined(at + w.length); return }
    put('w', at + w.length)
  }
  /** The figure before and what is glued to it, as one word of a name. */
  function joined(end: number) { const n = out.pop()!; at = n.at; put('d', end) }
}

/** Turkish words that make "on" a ten, and "bin" a thousand; both are little words of the other languages. */
const COUNTED = new RegExp(`^(?:${DIGITS}|yuz|tane|adet|palet\\w*|koli\\w*|kutu\\w*|sandik|kasa|cuval|varil|paket|parca|rulo|bidon|balya|top|ton\\w*|kg|kilo\\w*|metre\\w*|santim\\w*|bucuk|bin)$`)
/** How many figures there are among words. Small ones say less, for many of them count something else. */
export const figures = (words: Word[]) => words.reduce((n, w, i) => n + (w.is === 'n' && !w.wrong && /\d/.test(w.text) ? (words[i + 1]?.is === 'y' ? 0.3 : w.text.length < 2 ? 0.4 : 1) : 0), 0)

const ARTICLE = /^(?:a|an|one|biri?|bi|tek|eins?|eine[nrms]?)$/
export const article = (w: Word) => w.is === 'n' && ARTICLE.test(w.text)

const CUBE = /^(?:kup|kubik|cubes?|cubic|cubical|wurfel\w*)$/, EDGE = /^(?:kenar\w*|kante\w*|edges?|sides?)$/, LITRES = /^(?:l|lt|ltr|litre\w*|liter\w*|ml|cl|gal\w*)$/
/** What figures mean that stand for others: one edge of a cube for three, "6 x 1000 L IBC" for six of
 *  them, "1,20 x 80" for metres beside centimetres, and a pallet of 15 cm under goods of 150. */
function cubed(words: Word[]): Word[] {
  const at = (i: number): Word | undefined => words[i], n = (i: number) => at(i)?.is === 'n', idle = (i: number) => { if (at(i)) at(i)!.is = '_' }
  const value = (w: Word) => w.n ?? Number(w.text.replace(',', '.'))
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    // "30'ar 30'ar": in thirties, which does not say how many there are.
    if (n(i) && n(i + 2) && at(i + 1)!.ending === 'er' && at(i + 3)?.ending === 'er' && value(w) === value(words[i + 2])) { for (let k = i; k < i + 4; k++) idle(k); continue }
    if (n(i) && at(i + 1)?.is === 'x' && n(i + 2) && /^[ay]$/.test(at(i + 3)?.is ?? '') && LITRES.test(at(i + 3)!.text) && (at(i + 4)?.is === 'p' || at(i + 5)?.is === 'p')) { idle(i + 1); idle(i + 2); idle(i + 3); continue }
    // Three sides and no unit: one of them in metres.
    if (n(i) && at(i - 1)?.is !== 'x' && at(i + 1)?.is === 'x' && n(i + 2)) {
      const own = [i, i + 2, ...(at(i + 3)?.is === 'x' && n(i + 4) ? [i + 4] : [])], end = own[own.length - 1]
      const sides = own.map(k => value(words[k])), small = own.filter((k, j) => /^\d[.,]\d{1,2}$/.test(words[k].text) && sides[j] >= 0.3)
      if (small.length && small.length < own.length && !/^[ux]$/.test(at(end + 1)?.is ?? '') && own.every((k, j) => small.includes(k) || (sides[j] >= 20 && sides[j] < 300))) for (const k of small) { words[k].n = Math.round(value(words[k]) * 1000) / 10; words[k].text = String(words[k].n) }
    }
    // "E: 100 B: 120 Y: 200": en, boy, yükseklik.
    if (w.is === 'a' && w.text === 'b' && words.slice(Math.max(0, i - 8), i + 9).some(x => x.is === 'a' && /^en?$/.test(x.text))) w.axis = 'length'
    if (w.is === 'a' && w.axis === 'height') {
      // "Mal yüksekliği 150, palet de 15 santim"
      const h = n(i + 1) ? i + 1 : at(i + 1)?.is === ':' && n(i + 2) ? i + 2 : -1
      if (h < 0) continue
      let k = h + (at(h + 1)?.is === 'u' ? 2 : 1)
      while (k < h + 5 && /^[,.;+i_]$/.test(at(k)?.is ?? '')) k++
      if (at(k)?.is !== 'p' || (at(k)!.pack?.level ?? 0) < 2) continue
      const base = k
      k++
      while (k < base + 4 && /^[:=_a]$/.test(at(k)?.is ?? '')) k++
      const cm = (j: number) => value(words[j]) * (at(j + 1)?.unit === 'mm' ? 0.1 : at(j + 1)?.unit === 'm' ? 100 : 1)
      if (!n(k) || at(k + 1)?.is !== 'u' || at(k + 2)?.is === 'x' || !(cm(k) >= 10 && cm(k) <= 25) || cm(h) < 30) continue
      const unit = at(h + 1)?.unit, scale = unit === 'mm' ? 10 : unit === 'm' ? 0.01 : 1
      words[h].n = Number((value(words[h]) + cm(k) * scale).toFixed(3)); words[h].text = String(words[h].n)
      for (let j = base; j <= k + 1; j++) idle(j)
    }
    if (!CUBE.test(w.text) || !/^[w_d]$/.test(w.is)) continue
    let from = i, to = i
    while (from > 0 && i - from < 40 && !/^[\n.]$/.test(words[from - 1].is)) from--
    while (to < words.length - 1 && to - i < 40 && !/^[\n.]$/.test(words[to + 1].is)) to++
    if (words.slice(from, to + 1).some(x => x.is === 'x')) continue
    for (let k = from; k <= to; k++) {
      const edge = [k - 1, k - 2, k - 3].find(j => j >= from && EDGE.test(words[j].text)), side = at(k + 1)?.is === 'u'
      if (!n(k) || !(edge !== undefined || (side && (k + 2 === i || k - 1 === i)))) continue
      const own = words.slice(k, k + (side ? 2 : 1)), sign: Word = { ...own[own.length - 1], is: 'x', raw: '', text: 'x', unit: undefined }
      if (edge !== undefined) for (let j = edge; j < k; j++) idle(j)
      if (edge !== undefined && at(edge - 1)?.is === 'e') idle(edge - 1)
      w.is = '_'
      words.splice(k, own.length, ...own, sign, ...own.map(x => ({ ...x })), { ...sign }, ...own.map(x => ({ ...x })))
      return words
    }
  }
  return words
}

/** Words that are cut short: the dot behind them ends no sentence. */
const ABBREVIATION = /^(?:ca|circa|yak|yakl|max|maks|min|yuk|yuks|gen|uz|der|n|nr|no|pal|plt|plts|st|stk|stck|ad|adt|krt|kart|ctn|ctns|pcs|pkg|pkgs|top|topl|tot|insg|ges|abm|br|brt|gew|ag|agr|agir|inkl|incl|excl|dr|mr|mrs|ms|bzw|h|l|w|b|d|en|boy|cap|dia|qty|wt|ht|hgt|dim|dims|approx|abt|vb|vs|ort|tah|yd|std|sn|dipl|ing|z|u)$/

const COMPOUND = /^(\w+?)(masen?|mas|abmessung(?:en)?|grosen?|hohe|breite|lange|tiefe|durchmesser|anzahl|zahl|menge)$/

/** Decides what every word is, going by those next to it, and joins numbers that are written out:
 *  "yüz yirmi", "iki buçuk", "bir elli" (1.50 m). */
function settled(all: Word[], raw: string): Word[] {
  const out: Word[] = [], english = all.filter(w => /^(?:the|and|we|have|is|are|of|to|for|with|please|need|you)$/.test(w.text)).length > 2
  const german = all.some(w => /^(?:paletten?|kartons?|kisten?|und|hohe|breite|lange|gewicht|brutto|bitte|stuck)$/.test(w.text))
  let last = 0
  const back = (k = 1): Word | undefined => out[out.length - k]
  const isN = (w?: Word) => !!w && (w.is === 'n' || (w.is === 'w' && !/^(a|an|on|bin|half|tek)$/.test(w.text) && !!numeral(w.text)))
  const isX = (w?: Word) => !!w && (w.text === 'x' || w.is === '*')
  const kin = (w: Word | undefined, is: RegExp) => w?.is === 'w' && look(w.text.replace(/'.*$/, '')).some(r => is.test(r[0]))
  /** Whether a figure follows, behind signs and words like "about" or "max.". */
  const figure = (i: number) => { let j = i + 1; while (j < i + 5 && all[j] && (/^[:=.(~]$/.test(all[j].is) || (kin(all[j], /^c$/) && !isN(all[j])) || (all[j].is === 'w' && /^(so|en|is|ist|of|von)$/.test(all[j].text)))) j++; return isN(all[j]) }
  for (let i = 0; i < all.length; i++) {
    const w = all[i], prev = back(), next = all[i + 1]
    if (w.is === "'" || w.is === '"') {
      // 6' x 4' x 5', 24" x 18"; anywhere else a quotation mark.
      if (prev?.is === 'n' && w.glued) {
        // 55" TV
        if (w.is === '"' && next?.is === 'w' && next.text !== 'x' && !look(next.text).length && !IDLE.has(next.text)) { prev.is = 'd'; prev.raw += w.raw; prev.text += w.text; prev.end = w.end; continue }
        const two = w.is === "'" && next?.is === "'" && next.glued
        // 3'6" x 2'
        if (w.is === "'" && next?.is === 'n' && next.glued && /^\d{1,2}$/.test(next.text) && all[i + 2]?.is === '"' && /^\d+$/.test(prev.text)) { prev.n = Number(prev.text) + Number(next.text) / 12; prev.end = next.end; out.push({ ...w, is: 'u', unit: 'ft', at: all[i + 2].at, end: all[i + 2].end }); i += 2; continue }
        out.push({ ...w, is: 'u', unit: w.is === '"' || two ? 'in' : 'ft' })
        if (two) i++
      }
      continue
    }
    if (w.is === '@') { out.push(isN(next) ? { ...w, is: 'e' } : w); continue }
    if (w.is === '*') { out.push(prev && /[nuax)]/.test(prev.is) && next && (isN(next) || next.is === '(') ? { ...w, is: 'x' } : { ...w, is: '•', unit: 'star' }); continue }
    if (w.is === '.' && w.glued && prev && ABBREVIATION.test(prev.text) && next && next.is !== '\n' && !(prev.is === 'p' && isN(next) && !kin(all[i + 2], /./) && all[i + 2]?.is !== 'x')) { prev.end = w.end; continue }
    if (w.is !== 'w') { out.push(w); continue }
    // "Palettenmaß", "Fasshöhe", "Stückzahl": German writes a thing and what is said of it as one word.
    const two = COMPOUND.exec(w.text), pack = two && !/^(?:pack|stuck)$/.test(two[1]) ? look(two[1]).find(r => r[0] === 'p') : undefined
    if (two && (pack || /^(?:stuck|einzel|ausen|verpackungs?|pack|waren|rohr|platten|stangen|bund)$/.test(two[1]))) {
      const cut = w.at + two[1].length, says: Word = { ...w, raw: raw.slice(cut, w.end), text: two[2].replace(/^grosen?$/, 'mase').replace(/^zahl$/, 'anzahl'), at: cut, glued: true }
      all.splice(i--, 1, ...(pack?.[2]!.pack!.level ? [{ ...w, raw: raw.slice(w.at, cut), text: two[1], end: cut }] : []), says)
      continue
    }
    // "2 TIR lık yük"
    if (/^l[iu]k$/.test(w.text) && prev?.is === 'v') { prev.end = w.end; prev.raw = raw.slice(prev.at, w.end); continue }
    // "Çay 500 g": what the packets on the shelf weigh is part of their name.
    if (/^(?:g|gr|gram|ml|cl|cc)$/.test(w.text) && prev?.is === 'n' && back(2)?.is === 'w' && Number(prev.text) >= 10) { prev.is = 'd'; prev.raw = raw.slice(prev.at, w.end); prev.text += w.text; prev.end = w.end; continue }
    const t = w.text, own = t.replace(/'.*$/, ''), tail = t.slice(own.length + 1), num = numeral(t.replace("'", ''))
    // "Bir de": also. "Half a ton"
    if (/^bir?$/.test(t) && /^d[ae]$/.test(next?.text ?? '') && !(prev && !/[,.;:\n•i]/.test(prev.is) && isN(all[i + 2]))) { out.push({ ...w, raw: raw.slice(w.at, next!.end), text: 'birde', end: next!.end, is: 'i', unit: 'more' }); i++; continue }
    // "A couple of boxes"
    if (t === 'couple' || (t === 'a' && next?.text === 'couple')) { if (t === 'a') i++; if (all[i + 1]?.text === 'of') i++; out.push({ ...w, raw: raw.slice(w.at, all[i].end), text: 'two', end: all[i].end, is: 'n', n: 2 }); continue }
    if (t === 'half' && /^an?$/.test(next?.text ?? '') && kin(all[i + 2], /^[ku]$/)) { out.push({ ...w, is: 'n', n: 0.5, end: next!.end }); i++; continue }
    if (num && !(t === 'a' && (w.raw !== 'a' && w.raw !== 'A' || isN(next) || /^(?:sehpa|frame|tip|sinif|kalite|blok|kapi)/.test(next?.text ?? ''))) && spelled(i, num)) { i = last; continue }
    const [is, more] = classOf(own, tail, i, prev, next)
    out.push({ ...w, ...more, is, ...bent(is, own, tail), ...(is === 'p' && PLURAL.test(own) ? { many: true } : {}) })
    // "altı metreye iki": by two.
    if (is === 'u' && back()!.ending === 'e') out.push({ is: 'x', raw: '', text: '', at: w.end, end: w.end, glued: true, ending: 'e' })
  }
  return out

  function classOf(own: string, tail: string, i: number, prev: Word | undefined, next: Word | undefined): [string, Partial<Word>?] {
    const hits = look(own), as = (is: string): [string, Partial<Word>?] => { const r = hits.find(h => h[0] === is); return r ? [is, r[2]] : ['w'] }
    const nothing: [string] = [idle(own) ? '_' : 'w']
    const n = isN(prev), tight = prev?.end === all[i].at
    // "50 ye 40 a 30": by.
    if (!tail && /^(?:y?[ae])$/.test(own) && /^\d{2,4}$/.test(prev?.text ?? '') && /^\d{2,4}$/.test(next?.text ?? '') && !kin(all[i + 2], /^p$/) && !(english || own === 'a' && kin(all[i + 2], /^k$/) && back(2)?.is !== 'x')) return ['x', { ending: 'e' }]
    /** Right behind a figure or its unit; in front of one; in a row of sides. */
    const behind = n || ((prev?.is === 'u' || prev?.is === ')') && (isN(back(2)) || back(2)?.is === 'a')), before = figure(i) || (next?.is === '(' && kin(all[i + 2], /^u$/) && all[i + 3]?.is === ')'), row = isX(next) || prev?.is === 'x', chain = row || out.slice(-7).some(x => x.is === 'x')
    const boxed = prev?.is === '(' && next?.is === ')'
    // "Darasıyla", "incl. tare": the gross weight.
    if (/^(?:dara\w*|tar[ae])$/.test(own)) return /^dara(?:s[iu]yla|l[iu]$)/.test(own) || /^(?:dahil|inc\w*|inkl\w*)$/.test(next?.text ?? '') || /^(?:inc\w*|inkl\w*|mit|with)$/.test(prev?.text ?? '') ? ['g'] : /^darasiz/.test(own) || /^(?:haric|exc\w*|exkl\w*)$/.test(next?.text ?? '') ? ['t'] : ['r']
    switch (own) {
      case 'x': case 'by': return n || behind || prev?.is === 'a' || (own === 'x' && (isN(next) || kin(next, /^p$/))) ? ['x'] : own === 'x' ? ['w'] : ['_']
      case 'm': case 'mt': case 'ft': case 'mts': case 'sm': case 'inc': case 'foot': return n || (prev?.is === ')' && isN(back(4))) || boxed || prev?.is === 'm' ? as('u') : ['w']
      case 'in': return (n && (tight || !next || /^[x),.\n\t:;*|/-]$/.test(next.is) || isX(next))) || boxed ? as('u') : ['_']
      case 't': case 'to': case 'tn': return n && (own !== 'to' || !next || /^[,.;\n)]$/.test(next.is)) ? as('k') : own === 't' && before ? as('a') : own === 'to' ? ['_'] : ['w']
      // "14 Paletten Reis": rice, and no captain.
      case 'reis': return german || prev?.is === 'p' ? ['w'] : ['_']
      // "Eines wiegt 850 kg, das andere 620"
      case 'eines': case 'eins': return /^(?:wiegt|ist|hat|davon)$/.test(next?.text ?? '') ? ['n', { n: 1 }] : ['_']
      // "200 koli su": water, and no "şu".
      case 'aksam': return /ş/i.test(all[i].raw) || prev?.text !== 'yedek' ? ['_'] : ['w']
      case 'su': return /^s/i.test(all[i].raw) && prev && (/^[pd]$/.test(prev.is) || figure(i)) ? ['w'] : ['_']
      case 'ser': case 'er': case 'ar': case 'sar': return n ? ['e', { ending: 'er' }] : ['w']
      case 'g': return next && /^[:=]$/.test(next.is) && before ? as('a') : n && !chain ? as('k') : before || row || (n && chain) ? as('a') : ['w']
      case 'l': return n && !chain ? as('y') : behind || before || row || boxed ? as('a') : ['w']
      case 'w': case 'b': case 'e': case 'd': case 'u': case 'y': case 'h': return before || row || boxed || (behind && (tight || chain || own === 'h')) || (prev?.is === '(' && isN(back(2))) ? as('a') : ['w']
      case 'en':
        if (behind && !before) return as('a')
        if (next?.is === 'w' && !tail && /^(fazla|cok|az|uzun\w*|buyu\w*|kucu\w*|agir\w*|yuksek\w*|alt\w*|son|yakin|iyi|gec|erken|dusuk)$/.test(next.text)) return /^(fazla|cok|az)$/.test(next.text) ? as('c')[0] === 'c' ? as('c') : ['c'] : ['_']
        return before || row || (next?.is === 'w' && /^(boy|genislik)$/.test(next.text)) || next?.is === '/' ? as('a') : ['_']
      case 'lange': case 'hohe': case 'breite': case 'tiefe': case 'dicke': case 'starke': return behind || before || row || /\p{Lu}/u.test(all[i].raw[0]) ? as('a') : ['_']
      case 'boy': case 'uz': case 'gen': case 'yuk': case 'yuks': case 'len': case 'long': case 'wide': case 'high': case 'tall': case 'deep': case 'thick': case 'breit': case 'lang': case 'tief': case 'hoch': case 'dick': case 'yuksek': case 'ht': return behind || before || row || prev?.is === 'm' || (next?.is === '/' && own !== 'yuk') ? as('a') : ['_']
      case 'fazla': case 'gibi': case 'kadar': case 'just': case 'say': case 'under': case 'over': case 'fast': case 'gut': case 'gute': case 'bis': return ['c']
      case 'top': case 'set': case 'st': case 'ad': case 'pal': case 'tank': case 'pc': case 'can': case 'cans': case 'tin': case 'bag': case 'sack': case 'unite': case 'takim': case 'sets':
        if (own === 'top' && next?.is === '.' && next.glued && isN(all[i + 2])) return ['s']
        // "Tank 150x130x140": the one spoken of before.
        if (out.some(x => x.is === 'p' && x.text.startsWith(own))) return as('p')
        return n || (prev?.is === '_' && !!prev.ending && isN(back(2))) || (own === 'top' && !!tail) || (own === 'bag' && (prev?.is === 'e' || prev?.text === 'big')) || lately(3) ? as('p') : nothing
      case 'kap': return n || before || (next?.is === 'w' && /^(aded|sayi|miktar)/.test(next.text)) ? as('p') : ['w']
      case 'pack': case 'stack': case 'box': case 'case': case 'package':
        return n || before || next?.is === ':' || prev?.is === 'e' || prev?.is === '/' || (next?.is === 'w' && /^(is|sizes?|weights?|dim\w*|no)$/.test(next.text)) || lately(3) ? as('p') : ['w']
      case 'dolu': case 'voll': case 'volle': case 'full': case 'bos': case 'leer': case 'empty':
        // "dolu kasa 620 kg": what a full one weighs.
        for (let j = i + 1; j < Math.min(all.length, i + 5) && !/^[,;.\n]$/.test(all[j].is); j++) if (isN(all[j]) && kin(all[j + 1], /^k$/)) return as(hits.some(h => h[0] === 'g') ? 'g' : 'r')
        return ['_']
      case 'c': case 'v': case 'ay': case 'min': case 'gun': case 'bin': case 'kat': case 'bar': return n ? as('y') : ['w']
      case 'van': return tail ? ['_', { ending: 'place' }] : as('v')
      case 'number': case 'count': case 'sayi': case 'menge': return before ? as('q') : ['_']
      case 'first': case 'second': case 'erste': case 'zweite': return next?.is === 'w' && /^(week|half|time|of|class|woche|mal|halfte)$/.test(next.text) ? ['_'] : as('N')
      case 'together': case 'beraber': case 'birlikte':
        // "paletle beraber", "camlarla birlikte", "together with the pallet": those are part of it.
        return (/^[pw_]$/.test(prev?.is ?? '') && /l[ae]$/.test(prev!.text)) || next?.text === 'with' ? ['_'] : as('s')
      case 'piece': return prev?.text === 'a' ? ['e'] : as('p')
      case 'rest': case 'other': case 'others': case 'andere': return as('o')
      // "tanesi 35 kg" and "12 tanesi", "palet adedi 12" and "12 adedi".
      case 'tanesi': case 'taneleri': {
        let j = i + 1
        while (isN(all[j])) j++
        // "boy 140 tanesi 980": the first figure is a side.
        if (n && j === i + 2 && (back(2)?.is === 'a' || Number(prev!.text) >= 100) && !isX(all[j]) && !kin(all[j], /^[up]$/)) return as('e')
        return n && !(j > i + 1 && kin(all[j], /^k$/)) ? as('p') : as('e')
      }
      case 'adedi': return n ? as('p') : ['q']
      // "10 teker", "6 tekerlek kamyon": a lorry with so many wheels.
      case 'teker': case 'tekerlek': case 'tekerli': if (n && /^(?:6|8|10|12|14|16|18|22)$/.test(prev!.text)) { prev!.is = '_'; return ['v'] } return ['w']
      case 'lot': return prev?.text === 'the' ? ['l'] : ['w']
      case 'ikinci': return next?.text === 'el' ? ['_'] : as('N')
      // "à 95 kg", and without the accent; but "a 40 ft trailer".
      case 'a': return /[^aA]/.test(all[i].raw) || (isN(next) && kin(all[i + 2], /^k$/)) ? ['e'] : ['_']
      case 'zusammen': return prev?.text === 'hallo' || next?.text === 'mit' ? ['_'] : as('s')
      // "Ambalaj: palet", but "ambalaj malzemesi".
      case 'ambalaj': case 'ambalaji': return next?.is === ':' || /^(?:sekli|turu|tipi)$/.test(next?.text ?? '') ? ['_'] : ['w']
    }
    if (own === 'fas' && tail) return ['_', { ending: 'place' }]
    const hit = hits[0] ?? (tail ? look(own + tail)[0] : undefined)
    if (hit) return [hit[0], hit[2]]
    // "Bursa'dan", "Köln'e": a place or a person, unless it is a word for goods as "IBC'lerin".
    return tail ? ['_', { ending: 'place' }] : nothing
  }

  function bent(is: string, own: string, tail: string): Partial<Word> {
    if (tail && is !== 'w' && is !== '_') return /^y?[ae]$/.test(tail) ? { ending: 'e' } : /^l[iu]k?/.test(tail) ? { ending: 'li' } : /^[sn]?[ae]r$/.test(tail) ? { ending: 'er' } : {}
    return is !== 'u' && is !== 'k' ? {} : /l[iu]k$/.test(own) ? { ending: 'li' } : /(?:etre|im|cm|mm)y?e$/.test(own) && !/^(santimetre|metre|milimetre)$/.test(own) ? { ending: 'e' } : {}
  }

  /** Whether a number or an article stands among the last words. */
  function lately(k: number) { for (let j = 1; j <= k; j++) { const w = back(j); if (!w || /^[,.;:\n]$/.test(w.is)) return false; if (w.is === 'n') return true } return false }

  /** Joins the numerals from here on into one number; false when the word is none here. */
  function spelled(i: number, first: Numeral): boolean {
    const w = all[i], prev = back(), next = all[i + 1]
    const word = (x?: Word) => (x?.is === 'w' ? numeral(x.text.replace("'", '')) : null)
    // "2 düzine koli", "half a dozen crates", "ein halbes Dutzend"
    if (DOZEN.test(w.text)) {
      const half = (x?: Word) => !!x && /^(?:yarim|half|halbe[sn]?)$/.test(x.text)
      let n = 1, at = w.at
      if (prev?.is === 'n' && !/[.,]\d{3}/.test(prev.text)) { n = prev.n ?? Number(prev.text.replace(',', '.')); at = prev.at; out.pop() }
      else if (prev && /^an?$/.test(prev.text) && half(back(2))) { at = back(2)!.at; n = 0.5; out.length -= 2 }
      else if (half(prev)) { at = prev!.at; n = 0.5; out.pop(); if (/^(?:ein|a)$/.test(back()?.text ?? '')) { at = back()!.at; out.pop() } }
      if (n > 0 && n * 12 === Math.round(n * 12)) {
        out.push({ is: 'n', raw: '', text: '', at, end: w.end, glued: false, n: n * 12 })
        // "2 düzine 60x40x40": of whatever it is.
        if (next?.is === 'n' || next?.is === ',') { const piece = look('adet')[0]; out.push({ is: 'p', raw: '', text: 'adet', at: w.end, end: w.end, glued: true, ...piece[2] }) }
        last = i
        return true
      }
    }
    // "2 buçuk metre", "5 bin"
    if (prev?.is === 'n' && prev.n === undefined && !/[.,]/.test(prev.text) && (first.half ? /^bucu/.test(w.text) : first.more)) {
      out.pop()
      out.push({ ...prev, raw: '', text: '', end: w.end, n: first.half ? Number(prev.text) + 0.5 : Number(prev.text) * first.more! })
      ends(first.ending, w.end)
      last = i
      return true
    }
    // "ich bin", "on 4 pallets", "a truck", "half past": no numbers.
    if (/^(on|bin)$/.test(w.text) && !(next?.is === 'w' && COUNTED.test(next.text) && !(english && /^(?:top|ton|pal)/.test(next.text)))) return false
    if (/^(hundred|thousand|hundert|tausend|bucuk)$/.test(w.text)) return false
    if (/^(a|an|yarim|half|halbe)$/.test(w.text) && !carries(i, 3)) return false
    // "Half a pallet" is one with half the base, and "tek palet" is one of them.
    if (/^(yarim|half|halbe)$/.test(w.text) && holds(next)) return false
    if (w.text === 'tek' && !holds(next)) return false
    let sum = 0, cur = 0, metres = false, ending: string | undefined, j = i
    for (let x: Numeral | null = first; x; x = word(all[j])) {
      if (x.teens) { if (cur) break; cur = x.teens }
      else if (x.ones) {
        if (cur % 10 || metres) break
        cur += x.ones
      } else if (x.tens) {
        // One to nine and then tens is how lengths are said: "bir yirmi" is 1.20 m.
        if (cur > 0 && cur < 10 && !sum && j > i && !/^(a|an|one|ein\w*)$/.test(w.text)) { sum = cur * 100; cur = x.tens; metres = true } else if (cur % 100) break
        else cur += x.tens
      } else if (x.more === 100) { if (cur > 9) break; cur = (cur || 1) * 100 }
      else if (x.more) { sum += (cur || 1) * 1000; cur = 0 }
      else { cur += 0.5; ending = x.ending; j++; break }
      ending = x.ending
      j++
      if (ending) break
      // "twenty-four"
      if (all[j]?.is === '-' && all[j].glued && word(all[j + 1])?.ones && cur % 10 === 0) j++
    }
    const end = all[j - 1].end
    out.push({ is: 'n', raw: '', text: j === i + 1 ? w.text : '', at: w.at, end, glued: w.glued, n: metres ? (sum + cur) / 100 : sum + cur, ...(metres ? { unit: 'm' } : {}) })
    ends(ending, end)
    last = j - 1
    return true
  }
  /** "yirmiye" (by), "yirmişer" (each), "ikisi" (of them) say something about the number. */
  function ends(ending: string | undefined, end: number) {
    const is = ending === 'e' ? 'x' : ending === 'er' ? 'e' : ending === 'i' ? 'f' : ending ? '_' : ''
    if (is) out.push({ is, raw: '', text: '', at: end, end, glued: true, ending })
  }
  /** Whether a word names what goods are packed in or stand on. */
  function holds(x?: Word) { return x?.is === 'w' && look(x.text.replace(/'.*$/, '')).some(r => r[0] === 'p' && r[2]!.pack!.level > 0) }
  /** Whether a package or a unit follows within a few words. */
  function carries(i: number, most: number) {
    for (let j = i + 1; j <= i + most && all[j]?.is === 'w'; j++) if (kin(all[j], j === i + 1 ? /^[puk]$/ : /^p$/) || (all[j].text === 'locker')) return true
    return false
  }
}
