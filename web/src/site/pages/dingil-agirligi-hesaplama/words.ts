// Names of the limits.
import type { By, Row } from '../../../ui/balance/statics'

export function nameOf(by: By | Row['by'], axles: number, box: boolean): string {
  const many = axles > 1
  switch (by) {
    case 'steer': return 'Ön dingil'
    case 'drive': case 'leastDrive': return many ? 'Çeker dingiller' : 'Çeker dingil'
    case 'trailer': return box ? 'Şasi dingilleri' : 'Dorse dingilleri'
    case 'front': return 'Ön dingil'
    case 'rear': return many ? 'Arka dingiller' : 'Arka dingil'
    case 'tractor': return 'Çekici toplamı'
    case 'kingpin': return 'King pin'
    case 'gross': return 'Toplam ağırlık'
    case 'payload': return 'Taşıma sınırı'
    case 'leastSteer': return 'Ön dingilde yük az'
    case 'forward': return 'Ağırlık merkezi konteynerde fazla önde'
    case 'back': return 'Ağırlık merkezi konteynerde fazla arkada'
    default: return `${nameOf(by.slice(5) as Row['by'], axles, box)} yerden kalkıyor`
  }
}
