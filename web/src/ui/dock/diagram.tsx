// Small drawings next to the words: one piece with its measurements, the block with its counts,
// both as seen from the doors, and the handling marks.
import type { ComponentChildren } from 'preact'
import { ink } from '../../data/palette'
import type { Kind, Vec3 } from '../../model'
import type { Talk } from './say'
import type { Step } from './steps'

const tint = (hex: string, k: number) => `color-mix(in srgb, ${hex}, ${k < 0 ? '#1a1a30' : '#fff'} ${Math.abs(k) * 100}%)`

interface Figure {
  /** One piece: along the vehicle, across, up. */
  unit: Vec3
  n: Vec3
  color: number
  kind: Kind
  /** Goods right of the middle show their left side to a person at the doors. */
  fromRight: boolean
  /** Written along the edges in the order of `n`. */
  labels: [string, string, string]
  w: number
  h: number
  label: string
  small?: boolean
}

/** The side towards the doors is drawn undistorted, the depth runs up at an angle. */
export function Figure({ unit, n, color, kind, fromRight, labels, w, h, label, small }: Figure) {
  const [L, W, H] = [0, 1, 2].map(a => unit[a] * n[a])
  // Long rows are drawn shorter; the side one works at stays large.
  const deep = Math.min(L * 0.5, 1.2 * Math.max(W, H))
  const run = deep * 0.82, rise = deep * 0.57
  const font = small ? 15 : 21, pad = { side: font * 0.62 * Math.max(1, labels[2].length) + 12, below: font + 8, end: 6 }
  // The number along the depth sits outside the lower edge of the side.
  const tail = font * 0.6 * labels[0].length + 4
  const k = Math.min((w - pad.side - pad.end) / (W + run), (w - pad.side - tail - 8) / (W + run * 0.62), (h - pad.below - 3) / (H + rise))
  const x0 = pad.side + Math.max(0, w - pad.side - pad.end - (W + run) * k) / 2, y0 = h - pad.below
  const X = (y: number, d: number) => { const x = x0 + (y * W + d * run) * k; return fromRight ? w - x : x }
  const Y = (z: number, d: number) => y0 - (z * H + d * rise) * k
  const p = (y: number, z: number, d: number) => `${X(y, d).toFixed(1)} ${Y(z, d).toFixed(1)}`
  const face = (c: string, ...q: [number, number, number][]) => <path d={`M${q.map(a => p(...a)).join('L')}Z`} fill={c} class="dock-face" />
  const c = ink(color), cuts: string[] = []
  const cut = (count: number, size: number, from: (t: number) => string, to: (t: number) => string) => {
    if ((size * k) / count > 3) for (let i = 1; i < count; i++) cuts.push(`M${from(i / count)}L${to(i / count)}`)
  }
  cut(n[1], W, t => p(t, 0, 0), t => p(t, 1, 0)); cut(n[1], W, t => p(t, 1, 0), t => p(t, 1, 1))
  cut(n[2], H, t => p(0, t, 0), t => p(1, t, 0)); cut(n[2], H, t => p(1, t, 0), t => p(1, t, 1))
  cut(n[0], deep, t => p(0, 1, t), t => p(1, 1, t)); cut(n[0], deep, t => p(1, 0, t), t => p(1, 1, t))
  const out = fromRight ? -1 : 1
  const low = Y(0, 0) + 6, off = X(0, 0) - 7 * out
  return (
    <svg class="dock-figure" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      {kind === 'drum' ? <Drums {...{ X, Y, n, c }} rx={(W * k) / n[1] / 2} ry={Math.max(2, (rise * k) / n[0] / 2)} shift={(run * k) / n[0] / 2 * out} /> : (
        <>
          {face(tint(c, 0.24), [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1])}
          {face(tint(c, -0.26), [1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1])}
          {face(c, [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0])}
          <path d={cuts.join('')} class="dock-cut" />
        </>
      )}
      <path class="dock-measure" d={`M${X(0, 0)} ${low}H${X(1, 0)}M${X(0, 0)} ${low - 3}v6M${X(1, 0)} ${low - 3}v6M${off} ${Y(0, 0)}V${Y(1, 0)}M${off - 3} ${Y(0, 0)}h6M${off - 3} ${Y(1, 0)}h6`} />
      <g class="dock-number" font-size={font}>
        <text x={(X(0, 0) + X(1, 0)) / 2} y={low + font * 0.92} text-anchor="middle">{labels[1]}</text>
        <text x={off - 5 * out} y={(Y(0, 0) + Y(1, 0)) / 2 + font * 0.34} text-anchor={fromRight ? 'start' : 'end'}>{labels[2]}</text>
        <text x={X(1, 0.5) + 6 * out} y={Y(0, 0.5) + font * 0.72} text-anchor={fromRight ? 'end' : 'start'}>{labels[0]}</text>
      </g>
    </svg>
  )
}

/** Drums one by one from the front wall to the doors, so that the near ones cover the far ones. */
function Drums({ X, Y, n, c, rx, ry, shift }: { X: (y: number, d: number) => number; Y: (z: number, d: number) => number; n: Vec3; c: string; rx: number; ry: number; shift: number }) {
  const all = []
  for (let i = Math.min(n[0], 40) - 1; i >= 0; i--) for (let z = 0; z < Math.min(n[2], 12); z++) for (let y = 0; y < Math.min(n[1], 24); y++) {
    const x = X((y + 0.5) / n[1], i / n[0]) + shift, bottom = Y(z / n[2], (i + 0.5) / n[0]), top = Y((z + 1) / n[2], (i + 0.5) / n[0])
    all.push(
      <g key={`${i}.${z}.${y}`} class="dock-face">
        <path d={`M${x - rx} ${top}V${bottom}a${rx} ${ry} 0 0 0 ${2 * rx} 0V${top}z`} fill={c} />
        <ellipse cx={x} cy={top} rx={rx} ry={ry} fill={tint(c, 0.3)} />
      </g>,
    )
  }
  return <>{all}</>
}

// Shapes drawn for this program after published descriptions of the usual handling marks.
// They are always black on white, as on a carton.
const MARKS = {
  up: { box: '0 0 72.9 100', d: 'M0,93.2h72.9v6.8h-72.9zM15.3,0L29.15,23.8L18.7,23.8L18.7,89.8L11.9,89.8L11.9,23.8L1.45,23.8zM57.6,0L71.45,23.8L61,23.8L61,89.8L54.2,89.8L54.2,23.8L43.75,23.8z' },
  none: { box: '0 0 62.4 100', d: 'M11.1,11.1h40.3v40.3h-40.3zM14.1,14.1v34.3h34.3v-34.3zM0,3.32L59.08,62.4L62.4,59.08L3.32,0zM59.08,0L0,59.08L3.32,62.4L62.4,3.32zM11.1,59.9h40.3v40.1h-40.3z' },
  limit: { box: '-6 0 48 100', d: 'M14.4,37.36L21.6,37.36L21.6,43.84L27.72,43.84L18,53.92L8.28,43.84L14.4,43.84zM0,57.52h36v2.52h-36zM1.4,64h33.2a1.4,1.4 0 0 1 1.4,1.4v33.2a1.4,1.4 0 0 1 -1.4,1.4h-33.2a1.4,1.4 0 0 1 -1.4,-1.4v-33.2a1.4,1.4 0 0 1 1.4,-1.4z' },
} as const

function Mark({ name, children, text }: { name?: keyof typeof MARKS; text?: string; children: ComponentChildren }) {
  const m = name && MARKS[name]
  return (
    <li>
      {m && <svg class="dock-mark" viewBox={m.box} aria-hidden="true"><path d={m.d} fill-rule="evenodd" />{text && <text x="18" y="28" text-anchor="middle">{text}</text>}</svg>}
      <span>{children}</span>
    </li>
  )
}

/** What has to be minded with these goods. Only what applies is shown. */
export function Marks({ step: { item, turned }, t }: { step: Step; t: Talk }) {
  const w = t.w
  const marks = [
    item.turn !== 'any' && item.kind !== 'pallet' && <Mark name="up">{w.upright}</Mark>,
    turned && <Mark>{w[turned]}</Mark>,
    item.topLoad === 0 && <Mark name="none">{w.noStack}</Mark>,
    !!item.topLoad && <Mark name="limit" text={`${Math.floor(item.topLoad)}`}>{t.put(w.limit, t.kg(Math.floor(item.topLoad)))}</Mark>,
    item.floorOnly && <Mark>{w.ground}</Mark>,
  ].filter(Boolean)
  return marks.length ? <ul class="dock-marks">{marks}</ul> : null
}
