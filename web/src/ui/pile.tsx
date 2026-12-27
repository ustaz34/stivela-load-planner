// A finished pallet with what stands on it, as a small picture.
import type { Built, Vec3 } from '../model'
import { ink } from '../data/palette'
import { pile, pileSize } from '../draw/pile'

const LIGHT = { top: 0.2, left: 0, right: -0.26 } as const
const tone = (c: string, k: number) => (k ? `color-mix(in srgb, ${c}, ${k < 0 ? '#1a1a30' : '#fff'} ${Math.abs(k) * 100}%)` : c)
const path = (v: number[], close: boolean) => { let d = ''; for (let i = 0; i < v.length; i += 2) d += `${i % 4 && !close ? 'L' : close && i ? 'L' : 'M'}${v[i].toFixed(0)} ${v[i + 1].toFixed(0)}`; return close ? d + 'Z' : d }

export function Pile({ size, built, room = size }: { size: Vec3; built: Built; /** Pictures beside each other share one room, so that they have one scale. */ room?: Vec3 }) {
  const [W, H] = pileSize(room), [w, h] = pileSize(size)
  return (
    <svg class="pile" viewBox={`-14 -14 ${(W + 28).toFixed(0)} ${(H + 28).toFixed(0)}`} aria-hidden="true">
      <g transform={`translate(${((W - w) / 2).toFixed(0)} ${(H - h).toFixed(0)})`} stroke-linejoin="round">
        {pile(size, built).map((a, i) => {
          const c = a.group < 0 ? '#b98d5c' : ink(built.goods[built.groups[a.group].item].color)
          return (
            <g key={i}>
              <path d={path(a.at, true)} fill={tone(c, LIGHT[a.side])} stroke={tone(c, -0.55)} stroke-width={a.group < 0 ? 4 : 9} />
              {a.joints.length > 0 && <path d={path(a.joints, false)} stroke={tone(c, -0.42)} stroke-width="5" fill="none" />}
            </g>
          )
        })}
      </g>
    </svg>
  )
}
