// What the device itself can do: read aloud, keep the screen on, answer a tap with a short buzz.
import { signal } from '@preact/signals'
import { useEffect } from 'preact/hooks'

const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis
const voices = signal<SpeechSynthesisVoice[]>([])
if (synth) {
  const read = () => { voices.value = synth.getVoices() }
  read()
  // Browsers fetch the list on first use and report when it is there.
  synth.addEventListener?.('voiceschanged', read)
}

const language = (tag: string) => tag.split(/[-_]/)[0].toLowerCase()

/** A voice of the device for a language. Voices that would send the text to a server are left out. */
export function voice(tag: string) {
  const fits = voices.value.filter(v => v.localService && language(v.lang) === language(tag))
  return fits.find(v => v.lang.replace('_', '-').toLowerCase() === tag.toLowerCase()) ?? fits.find(v => v.default) ?? fits[0] ?? null
}

export function speak(text: string, tag: string) {
  const v = voice(tag)
  if (!synth || !v) return
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.voice = v
  u.lang = v.lang
  u.rate = 0.95
  synth.speak(u)
}
export const hush = () => synth?.cancel()

/** Keeps the screen on while `on`. The browser takes the lock away whenever the page is hidden. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return
    let lock: WakeLockSentinel | null = null, here = true
    const ask = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then(l => { if (here) lock = l; else l.release() }, () => { /* battery saver, or not allowed in this frame */ })
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      here = false
      document.removeEventListener('visibilitychange', ask)
      lock?.release().catch(() => {})
    }
  }, [on])
}

export const buzz = (ms = 35) => { try { navigator.vibrate?.(ms) } catch { /* no motor */ } }

/** Puts text on the clipboard. False when the page may not; the caller then shows the text. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.style.cssText = 'position:fixed;opacity:0'
    document.body.append(box)
    box.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { /* not allowed either */ }
    box.remove()
    return ok
  }
}
