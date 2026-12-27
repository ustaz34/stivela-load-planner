// One line for a visitor whose browser asks for another language than the page is in. It says
// so in that language, links there and can be closed for good. Nobody is redirected.
import { LANGS, type Lang } from '../i18n'

const LINES: Record<Lang, [line: string, close: string]> = {
  tr: ['Bu sayfanın Türkçesi de var', 'Kapat'],
  en: ['This page is also available in English', 'Close'],
  de: ['Diese Seite gibt es auch auf Deutsch', 'Schließen'],
}

/** The language to point to, or null. A browser that asks for none of ours is shown English. */
export function otherTongue(page: Lang, asked: readonly string[]): Lang | null {
  if (!asked.length) return null
  const wanted = (asked.map(l => l.slice(0, 2).toLowerCase()).find(l => l in LANGS) ?? 'en') as Lang
  return wanted === page ? null : wanted
}

export const line = (l: Lang) => LINES[l]
