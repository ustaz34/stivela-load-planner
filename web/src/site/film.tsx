// The film of the opening page. It is made with the program itself (tools/film) and lies beside
// the pages; nothing of it is fetched before somebody presses play, except its picture.
import { useEffect, useState } from 'preact/hooks'
import { lang } from '../i18n'
import { file } from './to'
import { words } from './words'

/** Length in seconds; tools/site.mjs copies the files, test/film-files.test.ts looks at them. */
export const LENGTH = 58, MADE = '2026-12-27'
export const filmFiles = (l: string) => ({ large: `film/${l}.mp4`, small: `film/${l}-720.mp4`, still: `film/${l}.jpg` })

/** Plays at once when the button of the first screen brought the visitor here. */
export function play() {
  const v = document.querySelector<HTMLVideoElement>('#film video')
  if (!v) return
  v.scrollIntoView({ behavior: 'instant', block: 'center' })
  v.focus({ preventScroll: true })
  v.play().catch(() => {})
}

export function Film() {
  const w = words().film, { large, small, still } = filmFiles(lang.value), [near, setNear] = useState(typeof matchMedia === 'undefined')
  // The page without its script has the picture from the start.
  useEffect(() => {
    const box = document.getElementById('film')!, o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { setNear(true); o.disconnect() } }, { rootMargin: '1200px' })
    o.observe(box)
    return () => o.disconnect()
  }, [])
  return (
    <section class="film" id="film">
      <div class="sheet-in">
        <h2>{w.title}</h2>
        <p>{w.text}</p>
        <video key={large} controls playsInline preload="none" width={1920} height={1080} poster={near ? file(still) : undefined} aria-label={w.title}>
          <source src={file(small)} type="video/mp4" media="(max-width: 900px)" />
          <source src={file(large)} type="video/mp4" />
          <a href={file(large)}>{w.watch}</a>
        </video>
      </div>
    </section>
  )
}
