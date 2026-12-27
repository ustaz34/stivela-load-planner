// Shipments kept in this browser, shipments as files, and the samples. Whatever is opened,
// the shipment that was there before stays reachable.
import { useEffect, useRef, useState } from 'preact/hooks'
import { SLUG } from '../../brand'
import { open as sampleDoc, SAMPLES } from '../../data/demo'
import { num } from '../../format'
import { lang, pick, strings } from '../../i18n'
import { duplicate, entries, fresh, openEntry, refresh, remove, sampleOf, save as keepOnShelf, standing, swap, toFile, isShipment, type Left } from '../../io/library'
import { ownFile } from '../../io/open'
import { fits, pack } from '../../io/link'
import { fileName } from '../../io/save'
import { doc, edit } from '../../state/doc'
import { forgets } from '../../state/storage'
import { openDialog, toast } from '../../state/ui'
import '../../styles/files.css'
import { hasLoad, here as parcel, onScreen } from '../dock/here'
import { weekly } from '../forgets'
import { hand } from '../hand'
import { Icon } from '../icons'
import { Button, Sheet, Text } from '../primitives'
import { opened } from '../table/opened'

const words = strings({
  tr: {
    title: 'Dosyalar', now: 'Açık sevkiyat', name: 'Sevkiyat adı', unnamed: 'Adsız sevkiyat',
    clean: (t: string) => `Kaydedildi: ${t}`, changed: (t: string) => `Son kayıttan sonra değişti (${t})`, kept: (t: string) => `Taslak olarak saklandı: ${t}`, never: 'Henüz kaydedilmedi', sample: 'Bu bir örnek sevkiyat', blank: 'Boş sevkiyat',
    save: 'Kaydet', toFile: 'Dosyaya kaydet', saved: (n: string) => `${n} kaydedildi`, notSaved: 'Dosya kaydedilemedi. Yeniden deneyin.', refused: 'Tarayıcı kaydı kabul etmedi; yer kalmamış ya da saklama kapalı olabilir. Sevkiyatı dosyaya kaydedin.',
    other: 'Başka sevkiyat aç', fresh: 'Yeni boş sevkiyat', fromFile: 'Dosyadan aç', open: 'Aç', back: 'Kayda dön', copy: 'Çoğalt', remove: 'Sil', removed: (n: string) => `${n} silindi`, undo: 'Geri al', copyName: (n: string) => `${n} (kopya)`,
    here: 'Açık', draft: 'Taslak', more: (i: number, p: number) => `${num(i)} kalem, ${num(p)} parça`, list: 'Kayıtlı sevkiyatlar', samples: 'Örnekler',
    find: 'Ada göre ara', notFound: 'Bu ada uyan kayıt yok.', empty: 'Kayıtlı sevkiyat yok. “Kaydet” düğmesi açık sevkiyatı buraya alır.', reading: 'Kayıtlar okunuyor',
    unread: 'Kayıtlara şu anda ulaşılamıyor. Programın açık olduğu diğer sekmeleri kapatıp yeniden deneyin.', again: 'Yeniden dene', gone: 'Bu kayıt artık yok.', badFile: (n: string) => `${n} bir sevkiyat dosyası değil ya da bozuk.`,
    opened: (n: string) => `${n} açıldı`, created: 'Yeni sevkiyat açıldı',
    cleared: 'Tarayıcı verileri silinince kayıtlar da silinir.',
    note: (lost: string) => `Kayıtlar yalnızca bu tarayıcıda durur, hiçbir yere gönderilmez. ${lost} Önemli sevkiyatları dosyaya da kaydedin. Dosyada sefer maliyeti de yazar; başkasına göndereceğiniz dosyayı “Paylaş” penceresinden alın.`,
  },
  en: {
    title: 'Files', now: 'Current shipment', name: 'Shipment name', unnamed: 'Unnamed shipment',
    clean: t => `Saved: ${t}`, changed: t => `Changed since it was saved (${t})`, kept: t => `Kept as a draft: ${t}`, never: 'Not saved yet', sample: 'This is a sample shipment', blank: 'Empty shipment',
    save: 'Save', toFile: 'Save to a file', saved: n => `${n} saved`, notSaved: 'The file could not be saved. Please try again.', refused: 'The browser did not keep the shipment; it may be out of space, or storage is switched off. Save the shipment to a file.',
    other: 'Open another shipment', fresh: 'New empty shipment', fromFile: 'Open from a file', open: 'Open', back: 'Revert', copy: 'Duplicate', remove: 'Delete', removed: n => `${n} deleted`, undo: 'Undo', copyName: n => `${n} (copy)`,
    here: 'Open now', draft: 'Draft', more: (i, p) => `${num(i)} ${i === 1 ? 'item' : 'items'}, ${num(p)} ${p === 1 ? 'piece' : 'pieces'}`, list: 'Saved shipments', samples: 'Samples',
    find: 'Search by name', notFound: 'No saved shipment has this name.', empty: 'There are no saved shipments. “Save” puts the current one here.', reading: 'Reading the saved shipments',
    unread: 'The saved shipments cannot be reached right now. Close other tabs with this program and try again.', again: 'Try again', gone: 'This shipment is no longer there.', badFile: n => `${n} is not a shipment file, or it is damaged.`,
    opened: n => `${n} is open`, created: 'A new shipment is open',
    cleared: 'They disappear when the browser’s data is cleared.',
    note: lost => `Saved shipments stay in this browser and are not sent anywhere. ${lost} Save important shipments to a file as well. The file also holds the cost of the trip; for a file that you send to others use “Share”.`,
  },
  de: {
    title: 'Dateien', now: 'Aktuelle Sendung', name: 'Name der Sendung', unnamed: 'Sendung ohne Namen',
    clean: t => `Gespeichert: ${t}`, changed: t => `Seit dem Speichern geändert (${t})`, kept: t => `Als Entwurf aufbewahrt: ${t}`, never: 'Noch nicht gespeichert', sample: 'Dies ist eine Beispielsendung', blank: 'Leere Sendung',
    save: 'Speichern', toFile: 'Als Datei speichern', saved: n => `${n} gespeichert`, notSaved: 'Die Datei konnte nicht gespeichert werden. Bitte erneut versuchen.', refused: 'Der Browser hat die Sendung nicht aufbewahrt; vielleicht fehlt Platz oder das Speichern ist abgeschaltet. Speichern Sie die Sendung als Datei.',
    other: 'Andere Sendung öffnen', fresh: 'Neue leere Sendung', fromFile: 'Aus Datei öffnen', open: 'Öffnen', back: 'Zurücksetzen', copy: 'Duplizieren', remove: 'Löschen', removed: n => `${n} gelöscht`, undo: 'Rückgängig', copyName: n => `${n} (Kopie)`,
    here: 'Geöffnet', draft: 'Entwurf', more: (i, p) => `${num(i)} ${i === 1 ? 'Position' : 'Positionen'}, ${num(p)} Stück`, list: 'Gespeicherte Sendungen', samples: 'Beispiele',
    find: 'Nach Namen suchen', notFound: 'Keine gespeicherte Sendung mit diesem Namen.', empty: 'Es gibt keine gespeicherten Sendungen. „Speichern“ legt die aktuelle hier ab.', reading: 'Gespeicherte Sendungen werden gelesen',
    unread: 'Die gespeicherten Sendungen sind gerade nicht erreichbar. Schließen Sie andere Tabs mit diesem Programm und versuchen Sie es erneut.', again: 'Erneut versuchen', gone: 'Diese Sendung gibt es nicht mehr.', badFile: n => `${n} ist keine Sendungsdatei oder beschädigt.`,
    opened: n => `${n} ist geöffnet`, created: 'Eine neue Sendung ist geöffnet',
    cleared: 'Werden die Browserdaten gelöscht, sind auch sie weg.',
    note: lost => `Gespeicherte Sendungen bleiben in diesem Browser und werden nirgendwohin gesendet. ${lost} Speichern Sie wichtige Sendungen zusätzlich als Datei. Die Datei enthält auch die Fahrtkosten; eine Datei für andere speichern Sie unter „Teilen“.`,
  },
})

/** Names in messages; a message is read at a glance. */
const short = (name: string) => (name.length > 46 ? `${name.slice(0, 44).trim()}…` : name)
const when = (t: number) => new Intl.DateTimeFormat(pick({ tr: 'tr-TR', en: 'en-GB', de: 'de-DE' }), { dateStyle: 'medium', timeStyle: 'short' }).format(t)

export default function Files({ file, onClose }: { file?: File; onClose: () => void }) {
  const w = words(), d = doc.value, list = entries.value
  const [state, setState] = useState<Awaited<ReturnType<typeof standing>> | null>(null)
  const [trouble, setTrouble] = useState('')
  const [unread, setUnread] = useState(false)
  const [find, setFind] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const named = (n: string) => n.trim() || w.unnamed

  const read = () => { setUnread(false); refresh().catch(e => { console.error(e); setUnread(true) }) }
  useEffect(read, [])
  // Whether the open shipment differs from its saved version takes a look at the shelf.
  useEffect(() => {
    if (!list) return
    let here = true
    const t = setTimeout(() => standing().then(s => { if (here) setState(s) }, () => {}), state ? 200 : 0)
    return () => { here = false; clearTimeout(t) }
  }, [d, list])

  // One thing at a time: a second click waits for nothing and does nothing.
  const working = useRef(false)
  const run = async (work: () => Promise<unknown>, otherwise = w.refused) => {
    if (working.current) return
    working.current = true
    setTrouble('')
    try { await work() } catch (e) { console.error(e); setTrouble(otherwise) } finally { working.current = false }
  }
  const go = (work: () => Promise<Left | null>, text: string) => run(async () => { const left = await work(); if (left) { onClose(); opened(text, left) } else { setTrouble(w.gone); await refresh() } }, w.unread)
  const take = async (f: File) => {
    const own = await ownFile(f)
    if (own) await go(own.open, w.opened(short(named(own.doc.name))))
    else if (isShipment(f.name)) setTrouble(w.badFile(f.name))
    else openDialog('import', { file: f })
  }
  useEffect(() => { if (file) void take(file) }, [file])
  const write = async () => {
    const name = fileName(named(d.name), SLUG), { plan } = onScreen(), p = plan && hasLoad(plan) ? parcel(plan) : null
    if (await hand(name, toFile(d, p && fits(p) ? pack(p) : undefined))) toast(w.saved(name))
  }
  const drop = async (id: string, name: string) => {
    const back = await remove(id)
    // By then the dialog may be closed.
    const undo = () => { back().catch(e => { console.error(e); toast(w.unread, { tone: 'error', time: 60000, action: { label: w.again, run: undo } }) }) }
    toast(w.removed(short(name)), { action: { label: w.undo, run: undo } })
  }

  const sample = sampleOf(d), blank = !d.items.length && !d.name, clean = !!state?.entry && !state.entry.draft && !state.changed
  const line = sample ? w.sample : blank ? w.blank : !state ? '' : !state.entry ? w.never : (state.changed ? w.changed : state.entry.draft ? w.kept : w.clean)(when(state.entry.saved))
  const looked = find.trim().toLocaleLowerCase(lang.value), shown = (list ?? []).filter(e => named(e.name).toLocaleLowerCase(lang.value).includes(looked))

  return (
    <Sheet title={w.title} width={720} onClose={onClose}>
      {trouble && <div class="findings-line error" role="alert"><Icon name="error" /><p>{trouble}</p></div>}
      <section class="files-part files-now">
        <h3>{w.now}</h3>
        <div class="form"><Text wide label={w.name} value={d.name} placeholder={w.unnamed} onInput={name => edit(x => ({ ...x, name: name.slice(0, 120) }), 'name')} /></div>
        <p class="files-line" aria-live="polite">{[line, !blank && w.more(d.items.length, d.items.reduce((n, i) => n + i.qty, 0))].filter(Boolean).join(', ')}</p>
        <div class="files-tools">
          <Button look="main" disabled={blank || clean || unread} onClick={() => run(async () => { const entry = await keepOnShelf(); setState({ entry, changed: false }); toast(w.saved(short(named(d.name)))) })}>{w.save}</Button>
          <Button icon="export" disabled={blank} onClick={() => run(write, w.notSaved)}>{w.toFile}</Button>
        </div>
      </section>
      <section class="files-part">
        <h3>{w.other}</h3>
        <div class="files-tools">
          <Button icon="plus" onClick={() => go(() => swap(fresh(d)), w.created)}>{w.fresh}</Button>
          <Button icon="import" onClick={() => input.current!.click()}>{w.fromFile}</Button>
          {/* No `accept`: phones grey out files of a kind they do not know. */}
          <input ref={input} type="file" hidden onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void take(f) }} />
        </div>
        <h4>{w.list}{!!list?.length && <span class="n">{num(list.length)}</span>}</h4>
        {(list?.length ?? 0) > 8 && <div class="form"><Text wide label={w.find} value={find} onInput={setFind} /></div>}
        {unread ? <div class="findings-line error"><Icon name="error" /><p>{w.unread} <button type="button" class="files-link" onClick={read}>{w.again}</button></p></div>
          : !list ? <p class="files-none" role="status">{w.reading}</p>
          : !shown.length ? <p class="files-none">{list.length ? w.notFound : w.empty}</p>
          : (
            <ul class="files-list">
              {shown.map(e => {
                const name = named(e.name), here = e.id === d.id, back = here && !!state?.changed, open = back ? w.back : w.open
                return (
                  <li key={e.id}>
                    <p><strong>{name}</strong><span class="n">{here && <b>{w.here}</b>}{e.draft && <b>{w.draft}</b>}<span>{when(e.saved)},</span> <span>{w.more(e.items, e.pieces)}</span></span></p>
                    <div>
                      <Button small label={`${open}: ${name}`} disabled={here && !back} onClick={() => go(() => openEntry(e.id), w.opened(short(name)))}>{open}</Button>
                      <Button small look="bare" icon="copy" label={`${w.copy}: ${name}`} onClick={() => run(async () => { if (!await duplicate(e.id, w.copyName)) { setTrouble(w.gone); await refresh() } })} />
                      <Button small look="bare" icon="trash" label={`${w.remove}: ${name}`} onClick={() => run(() => drop(e.id, name), w.unread)} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        <h4>{w.samples}</h4>
        <ul class="files-list">
          {SAMPLES.map(s => {
            const x = sampleDoc(s)
            return (
              <li key={s.id}>
                <p><strong>{x.name}</strong><span class="n">{w.more(x.items.length, x.items.reduce((n, i) => n + i.qty, 0))}</span></p>
                <Button small label={`${w.open}: ${x.name}`} disabled={sample === s} onClick={() => go(() => swap(sampleDoc(s)), w.opened(x.name))}>{w.open}</Button>
              </li>
            )
          })}
        </ul>
      </section>
      <p class="hint">{w.note(forgets() ? weekly() : w.cleared)}</p>
    </Sheet>
  )
}
