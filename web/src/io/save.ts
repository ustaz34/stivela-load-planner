import { SLUG } from '../brand'

/** Hands a file to the user. */
export async function save(filename: string, data: Blob | Uint8Array<ArrayBuffer> | string, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  // A long film may still be on its way to the disk for a while.
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

/** A file name from free text: letters and digits of any language, no path characters. */
export function fileName(text: string, extension: string) {
  const base = text.normalize('NFC').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `${base || SLUG}.${extension}`
}
