import { signal } from '@preact/signals'
import { useEffect, useRef } from 'preact/hooks'
import { NAME } from '../brand'
import { LANGS, lang, setLang, strings, type Lang } from '../i18n'
import { install } from '../offline'
import { canRedo, canUndo, doc, edit, redo, undo } from '../state/doc'
import { dark, openDialog, setTheme } from '../state/ui'
import { Icon, type IconName } from './icons'
import { Logo } from './logo'
import { Button } from './primitives'

const words = strings({
  tr: { name: 'Sevkiyat adı', undo: 'Geri al', redo: 'Yinele', menu: 'Menü', report: 'Rapor al', loader: 'Depo modu', film: 'Yükleme videosu', share: 'Paylaş', files: 'Dosyalar', excel: 'Excel’den al', table: 'Excel’e aktar', theme: 'Karanlık görünüm', light: 'Aydınlık görünüm', language: 'Dil', install: 'Bu cihaza kur', tour: 'Programı gezdir', guide: 'Kılavuz', about: `${NAME} hakkında` },
  en: { name: 'Shipment name', undo: 'Undo', redo: 'Redo', menu: 'Menu', report: 'Get report', loader: 'Loading dock', film: 'Loading video', share: 'Share', files: 'Files', excel: 'Import from Excel', table: 'Export to Excel', theme: 'Dark appearance', light: 'Light appearance', language: 'Language', install: 'Install on this device', tour: 'Show me around', guide: 'Guide', about: `About ${NAME}` },
  de: { name: 'Name der Sendung', undo: 'Rückgängig', redo: 'Wiederholen', menu: 'Menü', report: 'Bericht', loader: 'Verladeansicht', film: 'Ladevideo', share: 'Teilen', files: 'Dateien', excel: 'Aus Excel übernehmen', table: 'Nach Excel exportieren', theme: 'Dunkle Ansicht', light: 'Helle Ansicht', language: 'Sprache', install: 'Auf diesem Gerät installieren', tour: 'Programm zeigen', guide: 'Anleitung', about: `Über ${NAME}` },
})

const menu = signal(false)

export function TopBar() {
  const w = words()
  return (
    <header class="topbar">
      <Logo />
      <input class="doc-name" type="text" value={doc.value.name} placeholder={w.name} aria-label={w.name} onInput={e => { const name = e.currentTarget.value; edit(d => ({ ...d, name }), 'name') }} />
      <div class="tools">
        <Button icon="undo" look="bare" class="undo" label={w.undo} disabled={!canUndo.value} onClick={undo} />
        <Button icon="redo" look="bare" class="redo" label={w.redo} disabled={!canRedo.value} onClick={redo} />
        <Button icon="share" class="wide-only" onClick={() => openDialog('share')}>{w.share}</Button>
        <Button icon="phone" class="wide-only" onClick={() => openDialog('loader')}>{w.loader}</Button>
        <Button icon="paper" look="main" data-tour="report" onClick={() => openDialog('report')}>{w.report}</Button>
        <Menu />
      </div>
    </header>
  )
}

function Menu() {
  const w = words()
  const box = useRef<HTMLDivElement>(null)
  // The entry that was pressed goes with the menu, so the focus returns here, and once more after a dialog.
  const button = () => box.current?.querySelector('button')
  useEffect(() => {
    if (!menu.value) return
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) menu.value = false }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { menu.value = false; button()?.focus() } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [menu.value])
  const entry = (icon: IconName, text: string, run: () => void) => <button type="button" onClick={() => { button()?.focus(); menu.value = false; run() }}><Icon name={icon} />{text}</button>
  return (
    <div class="menu" ref={box}>
      <Button icon="menu" look="bare" label={w.menu} aria-expanded={menu.value} onClick={() => { menu.value = !menu.value }} />
      {menu.value && (
        <div class="menu-list">
          {entry('grid', w.files, () => openDialog('files'))}
          {entry('import', w.excel, () => openDialog('import'))}
          {entry('export', w.table, () => openDialog('export'))}
          {entry('share', w.share, () => openDialog('share'))}
          {entry('phone', w.loader, () => openDialog('loader'))}
          {entry('film', w.film, () => openDialog('film'))}
          {entry('route', w.tour, () => openDialog('tour', { from: 0 }))}
          {entry(dark.value ? 'sun' : 'moon', dark.value ? w.light : w.theme, () => setTheme(dark.value ? 'light' : 'dark'))}
          <div class="menu-lang" role="group" aria-label={w.language}>
            <Icon name="globe" />
            {(Object.keys(LANGS) as Lang[]).map(l => <button type="button" key={l} aria-pressed={lang.value === l} onClick={() => setLang(l)}>{LANGS[l]}</button>)}
          </div>
          {install.value && entry('install', w.install, install.value)}
          {entry('book', w.guide, () => openDialog('guide'))}
          {entry('note', w.about, () => openDialog('about'))}
        </div>
      )}
    </div>
  )
}

