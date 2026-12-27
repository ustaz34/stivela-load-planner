// "Sonucu kopyala": the answer as a few lines for a message, with an address that opens the same
// calculation. The question stands behind the "#", which browsers send to nobody.
import { useEffect, useState } from 'preact/hooks'
import { toast } from '../../state/ui'
import { copyText } from '../../ui/dock/device'
import { Icon } from '../../ui/icons'

const MARK = '#h='
/** Longer than any question of a calculator; what is longer is not one. */
const LONGEST = 8000

// Byte by byte: a long list would overflow the arguments of one call.
const spell = (q: unknown) => btoa(Array.from(new TextEncoder().encode(JSON.stringify(q)), b => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** The address of this page with the question in it. */
export const addressOf = (q: unknown, here = location.href) => here.replace(/[?#].*$/, '') + MARK + spell(q)

/** Whether an address is short enough for the page to take its question back. */
export const carries = (address: string) => address.length - address.indexOf(MARK) <= LONGEST

/** The question an address carries, or null. It may come from anybody: `read` takes over only
 *  what the fields of the page would allow, and gives null for the rest. */
export function sentIn<Q>(hash: string, read: (raw: any) => Q | null): Q | null {
  if (!hash.startsWith(MARK) || hash.length > LONGEST) return null
  try {
    const bytes = Uint8Array.from(atob(hash.slice(MARK.length).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    return read(JSON.parse(new TextDecoder().decode(bytes)))
  } catch {
    return null
  }
}

/** The question in the fields: at the start the one of the page, or the one it was sent with.
 *  `typed` reads one that a person wrote into the address, for example a link in a text. */
export function useQuestion<Q>(first: Q, read: (raw: any) => Q | null, typed?: (search: string) => Q | null) {
  // There is no address while the page is being written.
  const sent = () => (typeof location === 'undefined' ? null : sentIn(location.hash, read))
  const state = useState<Q>(() => sent() ?? (typeof location === 'undefined' ? null : typed?.(location.search)) ?? first)
  useEffect(() => {
    // A second link pasted into the same window only changes what stands behind the "#".
    const next = () => { const q = sent(); if (q) state[1](q) }
    addEventListener('hashchange', next)
    return () => removeEventListener('hashchange', next)
  }, [])
  return state
}

/** What the fields allow, for `read`. */
export const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max
export const oneOf = <T,>(v: unknown, all: readonly T[]): v is T => all.includes(v as T)

/** `lines`: what was asked and what came out, readable without the page. */
export function Share({ lines, q, busy, noLink }: { lines: string[]; q: unknown; busy: boolean; /** Why `read` would not take this question back. */ noLink?: string }) {
  // A phone has its own list of people and programs to send to; a desk has the clipboard.
  const hand = !!navigator.share && matchMedia('(pointer: coarse)').matches
  const go = async () => {
    const text = lines.join('\n'), full = addressOf(q), why = noLink ?? (carries(full) ? undefined : TOO_LONG), url = why ? undefined : full
    if (!hand) return copy(text, url, why)
    if (why) toast(`${why} Sonuç bağlantısız gönderiliyor.`)
    return navigator.share({ text, url }).catch(e => { if (e?.name !== 'AbortError') void copy(text, url, why) })
  }
  return <button type="button" class="btn" disabled={busy} onClick={go}><Icon name={hand ? 'share' : 'copy'} size={18} />{hand ? 'Sonucu paylaş' : 'Sonucu kopyala'}</button>
}

const TOO_LONG = 'Liste bağlantıya sığmayacak kadar uzun.'

async function copy(text: string, url?: string, why?: string) {
  if (!(await copyText(url ? `${text}\n${url}` : text))) toast('Kopyalanamadı. Sonucu seçip kendiniz kopyalayın.', { tone: 'error' })
  else toast(url ? 'Sonuç ve hesabın bağlantısı kopyalandı.' : `Sonuç kopyalandı. ${why} Bağlantı eklenmedi.`)
}
