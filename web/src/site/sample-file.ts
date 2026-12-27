// Where the sample report lies on the site, from the root. Pages link to it with file(); it is
// written while the site is built (sample.ts).
import type { Lang } from '../i18n'

export const SAMPLE_FILE: Record<Lang, string> = { tr: 'ornek-rapor.pdf', en: 'en/sample-report.pdf', de: 'de/beispielbericht.pdf' }
