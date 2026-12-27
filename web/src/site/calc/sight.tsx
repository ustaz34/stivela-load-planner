// The loaded vehicle as one flat picture: from the left and from behind, below them from above.
// It fills the width it gets and needs no script, so it stands in the written page as well.
import { ink } from '../../data/palette'
import { flat, flatSize, type FlatView } from '../../draw/flat'
import { strings } from '../../i18n'
import type { Group, Vec3 } from '../../model'

const words = strings({
  tr: { views: 'Üstte yandan ve arkadan, altta üstten görünüş. Ön duvar solda, kapı sağda.' },
  en: { views: 'Above: side and rear. Below: top view. Front wall on the left, doors on the right.' },
  de: { views: 'Oben Seiten- und Rückansicht, unten Draufsicht. Stirnwand links, Türen rechts.' },
})

export function Sight({ inner, groups, colors = [0], label }: { inner: Vec3; groups: Group[]; /** Inks of the goods, by their index in the load (data/palette.ts). */ colors?: readonly number[]; label: string }) {
  const [L, W, H] = inner, gap = Math.max(320, L * 0.035), edge = gap * 0.8
  const views: [FlatView, number, number][] = [['side', edge, edge], ['rear', edge + L + gap, edge], ['top', edge, edge + H + gap]]
  return (
    <figure class="sight">
      <svg viewBox={`0 0 ${Math.round(L + W + gap + 2 * edge)} ${Math.round(H + W + gap + 2 * edge)}`} role="img" aria-label={label}>
        {views.map(([view, x, y]) => <One key={view} view={view} x={x} y={y} inner={inner} groups={groups} colors={colors} />)}
      </svg>
      <figcaption>{words().views}</figcaption>
    </figure>
  )
}

function One({ view, x, y, inner, groups, colors }: { view: FlatView; x: number; y: number; inner: Vec3; groups: Group[]; colors: readonly number[] }) {
  const [w, h] = flatSize(view, inner), least = inner[0] / 130
  return (
    <g transform={`translate(${Math.round(x)} ${Math.round(y)})`}>
      <rect width={w} height={h} class="sight-hold" />
      {flat(view, groups, inner).map(r => {
        const lines = []
        // Lines closer than a few pixels would only turn the block grey.
        if (r.w / r.nx > least) for (let i = 1; i < r.nx; i++) lines.push(`M${Math.round(r.x + (r.w * i) / r.nx)} ${r.y}v${r.h}`)
        if (r.h / r.ny > least) for (let i = 1; i < r.ny; i++) lines.push(`M${r.x} ${Math.round(r.y + (r.h * i) / r.ny)}h${r.w}`)
        return (
          <g key={r.group}>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={ink(colors[r.item] ?? r.item)} class="sight-block" />
            {lines.length > 0 && <path d={lines.join('')} class="sight-pieces" />}
          </g>
        )
      })}
    </g>
  )
}
