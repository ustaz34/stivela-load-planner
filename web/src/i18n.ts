// Languages. Every part of the program keeps its own words next to its code:
//   const s = strings({ tr: { title: 'Yük' }, en: { title: 'Goods' }, de: { title: 'Ladung' } })
//   s().title
// Reading s() inside a component subscribes it to the language.
import { signal } from '@preact/signals'
import { keep, kept } from './state/storage'

export type Lang = 'tr' | 'en' | 'de'
export const LANGS: Record<Lang, string> = { tr: 'Türkçe', en: 'English', de: 'Deutsch' }

function first(): Lang {
  const saved = kept<Lang>('lang')
  if (saved && saved in LANGS) return saved
  for (const l of navigator.languages ?? []) {
    const k = l.slice(0, 2) as Lang
    if (k in LANGS) return k
  }
  return 'tr'
}

export const lang = signal<Lang>(first())

export function setLang(l: Lang) {
  lang.value = l
  keep('lang', l)
  document.documentElement.lang = l
}

export function strings<T extends object>(words: { tr: T; en: NoInfer<T>; de: NoInfer<T> }): () => T {
  return () => words[lang.value]
}

/** Any other object holding the same thing in three languages. */
export const pick = <T,>(words: Record<Lang, T>): T => words[lang.value]
