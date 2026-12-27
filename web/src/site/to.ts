// Addresses between the pages. They are relative, so the site runs from any folder: the root
// of a domain, a sub-path or a file host.
import { APP } from './config'

/** The way from this page up to the root, and what a folder needs behind it. */
const at = { up: './', file: '' }

/** Every page says where it stands before anything on it is drawn: the program that writes the
 *  pages (render.tsx), and in the browser the page itself (`<html data-up>`). */
export function standAt(up: string, file: string) { Object.assign(at, { up, file }) }
export const upFrom = (path: string) => '../'.repeat(path.split('/').filter(Boolean).length) || './'

/** Address of a page, written from the root: to('tira-kac-palet-sigar'), to('en#ask'), to(''). */
export function to(path: string): string {
  const [page, spot] = path.split('#')
  return `${at.up}${page ? `${page}/` : ''}${at.file}${spot ? `#${spot}` : ''}`
}
/** Address of a file next to the root: file('ornek-rapor.pdf'). */
export const file = (path: string) => at.up + path

/** The program, with a plan in the address if there is one: program('#p=…'). */
export const program = (hash = '') => (APP || to('program')) + hash
/** A program on another address opens beside this page. */
export const beside = APP.startsWith('https:') ? { target: '_blank', rel: 'noopener' } : {}
