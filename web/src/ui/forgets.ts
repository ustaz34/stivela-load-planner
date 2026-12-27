import { pick } from '../i18n'

/** What has to be said in a browser that forgets (state/storage.ts). */
export const weekly = () => pick({
  tr: 'Bu tarayıcı, yedi gün kullanmadığınız sitelerin kayıtlarını kendiliğinden siler.',
  en: 'This browser deletes by itself what a site has kept once you have not used the site for seven days.',
  de: 'Dieser Browser löscht von selbst, was eine Website gespeichert hat, wenn Sie sie sieben Tage nicht benutzen.',
})
