// Words for the people who load. Short sentences, no idioms, one meaning each.
//
// NOT REVIEWED BY NATIVE SPEAKERS. Turkish, English and German follow the rest of the
// program; the other eleven languages were written for this file and need a reader who
// has worked on a dock before anybody relies on a detail of the wording. The picture and
// the numbers carry the meaning on purpose.
//
// "#" is where a number, a length or a name goes. Forms for different numbers are separated
// by "|" in the order of `plural`; the last form serves for all others. Phrases that follow
// a comma start with a small letter.

export type Tongue = 'tr' | 'en' | 'de' | 'ar' | 'ru' | 'fr' | 'es' | 'it' | 'pl' | 'ro' | 'bg' | 'uk' | 'fa' | 'uz'

export interface DockWords {
  /** The language in its own words. */
  name: string
  /** For number formats. Arabic and Persian use the digits that are printed on cartons. */
  tag: string
  rtl?: true
  plural: Intl.LDMLPluralRule[]

  // first screen
  language: string
  vehicle: string
  who: string
  before: string
  clean: string
  sound: string
  stopRule: string
  start: string
  /** Put goods on pallets before the loading begins. */
  stack: string
  resume: string
  again: string
  sure: string
  aid: string
  kept: string
  unkept: string

  // one block
  block: string
  loaded: string
  back: string
  missing: string
  piece: string
  carton: string
  pallet: string
  crate: string
  drum: string
  each: string
  single: string
  side: string
  high: string
  rows: string
  leftWall: string
  rightWall: string
  bothWalls: string
  fromLeft: string
  fromRight: string
  frontWall: string
  fromFront: string
  behind: string
  floor: string
  onTop: string
  up: string
  face: string
  lying: string
  standing: string
  upright: string
  noStack: string
  limit: string
  ground: string
  front: string
  doors: string
  drawing: string

  // something is wrong
  ask: string
  notFound: string
  damaged: string
  noRoom: string
  note: string
  save: string
  gap: string
  short: string

  // around it
  list: string
  fromHere: string
  pause: string
  paused: string
  speak: string
  noVoice: string
  bright: string
  dim: string
  close: string
  finish: string
  left: string

  // the end
  done: string
  complete: string
  notLoaded: string
  doorCheck: string
  plate: string
  seal: string
  time: string
  from: string
  to: string
  file: string
  send: string
  copy: string
  copied: string

  // links
  broken: string
  newer: string
  open: string
  program: string
  reload: string
  openFile: string
  noPlan: string
}

export const DOCK: Record<Tongue, DockWords> = {
  tr: {
    name: 'Türkçe', tag: 'tr', plural: ['other'],
    language: 'Dil', vehicle: '#. araç', who: 'Yükleyen', before: 'Başlamadan önce', clean: 'Kasa temiz ve kuru', sound: 'Taban, duvarlar ve kapılar sağlam',
    stopRule: 'Uygun olmayan bir şey varsa yüklemeyin, sorumluya haber verin.', start: 'Yüklemeye başla', stack: 'Paletleri hazırlayın', resume: 'Devam et', again: 'Baştan başla', sure: 'Eski kayıt silinecek. Bir daha dokunun.',
    aid: 'Plan bir hesap yardımıdır. Kararı yüklemeden sorumlu kişi verir.', kept: 'İlerleme bu cihazda saklanır.', unkept: 'Bu tarayıcı kayıt tutmuyor. İş bitene kadar sayfayı kapatmayın.',
    block: 'Blok', loaded: 'Yüklendi', back: 'Geri', missing: 'Eksik', piece: 'parça', carton: 'koli', pallet: 'palet', crate: 'sandık', drum: 'varil', each: 'tanesi #', single: 'tek parça',
    side: '# yan yana', high: '# kat', rows: '# sıra', leftWall: 'sol duvara dayalı', rightWall: 'sağ duvara dayalı', bothWalls: 'duvardan duvara', fromLeft: 'sol duvardan #', fromRight: 'sağ duvardan #',
    frontWall: 'ön duvara dayalı', fromFront: 'ön duvardan #', behind: 'öndeki yüke dayalı', floor: 'tabana', onTop: '# üstüne', up: 'tabandan # yüksekte', face: 'kapıya bakan yüz #', lying: 'Yan yatırın', standing: 'Dik koyun', upright: 'Bu taraf yukarı',
    noStack: 'Üstüne koymayın', limit: 'Üstüne en çok #', ground: 'Yalnızca tabana', front: 'Ön', doors: 'Kapı', drawing: 'Çizim',
    ask: 'Kaç tanesi eksik?', notFound: 'Bulunamadı', damaged: 'Hasarlı', noRoom: 'Sığmadı', note: 'Not', save: 'Kaydet', gap: 'Boşluk kaldıysa üstüne yüklemeden önce sorumluya haber verin.', short: '# eksik',
    list: 'Yükleme sırası', fromHere: 'Buradan devam et', pause: 'Duraklat', paused: 'Duraklatıldı', speak: 'Sesli oku', noVoice: 'Bu cihazda bu dil için ses yok', bright: 'Aydınlık', dim: 'Karanlık', close: 'Kapat', finish: 'Yüklemeyi bitir', left: 'Kalan: #',
    done: 'Yükleme bitti', complete: 'Bütün parçalar yüklendi.', notLoaded: 'Yüklenmeyenler', doorCheck: 'Kapı önündeki yük düşmeyecek şekilde sağlama alındı', plate: 'Plaka', seal: 'Mühür no', time: 'Süre', from: 'Başlangıç', to: 'Bitiş',
    file: 'Özeti kaydet', send: 'Gönder', copy: 'Metni kopyala', copied: 'Kopyalandı',
    broken: 'Bağlantı eksik ya da bozuk. Gönderenden yeniden isteyin.', newer: 'Bu bağlantı daha yeni bir sürümle yapılmış. Sayfayı yenileyin.', open: 'Planı # programında aç', program: '# programını aç', reload: 'Sayfayı yenile', openFile: 'Plan dosyası aç', noPlan: 'Bu dosyada yükleme planı yok.',
  },
  en: {
    name: 'English', tag: 'en-GB', plural: ['one', 'other'],
    language: 'Language', vehicle: 'Vehicle #', who: 'Loaded by', before: 'Before you start', clean: 'The cargo space is clean and dry', sound: 'Floor, walls and doors are in good order',
    stopRule: 'If anything is wrong, do not load. Tell the person in charge.', start: 'Start loading', stack: 'Build the pallets', resume: 'Continue', again: 'Start over', sure: 'The old record will be deleted. Tap again.',
    aid: 'The plan is a calculation aid. The person in charge of loading decides.', kept: 'Progress is saved on this device.', unkept: 'This browser saves nothing. Keep the page open until you have finished.',
    block: 'Block', loaded: 'Loaded', back: 'Back', missing: 'Missing', piece: 'piece|pieces', carton: 'carton|cartons', pallet: 'pallet|pallets', crate: 'crate|crates', drum: 'drum|drums', each: '# each', single: 'one piece',
    side: '# side by side', high: '# high', rows: '# row|# rows', leftWall: 'against the left wall', rightWall: 'against the right wall', bothWalls: 'from wall to wall', fromLeft: '# from the left wall', fromRight: '# from the right wall',
    frontWall: 'against the front wall', fromFront: '# from the front wall', behind: 'tight against the goods in front', floor: 'on the floor', onTop: 'on top of #', up: '# above the floor', face: 'side facing the doors #', lying: 'Lay it on its side', standing: 'Stand it on end', upright: 'This way up',
    noStack: 'Put nothing on top', limit: 'At most # on top', ground: 'Only on the floor', front: 'Front', doors: 'Doors', drawing: 'Drawing',
    ask: 'How many are missing?', notFound: 'Not found', damaged: 'Damaged', noRoom: 'Did not fit', note: 'Note', save: 'Save', gap: 'If this leaves a gap, tell the person in charge before you load on top of it.', short: '# missing',
    list: 'Loading order', fromHere: 'Continue from here', pause: 'Pause', paused: 'Paused', speak: 'Read aloud', noVoice: 'This device has no voice for this language', bright: 'Light', dim: 'Dark', close: 'Close', finish: 'Finish loading', left: 'Left: #',
    done: 'Loading finished', complete: 'All pieces are loaded.', notLoaded: 'Not loaded', doorCheck: 'The goods at the doors are secured and cannot fall out', plate: 'Licence plate', seal: 'Seal number', time: 'Time taken', from: 'Start', to: 'End',
    file: 'Save summary', send: 'Send', copy: 'Copy text', copied: 'Copied',
    broken: 'This link is incomplete or damaged. Ask for it again.', newer: 'This link was made by a newer version. Reload the page.', open: 'Open the plan in #', program: 'Open #', reload: 'Reload the page', openFile: 'Open a plan file', noPlan: 'There is no loading plan in this file.',
  },
  de: {
    name: 'Deutsch', tag: 'de', plural: ['one', 'other'],
    language: 'Sprache', vehicle: 'Fahrzeug #', who: 'Geladen von', before: 'Vor dem Start', clean: 'Der Laderaum ist sauber und trocken', sound: 'Boden, Wände und Türen sind in Ordnung',
    stopRule: 'Wenn etwas nicht stimmt: nicht laden, die verantwortliche Person rufen.', start: 'Beladung starten', stack: 'Paletten packen', resume: 'Weiter', again: 'Neu beginnen', sure: 'Der alte Stand wird gelöscht. Noch einmal tippen.',
    aid: 'Der Plan ist eine Rechenhilfe. Es entscheidet, wer für die Beladung verantwortlich ist.', kept: 'Der Stand wird auf diesem Gerät gespeichert.', unkept: 'Dieser Browser speichert nichts. Die Seite bis zum Ende offen lassen.',
    block: 'Block', loaded: 'Geladen', back: 'Zurück', missing: 'Fehlt', piece: 'Stück', carton: 'Karton|Kartons', pallet: 'Palette|Paletten', crate: 'Kiste|Kisten', drum: 'Fass|Fässer', each: 'je #', single: 'ein Stück',
    side: '# nebeneinander', high: '# übereinander', rows: '# Reihe|# Reihen', leftWall: 'an die linke Wand', rightWall: 'an die rechte Wand', bothWalls: 'von Wand zu Wand', fromLeft: '# von der linken Wand', fromRight: '# von der rechten Wand',
    frontWall: 'an die Stirnwand', fromFront: '# von der Stirnwand', behind: 'dicht an die Ware davor', floor: 'auf den Boden', onTop: 'auf: #', up: '# über dem Boden', face: 'Seite zur Tür #', lying: 'Auf die Seite legen', standing: 'Hochkant stellen', upright: 'Diese Seite oben',
    noStack: 'Nichts daraufstellen', limit: 'Höchstens # darauf', ground: 'Nur auf den Boden', front: 'Vorn', doors: 'Tür', drawing: 'Zeichnung',
    ask: 'Wie viele fehlen?', notFound: 'Nicht gefunden', damaged: 'Beschädigt', noRoom: 'Kein Platz', note: 'Notiz', save: 'Speichern', gap: 'Bleibt eine Lücke, vor dem Weiterstapeln die verantwortliche Person fragen.', short: 'Fehlt: #',
    list: 'Ladereihenfolge', fromHere: 'Hier weitermachen', pause: 'Pause', paused: 'Pause', speak: 'Vorlesen', noVoice: 'Dieses Gerät hat keine Stimme für diese Sprache', bright: 'Hell', dim: 'Dunkel', close: 'Schließen', finish: 'Beladung beenden', left: 'Noch: #',
    done: 'Beladung beendet', complete: 'Alles ist geladen.', notLoaded: 'Nicht geladen', doorCheck: 'Die Ware an der Tür ist gesichert und kann nicht herausfallen', plate: 'Kennzeichen', seal: 'Plombennummer', time: 'Dauer', from: 'Beginn', to: 'Ende',
    file: 'Zusammenfassung speichern', send: 'Senden', copy: 'Text kopieren', copied: 'Kopiert',
    broken: 'Der Link ist unvollständig oder beschädigt. Bitte neu anfordern.', newer: 'Dieser Link stammt aus einer neueren Version. Bitte die Seite neu laden.', open: 'Plan in # öffnen', program: '# öffnen', reload: 'Seite neu laden', openFile: 'Plandatei öffnen', noPlan: 'Diese Datei enthält keinen Ladeplan.',
  },
  ar: {
    name: 'العربية', tag: 'ar-u-nu-latn', rtl: true, plural: ['zero', 'one', 'two', 'few', 'many', 'other'],
    language: 'اللغة', vehicle: 'المركبة #', who: 'القائم بالتحميل', before: 'قبل البدء', clean: 'مكان الحمولة نظيف وجاف', sound: 'الأرضية والجدران والأبواب سليمة',
    stopRule: 'إذا كان هناك خلل فلا تحمّل. أبلغ المسؤول.', start: 'ابدأ التحميل', stack: 'رتّب البضاعة على الطبليات', resume: 'متابعة', again: 'البدء من جديد', sure: 'سيُحذف السجل القديم. اضغط مرة أخرى.',
    aid: 'الخطة حساب للمساعدة فقط. القرار لمسؤول التحميل.', kept: 'يُحفظ التقدم على هذا الجهاز.', unkept: 'هذا المتصفح لا يحفظ شيئًا. أبقِ الصفحة مفتوحة حتى تنتهي.',
    block: 'المجموعة', loaded: 'تم التحميل', back: 'رجوع', missing: 'ناقص', piece: 'قطعة|قطعة|قطعتان|قطع|قطعة|قطعة', carton: 'كرتونة|كرتونة|كرتونتان|كراتين|كرتونة|كرتونة', pallet: 'طبلية|طبلية|طبليتان|طبليات|طبلية|طبلية',
    crate: 'صندوق|صندوق|صندوقان|صناديق|صندوقًا|صندوق', drum: 'برميل|برميل|برميلان|براميل|برميلًا|برميل', each: '# للقطعة', single: 'قطعة واحدة',
    side: '# جنبًا إلى جنب', high: '# طبقة|طبقة واحدة|طبقتان|# طبقات|# طبقة|# طبقة', rows: '# صف|صف واحد|صفان|# صفوف|# صفًا|# صف', leftWall: 'ملاصق للجدار الأيسر', rightWall: 'ملاصق للجدار الأيمن', bothWalls: 'من الجدار إلى الجدار',
    fromLeft: '# من الجدار الأيسر', fromRight: '# من الجدار الأيمن', frontWall: 'ملاصق للجدار الأمامي', fromFront: '# من الجدار الأمامي', behind: 'ملاصق للبضاعة التي أمامه', floor: 'على الأرضية', onTop: 'فوق #', up: '# فوق الأرضية',
    face: 'الوجه المقابل للباب #', lying: 'ضعها على جانبها', standing: 'ضعها واقفة', upright: 'هذا الوجه إلى أعلى', noStack: 'لا تضع شيئًا فوقها', limit: 'فوقها # على الأكثر', ground: 'على الأرضية فقط', front: 'الأمام', doors: 'الباب', drawing: 'رسم',
    ask: 'كم عدد الناقص؟', notFound: 'غير موجود', damaged: 'تالف', noRoom: 'لا يوجد مكان', note: 'ملاحظة', save: 'حفظ', gap: 'إذا بقي فراغ فأبلغ المسؤول قبل أن تحمّل فوقه.', short: 'ناقص: #',
    list: 'ترتيب التحميل', fromHere: 'تابع من هنا', pause: 'إيقاف مؤقت', paused: 'متوقف مؤقتًا', speak: 'قراءة بصوت عالٍ', noVoice: 'لا يوجد في هذا الجهاز صوت لهذه اللغة', bright: 'فاتح', dim: 'داكن', close: 'إغلاق', finish: 'إنهاء التحميل', left: 'المتبقي: #',
    done: 'انتهى التحميل', complete: 'تم تحميل كل القطع.', notLoaded: 'لم يُحمَّل', doorCheck: 'البضاعة عند الباب مثبّتة ولن تسقط', plate: 'رقم اللوحة', seal: 'رقم الختم', time: 'المدة', from: 'البداية', to: 'النهاية',
    file: 'حفظ الملخص', send: 'إرسال', copy: 'نسخ النص', copied: 'تم النسخ',
    broken: 'الرابط ناقص أو تالف. اطلبه مرة أخرى.', newer: 'أُنشئ هذا الرابط بإصدار أحدث. حدّث الصفحة.', open: 'افتح الخطة في #', program: 'افتح #', reload: 'تحديث الصفحة', openFile: 'فتح ملف خطة', noPlan: 'لا توجد خطة تحميل في هذا الملف.',
  },
  ru: {
    name: 'Русский', tag: 'ru', plural: ['one', 'few', 'many', 'other'],
    language: 'Язык', vehicle: 'Машина #', who: 'Грузчик', before: 'Перед началом', clean: 'Кузов чистый и сухой', sound: 'Пол, стены и двери исправны',
    stopRule: 'Если что-то не так, не грузите. Сообщите ответственному.', start: 'Начать погрузку', stack: 'Собрать паллеты', resume: 'Продолжить', again: 'Начать заново', sure: 'Старая запись будет удалена. Нажмите ещё раз.',
    aid: 'План — это расчёт в помощь. Решает ответственный за погрузку.', kept: 'Ход погрузки сохраняется на этом устройстве.', unkept: 'Этот браузер ничего не сохраняет. Не закрывайте страницу до конца работы.',
    block: 'Блок', loaded: 'Загружено', back: 'Назад', missing: 'Нехватка', piece: 'штука|штуки|штук|штуки', carton: 'коробка|коробки|коробок|коробки', pallet: 'паллета|паллеты|паллет|паллеты', crate: 'ящик|ящика|ящиков|ящика', drum: 'бочка|бочки|бочек|бочки',
    each: 'по #', single: 'одна штука', side: '# в ширину', high: '# в высоту', rows: '# ряд|# ряда|# рядов|# ряда', leftWall: 'вплотную к левой стене', rightWall: 'вплотную к правой стене', bothWalls: 'от стены до стены',
    fromLeft: '# от левой стены', fromRight: '# от правой стены', frontWall: 'вплотную к передней стене', fromFront: '# от передней стены', behind: 'вплотную к грузу впереди', floor: 'на пол', onTop: 'поверх: #', up: '# от пола',
    face: 'сторона к дверям #', lying: 'Положить на бок', standing: 'Поставить стоймя', upright: 'Этой стороной вверх', noStack: 'Сверху ничего не ставить', limit: 'Сверху не больше #', ground: 'Только на пол', front: 'Перёд', doors: 'Двери', drawing: 'Чертёж',
    ask: 'Сколько не хватает?', notFound: 'Не найдено', damaged: 'Повреждено', noRoom: 'Не поместилось', note: 'Заметка', save: 'Сохранить', gap: 'Если осталась пустота, сообщите ответственному, прежде чем грузить сверху.', short: 'не хватает: #',
    list: 'Порядок погрузки', fromHere: 'Продолжить отсюда', pause: 'Пауза', paused: 'Пауза', speak: 'Читать вслух', noVoice: 'На этом устройстве нет голоса для этого языка', bright: 'Светлый', dim: 'Тёмный', close: 'Закрыть', finish: 'Закончить погрузку', left: 'Осталось: #',
    done: 'Погрузка закончена', complete: 'Всё загружено.', notLoaded: 'Не загружено', doorCheck: 'Груз у дверей закреплён и не выпадет', plate: 'Номер машины', seal: 'Номер пломбы', time: 'Время', from: 'Начало', to: 'Конец',
    file: 'Сохранить отчёт', send: 'Отправить', copy: 'Скопировать текст', copied: 'Скопировано',
    broken: 'Ссылка неполная или повреждена. Попросите прислать её ещё раз.', newer: 'Ссылка создана в более новой версии. Обновите страницу.', open: 'Открыть план в #', program: 'Открыть #', reload: 'Обновить страницу', openFile: 'Открыть файл плана', noPlan: 'В этом файле нет плана погрузки.',
  },
  fr: {
    name: 'Français', tag: 'fr', plural: ['one', 'many', 'other'],
    language: 'Langue', vehicle: 'Véhicule #', who: 'Chargé par', before: 'Avant de commencer', clean: 'L’espace de chargement est propre et sec', sound: 'Le plancher, les parois et les portes sont en bon état',
    stopRule: 'Si quelque chose ne va pas, ne chargez pas. Prévenez le responsable.', start: 'Commencer le chargement', stack: 'Monter les palettes', resume: 'Continuer', again: 'Recommencer', sure: 'L’ancien suivi sera effacé. Touchez encore une fois.',
    aid: 'Ce plan est une aide au calcul. Le responsable du chargement décide.', kept: 'L’avancement est enregistré sur cet appareil.', unkept: 'Ce navigateur n’enregistre rien. Gardez la page ouverte jusqu’à la fin.',
    block: 'Bloc', loaded: 'Chargé', back: 'Retour', missing: 'Manque', piece: 'colis', carton: 'carton|cartons', pallet: 'palette|palettes', crate: 'caisse|caisses', drum: 'fût|fûts', each: '# par colis', single: 'un seul colis',
    side: '# côte à côte', high: '# en hauteur', rows: '# rangée|# rangées', leftWall: 'contre la paroi gauche', rightWall: 'contre la paroi droite', bothWalls: 'd’une paroi à l’autre', fromLeft: 'à # de la paroi gauche', fromRight: 'à # de la paroi droite',
    frontWall: 'contre la paroi avant', fromFront: 'à # de la paroi avant', behind: 'contre la marchandise de devant', floor: 'sur le plancher', onTop: 'au-dessus de : #', up: 'à # du plancher', face: 'côté vers les portes : #', lying: 'Coucher sur le côté', standing: 'Mettre debout', upright: 'Ce côté en haut',
    noStack: 'Ne rien poser dessus', limit: 'Au plus # dessus', ground: 'Seulement sur le plancher', front: 'Avant', doors: 'Portes', drawing: 'Dessin',
    ask: 'Combien en manque-t-il ?', notFound: 'Introuvable', damaged: 'Abîmé', noRoom: 'Pas de place', note: 'Remarque', save: 'Enregistrer', gap: 'S’il reste un vide, prévenez le responsable avant de charger dessus.', short: 'manque : #',
    list: 'Ordre de chargement', fromHere: 'Continuer à partir d’ici', pause: 'Pause', paused: 'En pause', speak: 'Lire à voix haute', noVoice: 'Cet appareil n’a pas de voix pour cette langue', bright: 'Clair', dim: 'Sombre', close: 'Fermer', finish: 'Terminer le chargement', left: 'Reste : #',
    done: 'Chargement terminé', complete: 'Tout est chargé.', notLoaded: 'Non chargé', doorCheck: 'La marchandise près des portes est calée et ne peut pas tomber', plate: 'Immatriculation', seal: 'Numéro de scellé', time: 'Durée', from: 'Début', to: 'Fin',
    file: 'Enregistrer le résumé', send: 'Envoyer', copy: 'Copier le texte', copied: 'Copié',
    broken: 'Ce lien est incomplet ou abîmé. Demandez-le à nouveau.', newer: 'Ce lien vient d’une version plus récente. Actualisez la page.', open: 'Ouvrir le plan dans #', program: 'Ouvrir #', reload: 'Actualiser la page', openFile: 'Ouvrir un fichier de plan', noPlan: 'Ce fichier ne contient pas de plan de chargement.',
  },
  es: {
    name: 'Español', tag: 'es', plural: ['one', 'many', 'other'],
    language: 'Idioma', vehicle: 'Vehículo #', who: 'Cargado por', before: 'Antes de empezar', clean: 'El espacio de carga está limpio y seco', sound: 'El piso, las paredes y las puertas están en buen estado',
    stopRule: 'Si algo está mal, no cargue. Avise al responsable.', start: 'Empezar la carga', stack: 'Montar los palés', resume: 'Continuar', again: 'Empezar de nuevo', sure: 'Se borrará el registro anterior. Toque otra vez.',
    aid: 'El plan es una ayuda de cálculo. Decide el responsable de la carga.', kept: 'El avance se guarda en este dispositivo.', unkept: 'Este navegador no guarda nada. Deje la página abierta hasta terminar.',
    block: 'Bloque', loaded: 'Cargado', back: 'Atrás', missing: 'Falta', piece: 'bulto|bultos', carton: 'caja|cajas', pallet: 'palé|palés', crate: 'cajón|cajones', drum: 'bidón|bidones', each: '# por unidad', single: 'un solo bulto',
    side: '# lado a lado', high: '# de alto', rows: '# fila|# filas', leftWall: 'contra la pared izquierda', rightWall: 'contra la pared derecha', bothWalls: 'de pared a pared', fromLeft: 'a # de la pared izquierda', fromRight: 'a # de la pared derecha',
    frontWall: 'contra la pared delantera', fromFront: 'a # de la pared delantera', behind: 'junto a la mercancía de delante', floor: 'en el piso', onTop: 'encima de #', up: 'a # del piso', face: 'lado hacia las puertas #', lying: 'Poner de lado', standing: 'Poner de pie', upright: 'Este lado hacia arriba',
    noStack: 'No poner nada encima', limit: 'Encima, # como máximo', ground: 'Solo en el piso', front: 'Delante', doors: 'Puertas', drawing: 'Dibujo',
    ask: '¿Cuántos faltan?', notFound: 'No está', damaged: 'Dañado', noRoom: 'No cabe', note: 'Nota', save: 'Guardar', gap: 'Si queda un hueco, avise al responsable antes de cargar encima.', short: 'falta: #',
    list: 'Orden de carga', fromHere: 'Continuar desde aquí', pause: 'Pausa', paused: 'En pausa', speak: 'Leer en voz alta', noVoice: 'Este dispositivo no tiene voz para este idioma', bright: 'Claro', dim: 'Oscuro', close: 'Cerrar', finish: 'Terminar la carga', left: 'Queda: #',
    done: 'Carga terminada', complete: 'Todo está cargado.', notLoaded: 'Sin cargar', doorCheck: 'La mercancía junto a las puertas está sujeta y no puede caer', plate: 'Matrícula', seal: 'Número de precinto', time: 'Duración', from: 'Inicio', to: 'Fin',
    file: 'Guardar resumen', send: 'Enviar', copy: 'Copiar texto', copied: 'Copiado',
    broken: 'El enlace está incompleto o dañado. Pídalo de nuevo.', newer: 'Este enlace es de una versión más nueva. Actualice la página.', open: 'Abrir el plan en #', program: 'Abrir #', reload: 'Actualizar la página', openFile: 'Abrir un archivo de plan', noPlan: 'Este archivo no contiene un plan de carga.',
  },
  it: {
    name: 'Italiano', tag: 'it', plural: ['one', 'many', 'other'],
    language: 'Lingua', vehicle: 'Veicolo #', who: 'Caricato da', before: 'Prima di iniziare', clean: 'Il vano di carico è pulito e asciutto', sound: 'Pavimento, pareti e porte sono in buono stato',
    stopRule: 'Se qualcosa non va, non caricare. Avvisare il responsabile.', start: 'Inizia il carico', stack: 'Componi i pallet', resume: 'Continua', again: 'Ricomincia', sure: 'La registrazione precedente sarà cancellata. Toccare di nuovo.',
    aid: 'Il piano è un aiuto di calcolo. Decide il responsabile del carico.', kept: 'L’avanzamento è salvato su questo dispositivo.', unkept: 'Questo browser non salva nulla. Tenere aperta la pagina fino alla fine.',
    block: 'Blocco', loaded: 'Caricato', back: 'Indietro', missing: 'Manca', piece: 'collo|colli', carton: 'cartone|cartoni', pallet: 'pallet', crate: 'cassa|casse', drum: 'fusto|fusti', each: '# l’uno', single: 'un solo collo',
    side: '# affiancati', high: '# in altezza', rows: '# fila|# file', leftWall: 'contro la parete sinistra', rightWall: 'contro la parete destra', bothWalls: 'da parete a parete', fromLeft: 'a # dalla parete sinistra', fromRight: 'a # dalla parete destra',
    frontWall: 'contro la parete anteriore', fromFront: 'a # dalla parete anteriore', behind: 'contro la merce davanti', floor: 'sul pavimento', onTop: 'sopra: #', up: 'a # dal pavimento', face: 'lato verso le porte #', lying: 'Mettere sul fianco', standing: 'Mettere in piedi', upright: 'Questo lato in alto',
    noStack: 'Non mettere niente sopra', limit: 'Sopra al massimo #', ground: 'Solo sul pavimento', front: 'Davanti', doors: 'Porte', drawing: 'Disegno',
    ask: 'Quanti ne mancano?', notFound: 'Non trovato', damaged: 'Danneggiato', noRoom: 'Non ci sta', note: 'Nota', save: 'Salva', gap: 'Se resta un vuoto, avvisare il responsabile prima di caricare sopra.', short: 'manca: #',
    list: 'Ordine di carico', fromHere: 'Continua da qui', pause: 'Pausa', paused: 'In pausa', speak: 'Leggi ad alta voce', noVoice: 'Questo dispositivo non ha una voce per questa lingua', bright: 'Chiaro', dim: 'Scuro', close: 'Chiudi', finish: 'Termina il carico', left: 'Resta: #',
    done: 'Carico terminato', complete: 'Tutto è caricato.', notLoaded: 'Non caricato', doorCheck: 'La merce vicino alle porte è fissata e non può cadere', plate: 'Targa', seal: 'Numero di sigillo', time: 'Durata', from: 'Inizio', to: 'Fine',
    file: 'Salva riepilogo', send: 'Invia', copy: 'Copia testo', copied: 'Copiato',
    broken: 'Il link è incompleto o danneggiato. Richiederlo di nuovo.', newer: 'Questo link viene da una versione più recente. Aggiornare la pagina.', open: 'Apri il piano in #', program: 'Apri #', reload: 'Aggiorna la pagina', openFile: 'Apri il file di un piano', noPlan: 'Questo file non contiene un piano di carico.',
  },
  pl: {
    name: 'Polski', tag: 'pl', plural: ['one', 'few', 'many', 'other'],
    language: 'Język', vehicle: 'Pojazd #', who: 'Ładujący', before: 'Przed rozpoczęciem', clean: 'Przestrzeń ładunkowa jest czysta i sucha', sound: 'Podłoga, ściany i drzwi są w dobrym stanie',
    stopRule: 'Jeśli coś jest nie tak, nie ładuj. Powiadom osobę odpowiedzialną.', start: 'Rozpocznij załadunek', stack: 'Ułóż towar na paletach', resume: 'Kontynuuj', again: 'Zacznij od nowa', sure: 'Stary zapis zostanie usunięty. Dotknij jeszcze raz.',
    aid: 'Plan to pomoc obliczeniowa. Decyduje osoba odpowiedzialna za załadunek.', kept: 'Postęp jest zapisywany na tym urządzeniu.', unkept: 'Ta przeglądarka niczego nie zapisuje. Nie zamykaj strony do końca pracy.',
    block: 'Blok', loaded: 'Załadowane', back: 'Wstecz', missing: 'Brak', piece: 'sztuka|sztuki|sztuk|sztuki', carton: 'karton|kartony|kartonów|kartonu', pallet: 'paleta|palety|palet|palety', crate: 'skrzynia|skrzynie|skrzyń|skrzyni', drum: 'beczka|beczki|beczek|beczki',
    each: 'po #', single: 'jedna sztuka', side: '# obok siebie', high: '# na wysokość', rows: '# rząd|# rzędy|# rzędów|# rzędu', leftWall: 'przy lewej ścianie', rightWall: 'przy prawej ścianie', bothWalls: 'od ściany do ściany',
    fromLeft: '# od lewej ściany', fromRight: '# od prawej ściany', frontWall: 'przy przedniej ścianie', fromFront: '# od przedniej ściany', behind: 'tuż przy towarze z przodu', floor: 'na podłodze', onTop: 'na towarze: #', up: '# nad podłogą',
    face: 'bok od strony drzwi #', lying: 'Połóż na boku', standing: 'Postaw pionowo', upright: 'Tą stroną do góry', noStack: 'Nic nie kładź na wierzch', limit: 'Na wierzch najwyżej #', ground: 'Tylko na podłodze', front: 'Przód', doors: 'Drzwi', drawing: 'Rysunek',
    ask: 'Ile brakuje?', notFound: 'Nie znaleziono', damaged: 'Uszkodzone', noRoom: 'Nie mieści się', note: 'Notatka', save: 'Zapisz', gap: 'Jeśli zostaje luka, powiadom osobę odpowiedzialną, zanim położysz coś na wierzch.', short: 'brak: #',
    list: 'Kolejność załadunku', fromHere: 'Kontynuuj od tego miejsca', pause: 'Przerwa', paused: 'Przerwa', speak: 'Czytaj na głos', noVoice: 'To urządzenie nie ma głosu dla tego języka', bright: 'Jasny', dim: 'Ciemny', close: 'Zamknij', finish: 'Zakończ załadunek', left: 'Zostało: #',
    done: 'Załadunek zakończony', complete: 'Wszystko załadowane.', notLoaded: 'Niezaładowane', doorCheck: 'Towar przy drzwiach jest zabezpieczony i nie wypadnie', plate: 'Numer rejestracyjny', seal: 'Numer plomby', time: 'Czas', from: 'Początek', to: 'Koniec',
    file: 'Zapisz podsumowanie', send: 'Wyślij', copy: 'Kopiuj tekst', copied: 'Skopiowano',
    broken: 'Link jest niepełny lub uszkodzony. Poproś o niego ponownie.', newer: 'Ten link pochodzi z nowszej wersji. Odśwież stronę.', open: 'Otwórz plan w #', program: 'Otwórz #', reload: 'Odśwież stronę', openFile: 'Otwórz plik planu', noPlan: 'W tym pliku nie ma planu załadunku.',
  },
  ro: {
    name: 'Română', tag: 'ro', plural: ['one', 'few', 'other'],
    language: 'Limba', vehicle: 'Vehiculul #', who: 'Încărcat de', before: 'Înainte de a începe', clean: 'Spațiul de încărcare este curat și uscat', sound: 'Podeaua, pereții și ușile sunt în stare bună',
    stopRule: 'Dacă ceva nu este în regulă, nu încărcați. Anunțați responsabilul.', start: 'Începe încărcarea', stack: 'Așază marfa pe paleți', resume: 'Continuă', again: 'Începe din nou', sure: 'Înregistrarea veche va fi ștearsă. Atingeți încă o dată.',
    aid: 'Planul este un ajutor de calcul. Decide persoana responsabilă de încărcare.', kept: 'Progresul se salvează pe acest dispozitiv.', unkept: 'Acest browser nu salvează nimic. Țineți pagina deschisă până la sfârșit.',
    block: 'Bloc', loaded: 'Încărcat', back: 'Înapoi', missing: 'Lipsă', piece: 'colet|colete|de colete', carton: 'cutie|cutii|de cutii', pallet: 'palet|paleți|de paleți', crate: 'ladă|lăzi|de lăzi', drum: 'butoi|butoaie|de butoaie', each: '# bucata', single: 'o singură bucată',
    side: '# alăturate', high: '# pe înălțime', rows: '# rând|# rânduri|# de rânduri', leftWall: 'lipit de peretele stâng', rightWall: 'lipit de peretele drept', bothWalls: 'de la perete la perete', fromLeft: 'la # de peretele stâng', fromRight: 'la # de peretele drept',
    frontWall: 'lipit de peretele din față', fromFront: 'la # de peretele din față', behind: 'lipit de marfa din față', floor: 'pe podea', onTop: 'peste: #', up: 'la # de podea', face: 'latura spre uși #', lying: 'Puneți pe o parte', standing: 'Puneți în picioare', upright: 'Cu această parte în sus',
    noStack: 'Nu puneți nimic deasupra', limit: 'Deasupra cel mult #', ground: 'Numai pe podea', front: 'Față', doors: 'Uși', drawing: 'Desen',
    ask: 'Câte lipsesc?', notFound: 'Negăsit', damaged: 'Deteriorat', noRoom: 'Nu încape', note: 'Notă', save: 'Salvează', gap: 'Dacă rămâne un gol, anunțați responsabilul înainte să încărcați deasupra.', short: 'lipsă: #',
    list: 'Ordinea de încărcare', fromHere: 'Continuă de aici', pause: 'Pauză', paused: 'În pauză', speak: 'Citește cu voce tare', noVoice: 'Acest dispozitiv nu are voce pentru această limbă', bright: 'Luminos', dim: 'Întunecat', close: 'Închide', finish: 'Termină încărcarea', left: 'Rămas: #',
    done: 'Încărcare terminată', complete: 'Totul este încărcat.', notLoaded: 'Neîncărcat', doorCheck: 'Marfa de la uși este fixată și nu poate cădea', plate: 'Număr de înmatriculare', seal: 'Număr sigiliu', time: 'Durată', from: 'Început', to: 'Sfârșit',
    file: 'Salvează rezumatul', send: 'Trimite', copy: 'Copiază textul', copied: 'Copiat',
    broken: 'Linkul este incomplet sau deteriorat. Cereți-l din nou.', newer: 'Acest link vine dintr-o versiune mai nouă. Reîmprospătați pagina.', open: 'Deschide planul în #', program: 'Deschide #', reload: 'Reîmprospătează pagina', openFile: 'Deschide un fișier de plan', noPlan: 'Acest fișier nu conține un plan de încărcare.',
  },
  bg: {
    name: 'Български', tag: 'bg', plural: ['one', 'other'],
    language: 'Език', vehicle: 'Превозно средство #', who: 'Товарач', before: 'Преди началото', clean: 'Товарното пространство е чисто и сухо', sound: 'Подът, стените и вратите са здрави',
    stopRule: 'Ако нещо не е наред, не товарете. Кажете на отговорника.', start: 'Започни товаренето', stack: 'Нареди стоката на палетите', resume: 'Продължи', again: 'Започни отначало', sure: 'Старият запис ще бъде изтрит. Докоснете още веднъж.',
    aid: 'Планът е помощно изчисление. Решава отговорникът за товаренето.', kept: 'Напредъкът се пази на това устройство.', unkept: 'Този браузър не пази нищо. Не затваряйте страницата до края.',
    block: 'Блок', loaded: 'Натоварено', back: 'Назад', missing: 'Липсва', piece: 'брой|броя', carton: 'кашон|кашона', pallet: 'палет|палета', crate: 'сандък|сандъка', drum: 'варел|варела', each: 'по #', single: 'един брой',
    side: '# един до друг', high: '# на височина', rows: '# ред|# реда', leftWall: 'плътно до лявата стена', rightWall: 'плътно до дясната стена', bothWalls: 'от стена до стена', fromLeft: '# от лявата стена', fromRight: '# от дясната стена',
    frontWall: 'плътно до предната стена', fromFront: '# от предната стена', behind: 'плътно до стоката отпред', floor: 'на пода', onTop: 'върху: #', up: '# над пода', face: 'страна към вратите #', lying: 'Поставете настрани', standing: 'Поставете изправено', upright: 'С тази страна нагоре',
    noStack: 'Не слагайте нищо отгоре', limit: 'Отгоре най-много #', ground: 'Само на пода', front: 'Отпред', doors: 'Врати', drawing: 'Чертеж',
    ask: 'Колко липсват?', notFound: 'Не е намерено', damaged: 'Повредено', noRoom: 'Не се събра', note: 'Бележка', save: 'Запази', gap: 'Ако остане празнина, кажете на отговорника, преди да товарите отгоре.', short: 'липсва: #',
    list: 'Ред на товарене', fromHere: 'Продължи оттук', pause: 'Пауза', paused: 'Пауза', speak: 'Чети на глас', noVoice: 'Това устройство няма глас за този език', bright: 'Светъл', dim: 'Тъмен', close: 'Затвори', finish: 'Приключи товаренето', left: 'Остава: #',
    done: 'Товаренето приключи', complete: 'Всичко е натоварено.', notLoaded: 'Ненатоварено', doorCheck: 'Стоката до вратите е укрепена и няма да падне', plate: 'Регистрационен номер', seal: 'Номер на пломба', time: 'Време', from: 'Начало', to: 'Край',
    file: 'Запази отчета', send: 'Изпрати', copy: 'Копирай текста', copied: 'Копирано',
    broken: 'Връзката е непълна или повредена. Поискайте я отново.', newer: 'Връзката е от по-нова версия. Обновете страницата.', open: 'Отвори плана в #', program: 'Отвори #', reload: 'Обнови страницата', openFile: 'Отвори файл с план', noPlan: 'В този файл няма план за товарене.',
  },
  uk: {
    name: 'Українська', tag: 'uk', plural: ['one', 'few', 'many', 'other'],
    language: 'Мова', vehicle: 'Машина #', who: 'Вантажник', before: 'Перед початком', clean: 'Кузов чистий і сухий', sound: 'Підлога, стіни та двері справні',
    stopRule: 'Якщо щось не так, не вантажте. Повідомте відповідального.', start: 'Почати завантаження', stack: 'Зібрати палети', resume: 'Продовжити', again: 'Почати спочатку', sure: 'Старий запис буде видалено. Натисніть ще раз.',
    aid: 'План — це допоміжний розрахунок. Вирішує відповідальний за завантаження.', kept: 'Перебіг роботи зберігається на цьому пристрої.', unkept: 'Цей браузер нічого не зберігає. Не закривайте сторінку до кінця роботи.',
    block: 'Блок', loaded: 'Завантажено', back: 'Назад', missing: 'Бракує', piece: 'штука|штуки|штук|штуки', carton: 'коробка|коробки|коробок|коробки', pallet: 'палета|палети|палет|палети', crate: 'ящик|ящики|ящиків|ящика', drum: 'бочка|бочки|бочок|бочки',
    each: 'по #', single: 'одна штука', side: '# завширшки', high: '# заввишки', rows: '# ряд|# ряди|# рядів|# ряду', leftWall: 'впритул до лівої стіни', rightWall: 'впритул до правої стіни', bothWalls: 'від стіни до стіни',
    fromLeft: '# від лівої стіни', fromRight: '# від правої стіни', frontWall: 'впритул до передньої стіни', fromFront: '# від передньої стіни', behind: 'впритул до вантажу попереду', floor: 'на підлогу', onTop: 'поверх: #', up: '# від підлоги',
    face: 'сторона до дверей #', lying: 'Покласти на бік', standing: 'Поставити сторч', upright: 'Цією стороною вгору', noStack: 'Зверху нічого не ставити', limit: 'Зверху не більше #', ground: 'Тільки на підлогу', front: 'Перед', doors: 'Двері', drawing: 'Креслення',
    ask: 'Скільки бракує?', notFound: 'Не знайдено', damaged: 'Пошкоджено', noRoom: 'Не вмістилося', note: 'Нотатка', save: 'Зберегти', gap: 'Якщо лишилася порожнина, повідомте відповідального, перш ніж вантажити зверху.', short: 'бракує: #',
    list: 'Порядок завантаження', fromHere: 'Продовжити звідси', pause: 'Пауза', paused: 'Пауза', speak: 'Читати вголос', noVoice: 'На цьому пристрої немає голосу для цієї мови', bright: 'Світлий', dim: 'Темний', close: 'Закрити', finish: 'Завершити завантаження', left: 'Залишилося: #',
    done: 'Завантаження завершено', complete: 'Усе завантажено.', notLoaded: 'Не завантажено', doorCheck: 'Вантаж біля дверей закріплено, він не випаде', plate: 'Номер машини', seal: 'Номер пломби', time: 'Час', from: 'Початок', to: 'Кінець',
    file: 'Зберегти звіт', send: 'Надіслати', copy: 'Копіювати текст', copied: 'Скопійовано',
    broken: 'Посилання неповне або пошкоджене. Попросіть надіслати його ще раз.', newer: 'Посилання створено в новішій версії. Оновіть сторінку.', open: 'Відкрити план у #', program: 'Відкрити #', reload: 'Оновити сторінку', openFile: 'Відкрити файл плану', noPlan: 'У цьому файлі немає плану завантаження.',
  },
  fa: {
    name: 'فارسی', tag: 'fa-u-nu-latn', rtl: true, plural: ['other'],
    language: 'زبان', vehicle: 'خودرو #', who: 'بارگیری توسط', before: 'پیش از شروع', clean: 'محل بار تمیز و خشک است', sound: 'کف، دیواره‌ها و درها سالم‌اند',
    stopRule: 'اگر چیزی درست نیست بار نزنید. به مسئول خبر دهید.', start: 'شروع بارگیری', stack: 'چیدن کالا روی پالت‌ها', resume: 'ادامه', again: 'شروع دوباره', sure: 'ثبت قبلی پاک می‌شود. یک بار دیگر بزنید.',
    aid: 'این نقشه فقط کمک محاسبه است. تصمیم با مسئول بارگیری است.', kept: 'پیشرفت کار روی همین دستگاه ذخیره می‌شود.', unkept: 'این مرورگر چیزی ذخیره نمی‌کند. تا پایان کار صفحه را نبندید.',
    block: 'بلوک', loaded: 'بار شد', back: 'برگشت', missing: 'کسری', piece: 'عدد', carton: 'کارتن', pallet: 'پالت', crate: 'صندوق', drum: 'بشکه', each: 'هر کدام #', single: 'یک عدد',
    side: '# تا کنار هم', high: '# طبقه', rows: '# ردیف', leftWall: 'چسبیده به دیوار چپ', rightWall: 'چسبیده به دیوار راست', bothWalls: 'از دیوار تا دیوار', fromLeft: '# از دیوار چپ', fromRight: '# از دیوار راست',
    frontWall: 'چسبیده به دیوار جلو', fromFront: '# از دیوار جلو', behind: 'چسبیده به بار جلویی', floor: 'روی کف', onTop: 'روی #', up: '# بالاتر از کف', face: 'سمت رو به در #', lying: 'به پهلو بخوابانید', standing: 'ایستاده بگذارید', upright: 'این سمت بالا',
    noStack: 'چیزی رویش نگذارید', limit: 'روی آن حداکثر #', ground: 'فقط روی کف', front: 'جلو', doors: 'در', drawing: 'شکل',
    ask: 'چند عدد کم است؟', notFound: 'پیدا نشد', damaged: 'آسیب‌دیده', noRoom: 'جا نشد', note: 'یادداشت', save: 'ذخیره', gap: 'اگر جای خالی ماند، پیش از بار زدن روی آن به مسئول خبر دهید.', short: 'کسری: #',
    list: 'ترتیب بارگیری', fromHere: 'ادامه از اینجا', pause: 'مکث', paused: 'مکث', speak: 'خواندن با صدا', noVoice: 'این دستگاه برای این زبان صدا ندارد', bright: 'روشن', dim: 'تیره', close: 'بستن', finish: 'پایان بارگیری', left: 'باقی‌مانده: #',
    done: 'بارگیری تمام شد', complete: 'همه بار شد.', notLoaded: 'بار نشده', doorCheck: 'بار کنار در محکم است و نمی‌افتد', plate: 'شمارهٔ پلاک', seal: 'شمارهٔ پلمب', time: 'مدت', from: 'شروع', to: 'پایان',
    file: 'ذخیرهٔ خلاصه', send: 'ارسال', copy: 'کپی متن', copied: 'کپی شد',
    broken: 'پیوند ناقص یا خراب است. دوباره بخواهید.', newer: 'این پیوند با نسخهٔ جدیدتری ساخته شده است. صفحه را تازه کنید.', open: 'باز کردن نقشه در #', program: 'باز کردن #', reload: 'تازه کردن صفحه', openFile: 'باز کردن فایل نقشه', noPlan: 'در این فایل نقشهٔ بارگیری نیست.',
  },
  uz: {
    name: 'Oʻzbekcha', tag: 'uz-Latn', plural: ['other'],
    language: 'Til', vehicle: 'Mashina #', who: 'Yuklovchi', before: 'Boshlashdan oldin', clean: 'Yuk joyi toza va quruq', sound: 'Pol, devorlar va eshiklar butun',
    stopRule: 'Biror narsa notoʻgʻri boʻlsa, yuklamang. Masʼul kishiga ayting.', start: 'Yuklashni boshlash', stack: 'Yukni paletlarga terish', resume: 'Davom etish', again: 'Boshidan boshlash', sure: 'Eski yozuv oʻchiriladi. Yana bir marta bosing.',
    aid: 'Reja faqat hisob yordamidir. Qarorni yuklashga masʼul kishi qabul qiladi.', kept: 'Ish jarayoni shu qurilmada saqlanadi.', unkept: 'Bu brauzer hech narsa saqlamaydi. Ish tugaguncha sahifani yopmang.',
    block: 'Blok', loaded: 'Yuklandi', back: 'Orqaga', missing: 'Yetmaydi', piece: 'dona', carton: 'quti', pallet: 'palet', crate: 'yashik', drum: 'bochka', each: 'har biri #', single: 'bir dona',
    side: '# ta yonma-yon', high: '# qavat', rows: '# qator', leftWall: 'chap devorga taqab', rightWall: 'oʻng devorga taqab', bothWalls: 'devordan devorgacha', fromLeft: 'chap devordan #', fromRight: 'oʻng devordan #',
    frontWall: 'old devorga taqab', fromFront: 'old devordan #', behind: 'oldindagi yukka taqab', floor: 'polga', onTop: '# ustiga', up: 'poldan #', face: 'eshikka qaragan tomoni #', lying: 'Yonboshlatib qoʻying', standing: 'Tik qoʻying', upright: 'Shu tomoni tepaga',
    noStack: 'Ustiga hech narsa qoʻymang', limit: 'Ustiga koʻpi bilan #', ground: 'Faqat polga', front: 'Old', doors: 'Eshik', drawing: 'Chizma',
    ask: 'Nechtasi yetmaydi?', notFound: 'Topilmadi', damaged: 'Shikastlangan', noRoom: 'Sigʻmadi', note: 'Izoh', save: 'Saqlash', gap: 'Boʻsh joy qolsa, ustiga yuklashdan oldin masʼul kishiga ayting.', short: 'yetmaydi: #',
    list: 'Yuklash tartibi', fromHere: 'Shu yerdan davom etish', pause: 'Pauza', paused: 'Pauza', speak: 'Ovoz chiqarib oʻqish', noVoice: 'Bu qurilmada bu til uchun ovoz yoʻq', bright: 'Yorugʻ', dim: 'Qorongʻi', close: 'Yopish', finish: 'Yuklashni tugatish', left: 'Qoldi: #',
    done: 'Yuklash tugadi', complete: 'Hammasi yuklandi.', notLoaded: 'Yuklanmagan', doorCheck: 'Eshik oldidagi yuk mahkamlangan, tushib ketmaydi', plate: 'Mashina raqami', seal: 'Plomba raqami', time: 'Vaqt', from: 'Boshlanishi', to: 'Tugashi',
    file: 'Xulosani saqlash', send: 'Yuborish', copy: 'Matnni nusxalash', copied: 'Nusxalandi',
    broken: 'Havola toʻliq emas yoki buzilgan. Uni qaytadan soʻrang.', newer: 'Bu havola yangiroq versiyada yaratilgan. Sahifani yangilang.', open: 'Rejani # dasturida ochish', program: '# dasturini ochish', reload: 'Sahifani yangilash', openFile: 'Reja faylini ochish', noPlan: 'Bu faylda yuklash rejasi yoʻq.',
  },
}

export const TONGUES = Object.keys(DOCK) as Tongue[]
