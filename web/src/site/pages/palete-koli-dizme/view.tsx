// The finished pallet as two flat pictures: its layers from above and the whole of it from
// the side. Lengths in the drawing are millimetres.
import { num } from '../../../format'
import { ink } from '../../../data/palette'
import type { PalletType } from '../../../state/pallets'
import { drawn, layers, uneven, type Stacked } from './count'

type Build = NonNullable<Stacked['build']>
const range = (from: number, to: number) => (from === to ? `${num(from)}. kat` : `${num(from)}.-${num(to)}. kat`)

export function Views({ build, pallet }: { build: Build; pallet: PalletType }) {
  const [L, W, H] = build.size, all = layers(build), pieces = all.flatMap(l => l.pieces.map(p => ({ ...p, z: l.z })))
  // Without common layers, the bottom and the whole seen from above say most.
  const tops = uneven(build)
    ? [{ key: 'low', pieces: all[0].pieces, name: `En alt sıra, üstten: ${num(all[0].pieces.length)} koli` }, { key: 'high', pieces, name: 'Bütün palet, üstten' }]
    : drawn(build).map((l, i, d) => ({ key: String(i), pieces: l.pieces, name: `${d.length === 1 ? (l.to === 1 ? 'Tek kat' : 'Bütün katlar aynı') : range(l.from, l.to)}, üstten: ${num(l.pieces.length)} koli` }))
  return (
    <div class="palet-views">
      <div class="palet-layers">
        {tops.map(l => (
          <figure key={l.key}>
            <svg viewBox={`-12 -12 ${L + 24} ${W + 24}`} role="img" aria-label={l.name}>
              <rect x={build.deck[0]} y={build.deck[1]} width={pallet.size[0]} height={pallet.size[1]} class="palet-deck" />
              {l.pieces.map((p, i) => <rect key={i} x={p.x} y={p.y} width={p.w} height={p.d} fill={ink(0)} class="palet-box" />)}
            </svg>
            <figcaption>{l.name}</figcaption>
          </figure>
        ))}
      </div>
      <figure class="palet-side">
        <svg viewBox={`-12 -12 ${L + 24} ${H + 24}`} role="img" aria-label="Paletin yandan görünüşü">
          <rect x={build.deck[0]} y={H - pallet.size[2]} width={pallet.size[0]} height={pallet.size[2]} class="palet-wood" />
          {/* The far ones first, so that the near ones cover them. */}
          {pieces.sort((a, b) => b.y - a.y).map((p, i) => <rect key={i} x={p.x} y={H - p.z - p.h} width={p.w} height={p.h} fill={ink(0)} class="palet-box" />)}
        </svg>
        <figcaption>Uzun kenardan görünüş</figcaption>
      </figure>
    </div>
  )
}
