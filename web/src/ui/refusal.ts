// Why the engine does not plan, in words. It answers with a short code and the number of the
// row it means (Invalid in crates/loadplan-core/src/planner.rs, `invalid` in loadplan-wasm).
import { num } from '../format'
import { strings } from '../i18n'
import { MOST } from '../io/intake'
import { load } from '../state/doc'

const words = strings({
  tr: {
    item: (name: string) => `“${name}” kaleminin ölçüsü, ağırlığı ya da adedi hesaplanamıyor. Boş ya da sıfır kalan bir değer olup olmadığına bakın.`,
    many: (name: string, most: string) => `“${name}” kaleminin adedi en çok ${most} olabilir. Satırı ikiye bölün.`,
    vehicle: (name: string) => `“${name}” aracının bilgilerinde bir yanlış var. İç ölçülere, taşıma sınırına ve dingil yerlerine bakın.`,
    loaded: (n: number) => `Elle yüklenen ${n}. araçta listedekinden çok parça var. Elle düzenlemeyi geri alın ya da adetleri artırın.`,
    gap: 'Parçalar arasında bırakılan pay çok büyük.',
    tooMany: 'Bu kadar çok kalem ya da durak tek planda hesaplanamaz. Listeyi iki sevkiyata bölün.',
    other: (code: string) => `Hesap durdu. Sayfayı yenileyin; yine olmazsa tarayıcınızı güncelleyin. (${code})`, unnamed: 'adsız',
  },
  en: {
    item: name => `Size, weight or quantity of “${name}” cannot be used. Check for a value that is empty or zero.`,
    many: (name, most) => `“${name}” can have at most ${most} pieces. Split the row in two.`,
    vehicle: name => `Something in the details of “${name}” is wrong. Check the inside size, the payload and the axle positions.`,
    loaded: n => `Vehicle ${n}, loaded by hand, holds more pieces than the list has. Undo the last change or raise the quantities.`,
    gap: 'The gap between pieces is far too large.',
    tooMany: 'This many goods or stops cannot be planned at once. Split the list into two shipments.',
    other: code => `Planning stopped. Reload the page; if that does not help, update your browser. (${code})`, unnamed: 'unnamed',
  },
  de: {
    item: name => `Maß, Gewicht oder Menge von „${name}“ ist nicht brauchbar. Prüfen Sie, ob ein Wert leer oder null ist.`,
    many: (name, most) => `„${name}“ kann höchstens ${most} Stück haben. Teilen Sie die Position auf zwei auf.`,
    vehicle: name => `In den Daten von „${name}“ stimmt etwas nicht. Prüfen Sie Innenmaße, Nutzlast und Achspositionen.`,
    loaded: n => `Fahrzeug ${n}, von Hand beladen, enthält mehr Teile als die Liste. Machen Sie die letzte Änderung rückgängig oder erhöhen Sie die Mengen.`,
    gap: 'Der Abstand zwischen den Teilen ist viel zu groß.',
    tooMany: 'So viele Positionen oder Stopps lassen sich nicht auf einmal planen. Teilen Sie die Liste auf zwei Sendungen auf.',
    other: code => `Die Berechnung wurde angehalten. Laden Sie die Seite neu; hilft das nicht, aktualisieren Sie den Browser. (${code})`, unnamed: 'ohne Namen',
  },
})

export function refusal(code: string): string {
  const w = words(), [what, no] = code.split(':'), l = load.value, n = Number(no)
  const item = what === 'item' ? l.items[n] : undefined
  // The engine has one code for everything it cannot use in a row; too many pieces is not "empty".
  if (item) return item.qty > MOST.qty ? w.many(item.name || w.unnamed, num(MOST.qty)) : w.item(item.name || w.unnamed)
  if (what === 'vehicle' && l.fleet[n]) return w.vehicle(l.fleet[n].vehicle.name || w.unnamed)
  if (what === 'loaded' && no) return w.loaded(n + 1)
  if (code === 'gap' || code === 'tooMany') return w[code]
  return w.other(code)
}
