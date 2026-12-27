// Hands the plan to somebody else: as an address that carries it, as a code to scan, as a file
// or as a few lines of text. Nothing here talks to a server.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { NAME, SLUG } from '../../brand'
import { num } from '../../format'
import { strings } from '../../i18n'
import type { Parcel } from '../../io/link'
import { outline, QUIET, type Qr } from '../../io/qr'
import { fileName } from '../../io/save'
import { active, failure, stopSearch, type Planned } from '../../state/plan'
import { closeDialog, toast } from '../../state/ui'
import '../../styles/dock.css'
import { copyText } from '../dock/device'
import { base, codeOf, hasLoad, here, isLocal, linkOf, onScreen, toFile } from '../dock/here'
import { message } from '../dock/message'
import { refusal } from '../refusal'
import { hand } from '../hand'
import { Icon } from '../icons'
import { Button, Select, Sheet, Tick } from '../primitives'

const words = strings({
  tr: {
    title: 'Planı paylaş', close: 'Kapat', nothing: 'Paylaşılacak plan yok. Önce yük listesine kalem ekleyin.', waiting: 'Daha iyi bir plan aranıyor. Arama bitince bağlantı hazır olur.', now: 'Şimdiki planı paylaş', newer: 'Plan bu pencere açıkken değişti.', renew: 'Yeni planı al',
    link: 'Bağlantı', about: 'Yük listesi, plan ve evrak bilgisi bağlantının kendi içindedir. # işaretinden sonrası tarayıcıdan çıkmaz, hiçbir sunucuya gönderilmez. Bağlantıyı alan herkes planı açabilir. Sefer maliyeti bağlantıya yazılmaz.',
    local: 'Bu adres yalnızca bu bilgisayarda açılır. Başka cihazlar için programı bir sunucuya kurun ya da dosyayı gönderin.', long: (n: string) => `Bağlantı ${n} karakter. Uzun bağlantıları bölen programlar için dosyayı gönderin.`, tooBig: 'Bu plan tek bir bağlantıya sığmayacak kadar büyük; dosyaya da yalnızca yük listesi yazılır. Araçları aşağıda tek tek paylaşın.', own: 'Yalnızca bu aracın bağlantısı',
    copy: 'Kopyala', copied: 'Kopyalandı', refused: 'Tarayıcı kopyalamaya izin vermedi. Metin seçildi; Ctrl ve C ile ya da menüden kopyalayın.', send: 'Gönder',
    code: 'Kare kod', scan: 'Yükleyen kişi telefonunun kamerasını bu koda tutar; aracın yükleme sırası telefonda açılır.', vehicle: (i: string) => `${i}. araç`, which: 'Araç', keep: 'Kodu resim olarak kaydet', tooLong: 'Bu aracın planı okunaklı bir kare koda sığmıyor. Bağlantıyı ya da dosyayı gönderin.', png: 'kare kod',
    noLink: 'Bu sayfa başka bir sayfanın içinde açık ve adresi plan taşıyamıyor. Dosyayı gönderin: alan kişi "Depo modu" altında "Plan dosyası aç" deyince aynı planı görür.', noAddress: 'Program diskten açıldığı için adresi başka cihazda çalışmaz. Dosyayı gönderin: alan kişi "Depo modu" altında "Plan dosyası aç" deyince aynı planı görür.',
    file: 'Dosya', fileAbout: (s: string) => `Yük listesi, araçlar, evrak ve plan tek dosyada. ${s} ile açılır. Sefer maliyeti yazılmaz.`, saveFile: 'Dosyayı kaydet',
    text: 'Mesaj metni', textAbout: 'WhatsApp ya da e-posta için özet.', add: 'Bağlantıyı metne ekle',
  },
  en: {
    title: 'Share the plan', close: 'Close', nothing: 'There is no plan to share. Add goods to the list first.', waiting: 'A better plan is being looked for. The link is ready when the search ends.', now: 'Share the present plan', newer: 'The plan has changed while this window was open.', renew: 'Use the new plan',
    link: 'Link', about: 'The goods list, the plan and the papers are inside the link itself. What follows the # stays in the browser and is not sent to any server. Everybody who has the link can open the plan. The trip cost is left out.',
    local: 'This address works on this computer only. For other devices, install the program on a server or send the file.', long: n => `The link has ${n} characters. Send the file where a program cuts long links.`, tooBig: 'This plan is too large for a single link, and the file will hold the goods list only. Share the vehicles one by one below.', own: 'Link to this vehicle only',
    copy: 'Copy', copied: 'Copied', refused: 'The browser did not allow copying. The text is selected; copy it with Ctrl and C or from the menu.', send: 'Send',
    code: 'QR code', scan: 'The loader points the phone camera at this code, and the loading order of the vehicle opens on the phone.', vehicle: i => `Vehicle ${i}`, which: 'Vehicle', keep: 'Save code as picture', tooLong: 'The plan of this vehicle does not fit into a code that can still be read. Send the link or the file.', png: 'QR code',
    noLink: 'This page is open inside another page, and its address cannot carry a plan. Send the file: "Open a plan file" under "Loading dock" shows the same plan.', noAddress: 'The program was opened from a disk, so its address does not work on another device. Send the file: "Open a plan file" under "Loading dock" shows the same plan.',
    file: 'File', fileAbout: s => `Goods list, vehicles, papers and plan in one file. Opens with ${s}. The trip cost is left out.`, saveFile: 'Save file',
    text: 'Message text', textAbout: 'Summary for WhatsApp or e-mail.', add: 'Add the link to the text',
  },
  de: {
    title: 'Plan teilen', close: 'Schließen', nothing: 'Es gibt noch keinen Plan. Tragen Sie zuerst Ware in die Liste ein.', waiting: 'Ein besserer Plan wird gesucht. Der Link ist fertig, sobald die Suche endet.', now: 'Jetzigen Plan teilen', newer: 'Der Plan hat sich geändert, während dieses Fenster offen war.', renew: 'Neuen Plan nehmen',
    link: 'Link', about: 'Ladeliste, Plan und Angaben für die Papiere stecken im Link selbst. Was hinter dem # steht, bleibt im Browser und geht an keinen Server. Wer den Link hat, kann den Plan öffnen. Die Fahrtkosten stehen nicht darin.',
    local: 'Diese Adresse funktioniert nur auf diesem Rechner. Für andere Geräte das Programm auf einem Server einrichten oder die Datei senden.', long: n => `Der Link hat ${n} Zeichen. Wo ein Programm lange Links abschneidet, die Datei senden.`, tooBig: 'Dieser Plan ist zu groß für einen einzigen Link, und die Datei enthält nur die Ladeliste. Teilen Sie die Fahrzeuge unten einzeln.', own: 'Link nur für dieses Fahrzeug',
    copy: 'Kopieren', copied: 'Kopiert', refused: 'Der Browser hat das Kopieren nicht erlaubt. Der Text ist markiert; mit Strg und C oder über das Menü kopieren.', send: 'Senden',
    code: 'QR-Code', scan: 'Wer lädt, hält die Kamera des Telefons auf diesen Code; dort öffnet sich die Ladereihenfolge des Fahrzeugs.', vehicle: i => `Fahrzeug ${i}`, which: 'Fahrzeug', keep: 'Code als Bild speichern', tooLong: 'Der Plan dieses Fahrzeugs passt in keinen Code, der noch lesbar ist. Senden Sie den Link oder die Datei.', png: 'QR-Code',
    noLink: 'Diese Seite ist in einer anderen Seite geöffnet, ihre Adresse kann keinen Plan tragen. Senden Sie die Datei: „Plandatei öffnen“ unter „Verladeansicht“ zeigt denselben Plan.', noAddress: 'Das Programm wurde von der Festplatte geöffnet, seine Adresse gilt auf keinem anderen Gerät. Senden Sie die Datei: „Plandatei öffnen“ unter „Verladeansicht“ zeigt denselben Plan.',
    file: 'Datei', fileAbout: s => `Ladeliste, Fahrzeuge, Papiere und Plan in einer Datei. Öffnet sich mit ${s}. Die Fahrtkosten stehen nicht darin.`, saveFile: 'Datei speichern',
    text: 'Text für eine Nachricht', textAbout: 'Kurzfassung für WhatsApp oder E-Mail.', add: 'Link an den Text hängen',
  },
})

/** Longer addresses are cut by some e-mail programs. */
const LONG = 2000

export default function Dialog({ onClose = closeDialog }: { onClose?: () => void }) {
  const w = words(), { plan: live, busy } = onScreen()
  // The plan stands still while the dialog is open, so that link, code and text belong together.
  const [taken, take] = useState<Planned | null>(() => (busy ? null : live))
  if (!taken && live && !busy) take(live)
  const now = () => { stopSearch(); take(live) }
  const ready = taken && hasLoad(taken) ? taken : null
  return (
    <Sheet title={w.title} width={760} onClose={onClose} footer={<Button onClick={onClose}>{w.close}</Button>}>
      {ready ? <>
        {live !== taken && live && <p class="findings-line warning"><Icon name="warning" /><span>{w.newer} <button type="button" class="share-again" onClick={now}>{w.renew}</button></span></p>}
        <Ways p={ready} />
      </> : busy ? (
        <div class="share-wait"><p role="status">{w.waiting}</p>{live && hasLoad(live) && <Button look="main" onClick={now}>{w.now}</Button>}</div>
      ) : <p role="status">{failure.value ? refusal(failure.value) : w.nothing}</p>}
    </Sheet>
  )
}

/** Worked out once the dialog is on screen; undefined until then. */
function useLater<T>(make: () => T, on: unknown[]): T | undefined {
  const [it, set] = useState<{ on: unknown[]; value: T } | null>(null)
  useEffect(() => { const t = setTimeout(() => set({ on, value: make() })); return () => clearTimeout(t) }, on)
  return it?.on.every((v, i) => v === on[i]) ? it.value : undefined
}

function Ways({ p: from }: { p: Planned }) {
  const w = words()
  const p = useMemo(() => here(from), [from])
  const address = base()
  const link = useLater(() => address && linkOf(address, p), [p])
  const name = p.load.name || SLUG
  return (
    <>
      {address ? (
        <section class="share-part">
          <h3>{w.link}</h3>
          {link !== null && <Copy value={link ?? ''} label={w.link} title={name} line main />}
          {link === null && <p class="findings-line warning"><Icon name="warning" /><span>{w.tooBig}</span></p>}
          <p class="hint">{w.about}</p>
          {isLocal(address) && <p class="findings-line warning"><Icon name="warning" /><span>{w.local}</span></p>}
          {link && link.length > LONG && <p class="hint">{w.long(num(link.length))}</p>}
        </section>
      ) : <p class="findings-line"><Icon name="note" /><span>{location.protocol === 'file:' ? w.noAddress : w.noLink}</span></p>}
      {address && <Code address={address} p={p} name={name} />}
      <section class="share-part">
        <h3>{w.file}</h3>
        <div class="share-row"><p class="hint">{w.fileAbout(NAME)}</p><Button icon="export" onClick={() => hand(fileName(name, SLUG), toFile(p), 'application/json')}>{w.saveFile}</Button></div>
      </section>
      <Message p={p} link={link ?? null} title={name} />
    </>
  )
}

/** Text to take along: copied at a tap, or selected where the browser does not allow that. */
function Copy({ value, label, title, line, main }: { value: string; label: string; title: string; line?: boolean; main?: boolean }) {
  const w = words()
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  const [done, setDone] = useState(false)
  const copy = async () => {
    if (await copyText(value)) { setDone(true); setTimeout(() => setDone(false), 2500); return }
    box.current?.focus()
    box.current?.select()
    toast(w.refused, { time: 8000 })
  }
  const share = 'share' in navigator && matchMedia('(pointer: coarse)').matches
  return (
    <div class={`share-copy${line ? ' line' : ''}`}>
      {line ? <input ref={box} readOnly value={value} aria-label={label} onFocus={e => { const t = e.currentTarget; t.select(); requestAnimationFrame(() => { t.scrollLeft = 0 }) }} /> : <textarea ref={box} readOnly rows={9} value={value} aria-label={label} />}
      <div>
        <Button look={main ? 'main' : undefined} icon={done ? 'check' : 'copy'} disabled={!value} onClick={copy}>{done ? w.copied : w.copy}</Button>
        {share && <Button icon="share" disabled={!value} onClick={() => { navigator.share(line ? { title, url: value } : { title, text: value }).catch(() => { /* closed without sending */ }) }}>{w.send}</Button>}
      </div>
    </div>
  )
}

function Message({ p, link, title }: { p: Parcel; link: string | null; title: string }) {
  const w = words()
  const [choice, setAdd] = useState<boolean | null>(null)
  const add = choice ?? (!!link && link.length <= LONG && !isLocal(link))
  const text = useMemo(() => message(p, add && link ? link : undefined), [p, add, link, w])
  return (
    <section class="share-part">
      <h3>{w.text}</h3>
      <p class="hint">{w.textAbout}</p>
      <Copy value={text} label={w.text} title={title} />
      {link && <Tick checked={add} onChange={setAdd}>{w.add}</Tick>}
    </section>
  )
}

/** One code at a time: a camera that sees two of them picks either. */
function Code({ address, p, name }: { address: string; p: Parcel; name: string }) {
  const w = words()
  const loaded = p.plan.vehicles.map((v, i) => ({ v, i })).filter(x => x.v.groups.length)
  const [picked, setAt] = useState(active.peek())
  const at = loaded.some(x => x.i === picked) ? picked : loaded[0].i
  const own = useLater(() => codeOf(address, p, at), [p, at]), code = own?.code
  const title = (i: number) => `${w.vehicle(num(p.nos[i]))}, ${p.load.fleet[p.plan.vehicles[i].fleet].vehicle.name}`
  const picture = async () => { await hand(fileName(`${name} ${w.vehicle(num(p.nos[at]))} ${w.png}`, 'png'), await paint(code!), 'image/png') }
  return (
    <section class="share-part share-code">
      <h3>{w.code}</h3>
      {code ? <Drawn code={code} label={`${w.code}, ${title(at)}`} /> : own ? <p class="findings-line warning"><Icon name="warning" /><span>{w.tooLong}</span></p> : <div class="share-qr wait" />}
      <div class="share-side">
        {loaded.length > 1 ? <div class="form"><Select wide label={w.which} value={String(at)} options={loaded.map(x => [String(x.i), title(x.i)] as const)} onChange={v => setAt(Number(v))} /></div> : <strong>{title(at)}</strong>}
        {own?.code !== null && <><p class="hint">{w.scan}</p><Button icon="export" disabled={!code} onClick={() => { void picture() }}>{w.keep}</Button></>}
        {loaded.length > 1 && own?.link !== null && <div class="share-own"><p class="hint">{w.own}</p><Copy value={own?.link ?? ''} label={`${w.link}, ${title(at)}`} title={`${name}, ${title(at)}`} line /></div>}
      </div>
    </section>
  )
}

function Drawn({ code, label }: { code: Qr; label: string }) {
  const n = code.size + 2 * QUIET
  // Whole pixels per module keep the edges sharp; narrow screens scale the drawing down.
  const px = Math.max(3, Math.floor(336 / n))
  return (
    <svg class="share-qr" width={n * px} viewBox={`${-QUIET} ${-QUIET} ${n} ${n}`} shape-rendering="crispEdges" role="img" aria-label={label}>
      <path fill="#fff" d={`M${-QUIET} ${-QUIET}h${n}v${n}h${-n}z`} /><path fill="#000" d={outline(code)} />
    </svg>
  )
}

/** The code as a PNG, eight pixels per module: 6 cm at about 400 dots per inch. */
function paint(code: Qr): Promise<Blob> {
  const px = 8, n = (code.size + 2 * QUIET) * px
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, n, n)
  g.fillStyle = '#000'
  g.translate(QUIET * px, QUIET * px)
  g.scale(px, px)
  g.fill(new Path2D(outline(code)))
  return new Promise((yes, no) => c.toBlob(b => (b ? yes(b) : no(new Error('no picture'))), 'image/png'))
}
