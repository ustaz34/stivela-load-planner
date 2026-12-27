//! How many boxes of one kind fit into a hold, and how they lie.
//!
//! The floor is divided by cuts that run from edge to edge, and every part is divided
//! again in the same way. Where such cuts leave room for one more box, the smallest
//! pattern they cannot make is tried as well: a pinwheel of four blocks around a fifth.
//! All parts are solved once, on a grid of positions that rows of boxes can reach.
//!
//! What stands on a part of the floor is a stack. Every layer of it lies on one face of
//! the box, and a layer lying on another face is only put on boxes that cover the floor
//! below it without a gap, so the whole base of every box is supported.

use crate::model::Group;
use std::cmp::Reverse;

/// How closely to look. More positions cost time and rarely find more boxes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Effort {
    /// Most positions for cuts along the hold and across it.
    pub grid: [usize; 2],
    /// Parts of the floor up to this many positions long and wide are searched for pinwheels.
    pub wheels: usize,
}

impl Effort {
    /// For one answer.
    pub const FULL: Effort = Effort { grid: [96, 56], wheels: 20 };
    /// For comparing hundreds of boxes with each other.
    pub const QUICK: Effort = Effort { grid: [40, 26], wheels: 10 };
}

/// One face of the box that may point down.
#[derive(Clone, Copy, Debug)]
struct Face {
    /// Height of a layer.
    h: i32,
    /// Footprints, along the hold and across it. The second equals the first when the box
    /// may not be turned on the floor.
    ways: [[i32; 2]; 2],
    foot: i64,
    /// Most layers of this face alone.
    most: i32,
}

/// Layers on different faces, from the bottom up.
#[derive(Clone, Copy, Debug)]
struct Stack {
    faces: [u8; 3],
    layers: [i32; 3],
    kinds: u8,
    /// Height filled.
    used: i32,
}

impl Stack {
    /// This stack with the given layers and as many as possible of kind `k`, if every box can
    /// carry what is above it. The load is spread evenly over the top of a box, as in the
    /// engine.
    fn filled(self, layers: [i32; 3], k: usize, faces: &[Face], height: i32, carry: f64) -> Option<Stack> {
        let kinds = self.kinds as usize;
        let face = |m: usize| &faces[self.faces[m] as usize];
        let fill = |l: &[i32; 3]| (0..kinds).map(|m| l[m] as i64 * face(m).h as i64).sum::<i64>();
        // Boxes that each box of kind `m` has on top, besides those of kind `m` itself.
        let above = |l: &[i32; 3], m: usize| (m + 1..kinds).map(|n| l[n] as f64 * face(m).foot as f64 / face(n).foot as f64).sum::<f64>();
        let mut l = layers;
        l[k] = 0;
        let mut most = (height as i64 - fill(&l)).max(0) as f64 / face(k).h as f64;
        most = most.min(carry + 1.0 - above(&l, k));
        for m in 0..k {
            most = most.min((carry + 1.0 - l[m] as f64 - above(&l, m)) * face(k).foot as f64 / face(m).foot as f64);
        }
        l[k] = most.max(0.0) as i32;
        let holds = (0..kinds).all(|m| (l[m] - 1) as f64 + above(&l, m) <= carry);
        (l[k] > 0 && holds).then(|| Stack { layers: l, used: fill(&l) as i32, ..self })
    }
}

/// Where the first layers of a stack leave a surface without gaps for the next ones.
#[derive(Clone, Copy, Debug)]
enum Base {
    /// They cover the whole part.
    Whole,
    /// Rows of both footprints side by side along the hold, `n` and `m` boxes long. They
    /// end at different depths; the surface reaches as far as the shorter ones.
    Along { n: i32, m: i32 },
    /// The same across the hold.
    Across { n: i32, m: i32 },
}

#[derive(Clone, Copy, Debug)]
struct Tower {
    base: Base,
    stack: Stack,
    /// Part of the floor the upper layers use, as grid positions.
    top: [usize; 2],
}

/// A length filled exactly by rows of both footprints of a face.
#[derive(Clone, Copy, Debug)]
struct Mix {
    at: u16,
    n: i32,
    m: i32,
}

/// What rows of both footprints reach across a given width: boxes in each kind of row and
/// the last position both of them cover.
#[derive(Clone, Copy, Debug, Default)]
struct Reached {
    boxes: [i32; 2],
    deep: u16,
    /// One of the rows has a box more than at the position before.
    grown: bool,
}

/// The mixed rows of one face, along the hold (0) and across it (1).
#[derive(Default)]
struct Mixes {
    fills: [Vec<Mix>; 2],
    /// For every width (0) and every length (1).
    reached: [Vec<Reached>; 2],
}

impl Mixes {
    fn clear(&mut self) {
        self.fills.iter_mut().for_each(Vec::clear);
        self.reached.iter_mut().for_each(Vec::clear);
    }

    fn set(&mut self, k: usize, [p, q]: [[i32; 2]; 2], along: &Axis, across: &Axis) {
        let list = &mut self.fills[k];
        let end = *along.at.last().unwrap_or(&0);
        for n in 1..=end / p[k] {
            for m in 1..=(end - n * p[k]) / q[k] {
                if let Some(at) = along.exact(n * p[k] + m * q[k]) {
                    list.push(Mix { at: at as u16, n, m });
                }
            }
        }
        // The number of boxes grows or falls steadily from one mix of the same length to the
        // next, so only the first and the last can be the best.
        list.sort_unstable_by_key(|e| (e.at, e.n));
        let mut keep = 0;
        for i in 0..list.len() {
            if i == 0 || i + 1 == list.len() || list[i - 1].at != list[i].at || list[i + 1].at != list[i].at {
                list[keep] = list[i];
                keep += 1;
            }
        }
        list.truncate(keep);
        let o = 1 - k;
        let mut last = [0; 2];
        self.reached[k].extend(across.at.iter().map(|&w| {
            let boxes = [w / p[o], w / q[o]];
            let grown = std::mem::replace(&mut last, boxes) != boxes;
            Reached { boxes, deep: across.below((boxes[0] * p[o]).min(boxes[1] * q[o])) as u16, grown }
        }));
    }

    fn at(&self, k: usize, i: usize) -> &[Mix] {
        let list = &self.fills[k];
        let from = list.partition_point(|e| (e.at as usize) < i);
        let len = list[from..].iter().take_while(|e| e.at as usize == i).count();
        &list[from..from + len]
    }
}

/// Positions along one axis at which a cut can be useful.
#[derive(Default)]
struct Axis {
    at: Vec<i32>,
    /// Index of the last position not beyond a given length.
    rank: Vec<u16>,
    /// No reachable position was left out.
    complete: bool,
}

impl Axis {
    #[inline]
    fn below(&self, len: i32) -> usize {
        self.rank[len as usize] as usize
    }

    #[inline]
    fn exact(&self, len: i32) -> Option<usize> {
        let k = *self.rank.get(len as usize)? as usize;
        (self.at[k] == len).then_some(k)
    }

    fn end(&self) -> usize {
        self.at.len() - 1
    }

    /// All sums of `sides` up to `cap` if they are few enough. Otherwise the ones that
    /// matter most: whole rows of one side, and positions close to either end.
    fn set(&mut self, sides: &[i32], cap: i32, budget: usize, reach: &mut Reach) {
        reach.set(sides, cap);
        self.at.clear();
        self.complete = reach.count() <= budget.max(8);
        if self.complete {
            self.at.extend(reach.iter());
        } else {
            let budget = budget.max(8);
            let last = reach.below(cap);
            let mut rows: Vec<i32> = Vec::new();
            for &d in sides {
                rows.extend((1..=cap / d).map(|k| k * d));
            }
            rows.sort_unstable();
            rows.dedup();
            self.at.extend([0, last]);
            if rows.len() <= budget / 2 {
                self.at.extend(&rows);
            } else {
                self.at.extend(rows.iter().take(budget / 4));
                self.at.extend(rows.iter().rev().take(budget / 4));
            }
            self.at.sort_unstable();
            self.at.dedup();
            let mut taken = std::mem::take(&mut reach.taken);
            taken.clear();
            taken.resize(cap as usize + 1, false);
            for &p in &self.at {
                taken[p as usize] = true;
            }
            let mut n = self.at.len();
            for p in reach.iter().skip(1) {
                for q in [p, reach.below(last - p)] {
                    if n < budget && !std::mem::replace(&mut taken[q as usize], true) {
                        self.at.push(q);
                        n += 1;
                    }
                }
                if n >= budget {
                    break;
                }
            }
            reach.taken = taken;
            self.at.sort_unstable();
        }
        self.rank.clear();
        self.rank.resize(cap as usize + 1, self.end() as u16);
        for (k, w) in self.at.windows(2).enumerate() {
            self.rank[w[0] as usize..w[1] as usize].fill(k as u16);
        }
    }
}

/// The lengths that rows of boxes can have, one bit per millimetre.
#[derive(Default)]
struct Reach {
    bits: Vec<u64>,
    tmp: Vec<u64>,
    taken: Vec<bool>,
}

impl Reach {
    fn set(&mut self, sides: &[i32], cap: i32) {
        let words = cap as usize / 64 + 1;
        self.bits.clear();
        self.bits.resize(words, 0);
        self.tmp.clear();
        self.tmp.resize(words, 0);
        self.bits[0] = 1;
        for &d in sides {
            // Doubling the step adds every multiple of the side.
            let mut s = d as usize;
            while s <= cap as usize {
                let (w, b) = (s / 64, s % 64);
                for i in w..words {
                    let mut v = self.bits[i - w] << b;
                    if b > 0 && i > w {
                        v |= self.bits[i - w - 1] >> (64 - b);
                    }
                    self.tmp[i] = v;
                }
                for i in w..words {
                    self.bits[i] |= self.tmp[i];
                }
                s *= 2;
            }
        }
        let tail = (cap as usize + 1) % 64;
        if tail > 0 {
            self.bits[words - 1] &= (1 << tail) - 1;
        }
    }

    fn count(&self) -> usize {
        self.bits.iter().map(|w| w.count_ones() as usize).sum()
    }

    fn iter(&self) -> impl Iterator<Item = i32> + '_ {
        self.bits.iter().enumerate().flat_map(|(k, &w)| {
            let mut w = w;
            std::iter::from_fn(move || {
                (w != 0).then(|| {
                    let b = w.trailing_zeros();
                    w &= w - 1;
                    (k * 64) as i32 + b as i32
                })
            })
        })
    }

    /// Longest reachable length not beyond `c`.
    fn below(&self, c: i32) -> i32 {
        let (mut k, b) = (c as usize / 64, c as usize % 64);
        let mut w = self.bits[k] & (u64::MAX >> (63 - b));
        while w == 0 {
            k -= 1;
            w = self.bits[k];
        }
        (k * 64) as i32 + 63 - w.leading_zeros() as i32
    }
}

/// Integers a table can hold. Sixteen bits are enough for one layer and let the processor
/// handle eight parts at once.
trait Count: Copy + Ord + Default + std::ops::Add<Output = Self> + Into<i32> {}
impl Count for i16 {}
impl Count for i32 {}

/// A pinwheel, as grid positions: two along the hold, two across it.
#[derive(Clone, Copy, Debug)]
struct Wheel {
    part: [u16; 2],
    x: [u16; 2],
    y: [u16; 2],
}

/// Best number of boxes for every part of the floor: one row per length, one column per
/// width.
#[derive(Default)]
struct Table<N> {
    cols: usize,
    f: Vec<N>,
    wheels: Vec<Wheel>,
}

impl<N: Count> Table<N> {
    #[inline]
    fn row(&self, i: usize) -> &[N] {
        &self.f[i * self.cols..(i + 1) * self.cols]
    }

    #[inline]
    fn get(&self, i: usize, j: usize) -> i32 {
        self.f[i * self.cols + j].into()
    }
}

/// Working memory for filling a table.
#[derive(Default)]
struct Rows<N> {
    cur: Vec<N>,
    cut: Vec<N>,
    /// Lengths that are not the sum of two others.
    lead: Vec<u16>,
    /// The same for widths, within the current row.
    side: Vec<(i32, N)>,
    /// Lengths and widths at which a row of boxes ends.
    fresh: [Vec<u16>; 2],
    blades: Blades<N>,
}

/// Working memory for the pinwheel search.
#[derive(Default)]
struct Blades<N> {
    /// Blocks along the near edge and the far edge, one row per length.
    near: Vec<N>,
    far: Vec<N>,
    a: Vec<N>,
    b: Vec<N>,
    /// For every pair of widths the column of their difference.
    gaps: Vec<u16>,
    /// The block in the middle for every length and pair of widths.
    middle: Vec<N>,
}

/// Fills a table. `ends` tells whether a row of boxes can end at a length (0) or width
/// (1); parts that end elsewhere hold no more than the next smaller one. `leaf` raises a
/// row to what a single tower on each part can hold. `bound` limits what a part can hold
/// and is only asked for parts small enough to be searched for pinwheels.
fn fill<N: Count>(
    t: &mut Table<N>,
    (x, y): (&Axis, &Axis),
    r: &mut Rows<N>,
    wheels: usize,
    ends: impl Fn(usize, usize) -> bool,
    mut leaf: impl FnMut(usize, &mut [N]),
    bound: impl Fn(i32, i32) -> i32,
) {
    let (rows, cols) = (x.at.len(), y.at.len());
    t.cols = cols;
    t.f.clear();
    t.f.resize(rows * cols, N::default());
    t.wheels.clear();
    r.cur.clear();
    r.cur.resize(cols, N::default());
    r.lead.clear();
    let [fresh, across] = &mut r.fresh;
    fresh.clear();
    across.clear();
    if wheels > 0 {
        across.extend((1..cols).filter(|&j| ends(1, j)).map(|j| j as u16));
        let b = &mut r.blades;
        let at = |j: u16| y.at[j as usize];
        b.gaps.clear();
        for &p in across.iter() {
            b.gaps.extend(across.iter().map(|&q| y.below((at(q) - at(p)).max(0)) as u16));
        }
        b.middle.clear();
        b.middle.resize(b.gaps.len(), N::default());
    }
    for i in 1..rows {
        let (done, rest) = t.f.split_at_mut(i * cols);
        let done = &*done;
        if !ends(0, i) {
            rest[..cols].copy_from_slice(&done[(i - 1) * cols..]);
            if i < wheels {
                let (m, n) = (&mut r.blades.middle, r.blades.gaps.len());
                m.extend_from_within(m.len() - n..);
            }
            continue;
        }
        let len = x.at[i];
        let cur = &mut r.cur[..];
        cur.copy_from_slice(&done[(i - 1) * cols..]);
        for &k in &r.lead {
            let k = k as usize;
            if 2 * x.at[k] > len {
                break;
            }
            let o = x.below(len - x.at[k]);
            let (a, b) = (&done[k * cols..(k + 1) * cols], &done[o * cols..(o + 1) * cols]);
            for ((c, &a), &b) in cur.iter_mut().zip(a).zip(b) {
                *c = (*c).max(a + b);
            }
        }
        r.cut.clear();
        r.cut.extend_from_slice(cur);
        leaf(i, cur);
        r.side.clear();
        let mut small = 0;
        let mut last = N::default();
        for j in 1..cols {
            let wide = y.at[j];
            let mut best = last;
            for &(q, v) in &r.side {
                if 2 * q > wide {
                    break;
                }
                best = best.max(v + cur[y.below(wide - q)]);
            }
            let mut v = best.max(cur[j]);
            if across.get(small) == Some(&(j as u16)) {
                if i <= wheels && (j <= wheels || j + 1 == cols) {
                    let most = bound(len, wide);
                    if v.into() < most
                        && let Some((w, wheel)) = pinwheel(done, (x, y), (fresh, across, small), (i, j), (v, most), &mut r.blades)
                    {
                        v = w;
                        t.wheels.push(wheel);
                    }
                }
                small += 1;
            }
            cur[j] = v;
            if v > best {
                r.side.push((wide, v));
            }
            last = v;
        }
        if cur.iter().zip(&r.cut).any(|(a, b)| a > b) {
            r.lead.push(i as u16);
        }
        fresh.push(i as u16);
        if i < wheels {
            r.blades.middle.extend(r.blades.gaps.iter().map(|&k| cur[k as usize]));
        }
        rest[..cols].copy_from_slice(cur);
    }
}

/// Looks for four blocks around a fifth that beat `best` on one part of the floor.
///
/// The blocks are, with `x1 < x2` and `y1 < y2`: `x2` by `y1` at the bottom left, the
/// rest of the length by `y2` at the bottom right, the rest of the length after `x1` by
/// the rest of the width after `y2` at the top right, `x1` by the rest of the width after
/// `y1` at the top left, and what is left in the middle.
fn pinwheel<N: Count>(
    f: &[N],
    (x, y): (&Axis, &Axis),
    (long, across, w): (&[u16], &[u16], usize),
    (i, j): (usize, usize),
    (best, bound): (N, i32),
    s: &mut Blades<N>,
) -> Option<(N, Wheel)> {
    if w < 2 || long.len() < 2 {
        return None;
    }
    let (cols, all) = (y.at.len(), across.len());
    let across = &across[..w];
    let (len, wide) = (x.at[i], y.at[j]);
    // The widths that matter, read from both edges, so that the loops below run straight
    // ahead.
    s.near.clear();
    s.far.clear();
    for r in f[..i * cols].chunks_exact(cols) {
        s.near.extend(across.iter().map(|&k| r[k as usize]));
        s.far.extend(across.iter().map(|&k| r[y.below(wide - y.at[k as usize])]));
    }
    let near = |k: usize| &s.near[k * w..(k + 1) * w];
    let far = |k: usize| &s.far[k * w..(k + 1) * w];
    let (a, b) = (&mut s.a, &mut s.b);
    a.clear();
    a.resize(w, N::default());
    b.clear();
    b.resize(w, N::default());
    let mut best = best;
    let mut found = None;
    for (n, &p) in long.iter().enumerate() {
        let x1 = x.at[p as usize];
        for &q in &long[n + 1..] {
            let x2 = x.at[q as usize];
            // The rest is the same pattern turned by half a circle.
            if x1 + x2 > len {
                break;
            }
            let (r1, r2) = (x.below(len - x1), x.below(len - x2));
            let mid = &s.middle[x.below(x2 - x1) * all * all..][..all * all];
            let (mut ma, mut mb) = (N::default(), N::default());
            for ((a, &u), &v) in a.iter_mut().zip(far(p as usize)).zip(near(q as usize)) {
                *a = u + v;
                ma = ma.max(*a);
            }
            for ((b, &u), &v) in b.iter_mut().zip(far(r1)).zip(near(r2)) {
                *b = u + v;
                mb = mb.max(*b);
            }
            let most = mid[w - 1];
            if ma + mb + most <= best {
                continue;
            }
            for (k1, &u) in a.iter().enumerate() {
                if u + mb + most <= best {
                    continue;
                }
                let (v, m) = (&b[k1 + 1..], &mid[k1 * all + k1 + 1..k1 * all + w]);
                let top = v.iter().zip(m).fold(N::default(), |t, (&v, &m)| t.max(v + m));
                if u + top > best {
                    let k2 = k1 + 1 + v.iter().zip(m).position(|(&v, &m)| v + m == top).unwrap_or(0);
                    best = u + top;
                    found = Some(Wheel { part: [i as u16, j as u16], x: [p, q], y: [across[k1], across[k2]] });
                    if best.into() >= bound {
                        return found.map(|w| (best, w));
                    }
                }
            }
        }
    }
    found.map(|w| (best, w))
}

/// A count no arrangement can beat. Much faster than a count, so sizes that cannot win
/// need not be looked at.
pub fn bound(hold: [i32; 3], ways: &[[i32; 3]], carry: f64) -> u32 {
    let fit: Vec<&[i32; 3]> = ways.iter().filter(|o| (0..3).all(|k| o[k] <= hold[k] && o[k] > 0)).collect();
    let Some(first) = fit.first() else { return 0 };
    if fit.iter().all(|o| o[2] == first[2]) {
        let most = (hold[2] / first[2]).min(1 + (carry.max(0.0) * 1.000_01).min(1e9) as i32);
        return (barnes(hold[0], hold[1], [first[0], first[1]]) as i64 * most as i64).min(u32::MAX as i64) as u32;
    }
    let mut reach = Reach::default();
    let room: f64 = (0..3)
        .map(|k| {
            reach.set(&fit.iter().map(|o| o[k]).collect::<Vec<_>>(), hold[k]);
            reach.below(hold[k]) as f64
        })
        .product();
    let least = fit.iter().map(|o| o.iter().map(|&d| d as f64).product::<f64>()).fold(f64::INFINITY, f64::min);
    (room / least + 1e-9).min(u32::MAX as f64) as u32
}

/// Barnes' bound on the number of `a` by `b` boxes in `x` by `y`: every box is made of
/// thin bars, and the room bars of one length must waste is known exactly.
fn barnes(x: i32, y: i32, [a, b]: [i32; 2]) -> i32 {
    let (x, y) = (x as i64, y as i64);
    let bars = |a: i64| {
        let (r, s) = (x % a, y % a);
        match (x < a, y < a) {
            (true, true) => x * y,
            (true, false) => x * s,
            (false, true) => y * r,
            (false, false) => (r * s).min((a - r) * (a - s)),
        }
    };
    let foot = a as i64 * b as i64;
    let lost = bars(a as i64).max(bars(b as i64));
    ((x * y - lost) / foot) as i32
}

/// Most boxes in one layer. The tables count in sixteen bits; smaller boxes are taken in
/// bundles.
const CROWD: f64 = 32_000.0;

/// The same while looking for pinwheels, where three entries are added up.
const CROWD_WHEELS: f64 = 10_000.0;

/// Finds the arrangement. Keeps its memory between counts.
#[derive(Default)]
pub struct Search {
    hold: [i32; 3],
    faces: Vec<Face>,
    /// Least room one box takes. The gap beside it makes this depend on the face it lies on.
    volume: f64,
    /// Boxes along each side of a bundle: one unless they are tiny.
    bundle: i32,
    /// A plain grid of single boxes, when it beats the bundles.
    grid: Option<Group>,
    /// Stacks of more than one face for every bottom face, fullest first.
    stacks: [Vec<Stack>; 3],
    x: Axis,
    y: Axis,
    /// Boxes in one layer, for every face.
    layer: [Table<i16>; 3],
    /// Boxes in the whole height.
    total: Table<i32>,
    /// Best number for every length of the hold, when the grid has gaps.
    run: Vec<i32>,
    slabs: Vec<(i32, i32, u16)>,
    /// The two kind stacks among them.
    pairs: [Vec<Stack>; 3],
    mixes: [Mixes; 3],
    count: i32,
    reach: Reach,
    sums: [Reach; 2],
    narrow: Rows<i16>,
    wide: Rows<i32>,
    lanes: [Vec<i16>; 2],
}

impl Search {
    /// Most boxes found for a hold. `ways` lists the allowed orientations as length, width
    /// and height along the hold. `carry` is the number of equal boxes one box can carry.
    pub fn count(&mut self, hold: [i32; 3], ways: &[[i32; 3]], carry: f64, effort: Effort) -> u32 {
        self.count = 0;
        self.grid = None;
        let carry = carry.max(0.0) * 1.000_01;
        let ways: Vec<[i32; 3]> = ways.iter().copied().filter(|o| (0..3).all(|k| o[k] <= hold[k] && o[k] > 0)).collect();
        let crowd = |o: &[i32; 3]| hold[0] as f64 * hold[1] as f64 / (o[0] as f64 * o[1] as f64);
        let most = ways.iter().map(crowd).fold(0.0, f64::max);
        self.bundle = 1;
        if most <= CROWD_WHEELS {
            return self.boxes(hold, &ways, carry, effort);
        }
        // Among so many boxes a pinwheel makes no difference.
        let effort = Effort { wheels: 0, ..effort };
        if most <= CROWD {
            return self.boxes(hold, &ways, carry, effort);
        }
        // Either bundles, or single boxes without the faces that are too small. A bundle is as
        // strong as its boxes: they already carry each other in it.
        let m = (most / CROWD).sqrt().ceil() as i32;
        let left = (1.0 + carry) / m as f64 - 1.0;
        let large: Vec<[i32; 3]> = ways.iter().copied().filter(|o| crowd(o) <= CROWD).collect();
        let bundles: Vec<[i32; 3]> = if left >= 0.0 { ways.iter().map(|o| o.map(|d| d.saturating_mul(m))).collect() } else { vec![] };
        let single = self.boxes(hold, &large, carry, effort) as u64;
        let mut n = self.boxes(hold, &bundles, left, effort) as u64 * (m as u64).pow(3);
        self.bundle = m;
        if single > n {
            n = self.boxes(hold, &large, carry, effort) as u64;
            self.bundle = 1;
        }
        let grid = |o: &[i32; 3]| {
            let layers = ((hold[2] / o[2]) as f64).min((1.0 + carry).floor());
            Group { item: 0, pos: [0; 3], unit: *o, n: [(hold[0] / o[0]) as u32, (hold[1] / o[1]) as u32, layers as u32] }
        };
        let size = |g: &Group| g.n.iter().map(|&n| n as u64).product::<u64>();
        self.grid = ways.iter().map(grid).max_by_key(size).filter(|g| size(g) > n);
        self.grid.as_ref().map_or(n, size).min(u32::MAX as u64) as u32
    }

    fn boxes(&mut self, hold: [i32; 3], ways: &[[i32; 3]], carry: f64, effort: Effort) -> u32 {
        self.hold = hold;
        self.count = 0;
        self.faces.clear();
        for o in ways.iter().filter(|o| (0..3).all(|k| o[k] <= hold[k] && o[k] > 0)) {
            match self.faces.iter_mut().find(|f| f.h == o[2]) {
                Some(f) => f.ways[1] = [o[0], o[1]],
                None => {
                    let most = (hold[2] / o[2]).min(1 + carry.min(1e9) as i32);
                    self.faces.push(Face { h: o[2], ways: [[o[0], o[1]]; 2], foot: o[0] as i64 * o[1] as i64, most });
                }
            }
        }
        if self.faces.is_empty() {
            return 0;
        }
        self.volume = self.faces.iter().map(|f| f.foot as f64 * f.h as f64).fold(f64::INFINITY, f64::min);
        let side = |k: usize| {
            let mut v: Vec<i32> = self.faces.iter().flat_map(|f| f.ways.iter().map(move |w| w[k])).collect();
            v.sort_unstable();
            v.dedup();
            v
        };
        let (long, wide) = (side(0), side(1));
        self.x.set(&long, hold[0], effort.grid[0], &mut self.reach);
        self.y.set(&wide, hold[1], effort.grid[1], &mut self.reach);
        self.layers(effort);
        self.plan_stacks(carry);
        self.towers(effort);
        let (i, j) = (self.x.end(), self.y.end());
        self.count = self.total.get(i, j);
        self.run.clear();
        if !self.x.complete {
            self.join_slabs();
        }
        self.count as u32
    }

    /// One table per face: boxes in a single layer.
    fn layers(&mut self, effort: Effort) {
        let (x, y) = (&self.x, &self.y);
        for (face, table) in self.faces.iter().zip(&mut self.layer) {
            let [p, q] = face.ways;
            for (lane, way) in self.lanes.iter_mut().zip([p, q]) {
                lane.clear();
                lane.extend(y.at.iter().map(|&w| (w / way[1]) as i16));
            }
            for (k, axis) in [x, y].into_iter().enumerate() {
                self.sums[k].set(&[p[k], q[k]], *axis.at.last().unwrap());
            }
            let sums = &self.sums;
            let lanes = &self.lanes;
            let ends = |k: usize, i: usize| {
                let at = if k == 0 { &x.at } else { &y.at };
                sums[k].below(at[i]) > at[i - 1]
            };
            let leaf = |i: usize, row: &mut [i16]| {
                for (way, lane) in [p, q].iter().zip(lanes) {
                    let n = (x.at[i] / way[0]) as i16;
                    for (r, &c) in row.iter_mut().zip(lane) {
                        *r = (*r).max(n * c);
                    }
                }
            };
            let wheels = if p == q { 0 } else { effort.wheels };
            fill(table, (x, y), &mut self.narrow, wheels, ends, leaf, |l, w| barnes(l, w, p));
        }
    }

    /// Lists the ways to fill the height with layers on more than one face.
    ///
    /// Few layers of all faces but one, and as many of that one as fit: with thin boxes the
    /// other mixes fill the height no better.
    fn plan_stacks(&mut self, carry: f64) {
        const FEW: i32 = 10;
        let (faces, height) = (&self.faces[..], self.hold[2]);
        for b in 0..self.faces.len() {
            let list = &mut self.stacks[b];
            list.clear();
            for j in (0..faces.len()).filter(|&j| j != b) {
                let two = Stack { faces: [b as u8, j as u8, 0], layers: [0; 3], kinds: 2, used: 0 };
                for few in 1..=FEW {
                    list.extend(two.filled([few, 0, 0], 1, faces, height, carry));
                    list.extend(two.filled([0, few, 0], 0, faces, height, carry));
                }
                let Some(m) = (0..faces.len()).find(|&m| m != b && m != j) else { continue };
                let three = Stack { faces: [b as u8, j as u8, m as u8], kinds: 3, ..two };
                for p in 1..=FEW {
                    for q in 1..=FEW {
                        list.extend(three.filled([p, q, 0], 2, faces, height, carry));
                        list.extend(three.filled([p, 0, q], 1, faces, height, carry));
                        list.extend(three.filled([0, p, q], 0, faces, height, carry));
                    }
                }
            }
            // Fuller stacks first: the search over them can stop early. Of equally full ones
            // those with more layers on the face without gaps.
            list.sort_unstable_by_key(|s| (-s.used, s.kinds, s.faces, Reverse(s.layers)));
            list.dedup_by_key(|s| (s.used, s.faces));
            list.truncate(48);
            self.pairs[b].clear();
            self.pairs[b].extend(list.iter().filter(|s| s.kinds == 2).take(12));
        }
    }

    /// Boxes over the whole height for every part of the floor.
    fn towers(&mut self, effort: Effort) {
        if self.faces.len() == 1 {
            let most = self.faces[0].most;
            let t = &self.layer[0];
            self.total.cols = t.cols;
            self.total.f.clear();
            self.total.f.extend(t.f.iter().map(|&v| v as i32 * most));
            self.total.wheels.clear();
            return;
        }
        for ((face, mixes), pairs) in self.faces.iter().zip(&mut self.mixes).zip(&self.pairs) {
            mixes.clear();
            if face.ways[0] != face.ways[1] && !pairs.is_empty() {
                mixes.set(0, face.ways, &self.x, &self.y);
                mixes.set(1, face.ways, &self.y, &self.x);
            }
        }
        let mut total = std::mem::take(&mut self.total);
        let mut wide = std::mem::take(&mut self.wide);
        let leaf = |i: usize, row: &mut [i32]| {
            for (face, t) in self.faces.iter().zip(&self.layer) {
                for (r, &n) in row.iter_mut().zip(t.row(i)) {
                    *r = (*r).max(n as i32 * face.most);
                }
            }
            self.raise(i, row);
        };
        // Pinwheels of whole towers only pay off where few boxes fit.
        let wheels = effort.wheels / 2;
        let height = self.hold[2] as f64;
        let bound = |l: i32, w: i32| (l as f64 * w as f64 * height / self.volume) as i32;
        fill(&mut total, (&self.x, &self.y), &mut wide, wheels, |_, _| true, leaf, bound);
        self.total = total;
        self.wide = wide;
    }

    /// Raises one row of the tower table with stacks on more than one face.
    fn raise(&self, i: usize, row: &mut [i32]) {
        for b in 0..self.faces.len() {
            if self.stacks[b].is_empty() {
                continue;
            }
            let layer = self.layer[b].row(i);
            let foot = self.faces[b].foot;
            let len = self.x.at[i] as i64;
            for j in 1..row.len() {
                let n = layer[j];
                if n > 0
                    && n as i64 * foot == len * self.y.at[j] as i64
                    && let Some((v, _)) = self.whole(b, i, j, row[j])
                {
                    row[j] = v;
                }
            }
            // Where neither kind of row has a box more, a smaller part holds as much.
            let mixes = &self.mixes[b];
            for mix in mixes.at(0, i) {
                for j in (1..row.len()).filter(|&j| mixes.reached[0][j].grown) {
                    if let Some((v, _)) = self.uneven(b, i, j, Base::Along { n: mix.n, m: mix.m }, row[j]) {
                        row[j] = v;
                    }
                }
            }
            if mixes.reached[1].get(i).is_some_and(|r| r.grown) {
                for mix in &mixes.fills[1] {
                    let j = mix.at as usize;
                    if let Some((v, _)) = self.uneven(b, i, j, Base::Across { n: mix.n, m: mix.m }, row[j]) {
                        row[j] = v;
                    }
                }
            }
        }
    }

    /// Best stack on a part that boxes on face `b` cover without a gap, if it beats `best`.
    fn whole(&self, b: usize, i: usize, j: usize, best: i32) -> Option<(i32, Tower)> {
        let area = self.x.at[i] as f64 * self.y.at[j] as f64;
        let n = [0, 1, 2].map(|k| if k < self.faces.len() { self.layer[k].get(i, j) } else { 0 });
        let mut best = best;
        let mut found = None;
        for s in &self.stacks[b] {
            if area * s.used as f64 / self.volume < best as f64 + 0.999_999 {
                break;
            }
            let f = s.faces.map(|f| f as usize);
            let mut v = s.layers[0] * n[b] + s.layers[1] * n[f[1]];
            if s.kinds == 3 {
                // The middle layers have to be free of gaps to carry the upper ones.
                if n[f[1]] as f64 * (self.faces[f[1]].foot as f64) < area {
                    continue;
                }
                v += s.layers[2] * n[f[2]];
            }
            if v > best {
                best = v;
                found = Some(Tower { base: Base::Whole, stack: *s, top: [i, j] });
            }
        }
        found.map(|t| (best, t))
    }

    /// The same on rows that end at different depths.
    fn uneven(&self, b: usize, i: usize, j: usize, base: Base, best: i32) -> Option<(i32, Tower)> {
        let (r, n, m) = match base {
            Base::Along { n, m } => (self.mixes[b].reached[0][j], n, m),
            Base::Across { n, m } => (self.mixes[b].reached[1][i], n, m),
            Base::Whole => return None,
        };
        let count = n * r.boxes[0] + m * r.boxes[1];
        // Giving up boxes in every bottom layer is never won back above.
        if r.deep == 0 || count < self.layer[b].get(i, j) {
            return None;
        }
        let top = if matches!(base, Base::Along { .. }) { [i, r.deep as usize] } else { [r.deep as usize, j] };
        let mut best = best;
        let mut found = None;
        for s in &self.pairs[b] {
            let v = s.layers[0] * count + s.layers[1] * self.layer[s.faces[1] as usize].get(top[0], top[1]);
            if v > best {
                best = v;
                found = Some(Tower { base, stack: *s, top });
            }
        }
        found.map(|t| (best, t))
    }

    /// Lines slabs up along the hold to the millimetre. The grid skips positions in a long
    /// hold, and a slab placed after a skipped one would lose the difference.
    fn join_slabs(&mut self) {
        let end = self.y.end();
        self.slabs.clear();
        for i in 1..self.x.at.len() {
            let v = self.total.get(i, end);
            if v > self.total.get(i - 1, end) {
                self.slabs.push((self.x.at[i], v, i as u16));
            }
        }
        let len = self.hold[0] as usize;
        self.run.clear();
        self.run.resize(len + 1, 0);
        for &(s, v, _) in &self.slabs {
            let s = s as usize;
            let mut from = s;
            while from <= len {
                let (done, rest) = self.run.split_at_mut(from);
                for (r, &d) in rest.iter_mut().zip(&done[from - s..]) {
                    *r = (*r).max(d + v);
                }
                from += s;
            }
        }
        self.count = self.count.max(self.run[len]);
    }

    /// The arrangement behind the last count, as stacks of equally turned boxes.
    pub fn groups(&self) -> Vec<Group> {
        if let Some(g) = self.grid {
            return vec![g];
        }
        let mut out = self.arrangement();
        if self.bundle > 1 {
            for g in &mut out {
                g.unit = g.unit.map(|d| d / self.bundle);
                g.n = g.n.map(|n| n * self.bundle as u32);
            }
        }
        out
    }

    fn arrangement(&self) -> Vec<Group> {
        let mut out = Vec::new();
        if self.count == 0 {
            return out;
        }
        let end = self.y.end();
        if self.total.get(self.x.end(), end) == self.count {
            self.write_part(self.x.end(), end, [0, 0], &mut out);
            return out;
        }
        let mut left = self.hold[0];
        let mut at = 0;
        while self.run[left as usize] > 0 {
            let v = self.run[left as usize];
            if self.run[left as usize - 1] == v {
                left -= 1;
                continue;
            }
            let &(s, _, i) = self
                .slabs
                .iter()
                .find(|&&(s, w, _)| s <= left && self.run[(left - s) as usize] + w == v)
                .expect("every length is made of slabs");
            self.write_part(i as usize, end, [at, 0], &mut out);
            at += s;
            left -= s;
        }
        out
    }

    /// Writes out the towers on one part of the floor.
    fn write_part(&self, i: usize, j: usize, at: [i32; 2], out: &mut Vec<Group>) {
        let t = &self.total;
        let (i, j) = smallest(t, i, j);
        let v = t.get(i, j);
        if v == 0 {
            return;
        }
        for (k, face) in self.faces.iter().enumerate() {
            if self.layer[k].get(i, j) * face.most == v {
                self.write_layer(k, i, j, at, 0, face.most, out);
                return;
            }
        }
        for b in 0..self.faces.len() {
            let whole = self.layer[b].get(i, j) as i64 * self.faces[b].foot == self.x.at[i] as i64 * self.y.at[j] as i64;
            let mut tower = if whole { self.whole(b, i, j, v - 1) } else { None };
            for mix in self.mixes[b].at(0, i) {
                tower = tower.or_else(|| self.uneven(b, i, j, Base::Along { n: mix.n, m: mix.m }, v - 1));
            }
            for mix in self.mixes[b].at(1, j) {
                tower = tower.or_else(|| self.uneven(b, i, j, Base::Across { n: mix.n, m: mix.m }, v - 1));
            }
            if let Some((_, tower)) = tower.filter(|t| t.0 == v) {
                self.write_tower(&tower, i, j, at, out);
                return;
            }
        }
        if let Some(w) = t.wheels.iter().find(|w| w.part == [i as u16, j as u16]) {
            for (p, q, d) in self.blades(w) {
                self.write_part(p, q, [at[0] + d[0], at[1] + d[1]], out);
            }
            return;
        }
        let (first, second, d) = split(t, &self.x, &self.y, i, j);
        self.write_part(first[0], first[1], at, out);
        self.write_part(second[0], second[1], [at[0] + d[0], at[1] + d[1]], out);
    }

    fn write_tower(&self, t: &Tower, i: usize, j: usize, at: [i32; 2], out: &mut Vec<Group>) {
        let s = &t.stack;
        let b = s.faces[0] as usize;
        let [p, q] = self.faces[b].ways;
        let h = self.faces[b].h;
        let (len, wide) = (self.x.at[i], self.y.at[j]);
        let mut put = |x: i32, y: i32, way: [i32; 2], n: [i32; 2]| {
            out.push(Group {
                item: 0,
                pos: [at[0] + x, at[1] + y, 0],
                unit: [way[0], way[1], h],
                n: [n[0] as u32, n[1] as u32, s.layers[0] as u32],
            });
        };
        match t.base {
            Base::Whole => self.write_layer(b, i, j, at, 0, s.layers[0], out),
            Base::Along { n, m } => {
                put(0, 0, p, [n, wide / p[1]]);
                put(n * p[0], 0, q, [m, wide / q[1]]);
            }
            Base::Across { n, m } => {
                put(0, 0, p, [len / p[0], n]);
                put(0, n * p[1], q, [len / q[0], m]);
            }
        }
        let mut z = s.layers[0] * h;
        for k in 1..s.kinds as usize {
            let f = s.faces[k] as usize;
            self.write_layer(f, t.top[0], t.top[1], at, z, s.layers[k], out);
            z += s.layers[k] * self.faces[f].h;
        }
    }

    /// Writes out `layers` equal layers on face `k`, starting at height `z`.
    #[allow(clippy::too_many_arguments)]
    fn write_layer(&self, k: usize, i: usize, j: usize, at: [i32; 2], z: i32, layers: i32, out: &mut Vec<Group>) {
        let t = &self.layer[k];
        let (i, j) = smallest(t, i, j);
        let v = t.get(i, j);
        if v == 0 {
            return;
        }
        let face = &self.faces[k];
        for way in face.ways {
            let n = [self.x.at[i] / way[0], self.y.at[j] / way[1]];
            if n[0] * n[1] == v {
                let unit = [way[0], way[1], face.h];
                out.push(Group { item: 0, pos: [at[0], at[1], z], unit, n: [n[0] as u32, n[1] as u32, layers as u32] });
                return;
            }
        }
        if let Some(w) = t.wheels.iter().find(|w| w.part == [i as u16, j as u16]) {
            for (p, q, d) in self.blades(w) {
                self.write_layer(k, p, q, [at[0] + d[0], at[1] + d[1]], z, layers, out);
            }
            return;
        }
        let (first, second, d) = split(t, &self.x, &self.y, i, j);
        self.write_layer(k, first[0], first[1], at, z, layers, out);
        self.write_layer(k, second[0], second[1], [at[0] + d[0], at[1] + d[1]], z, layers, out);
    }

    /// The five blocks of a pinwheel as grid positions, with the corner each starts at.
    fn blades(&self, w: &Wheel) -> [(usize, usize, [i32; 2]); 5] {
        let (x, y) = (&self.x, &self.y);
        let (len, wide) = (x.at[w.part[0] as usize], y.at[w.part[1] as usize]);
        let [x1, x2] = w.x.map(|k| x.at[k as usize]);
        let [y1, y2] = w.y.map(|k| y.at[k as usize]);
        [
            (x.below(x2), y.below(y1), [0, 0]),
            (x.below(len - x2), y.below(y2), [x2, 0]),
            (x.below(len - x1), y.below(wide - y2), [x1, y2]),
            (x.below(x1), y.below(wide - y1), [0, y1]),
            (x.below(x2 - x1), y.below(y2 - y1), [x1, y1]),
        ]
    }
}

/// The smallest part that already holds as many boxes.
fn smallest<N: Count>(t: &Table<N>, mut i: usize, mut j: usize) -> (usize, usize) {
    let v = t.get(i, j);
    loop {
        if i > 0 && t.get(i - 1, j) == v {
            i -= 1;
        } else if j > 0 && t.get(i, j - 1) == v {
            j -= 1;
        } else {
            return (i, j);
        }
    }
}

type Cut = ([usize; 2], [usize; 2], [i32; 2]);

/// The cut behind a table entry: both parts and the corner of the second one.
fn split<N: Count>(t: &Table<N>, x: &Axis, y: &Axis, i: usize, j: usize) -> Cut {
    let v = t.get(i, j);
    for k in 1..i {
        let o = x.below(x.at[i] - x.at[k]);
        if t.get(k, j) + t.get(o, j) == v {
            return ([k, j], [o, j], [x.at[k], 0]);
        }
    }
    for k in 1..j {
        let o = y.below(y.at[j] - y.at[k]);
        if t.get(i, k) + t.get(i, o) == v {
            return ([i, k], [i, o], [0, y.at[k]]);
        }
    }
    unreachable!("a table entry comes from a cut, a pinwheel or a tower")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::advise::Room;
    use crate::advise::check::{cases, check, count, item};
    use crate::model::Turn;
    use proptest::prelude::*;

    fn found(hold: [i32; 3], size: [i32; 3], turn: Turn, effort: Effort) -> u32 {
        Search::default().count(hold, &turn.orientations(size), f64::INFINITY, effort)
    }

    /// Most `a` by `b` pieces in `x` by `y` cells, by trying everything.
    fn exact(x: usize, y: usize, a: usize, b: usize) -> u32 {
        struct Board {
            x: usize,
            cells: usize,
            shapes: Vec<(usize, usize, u64)>,
            best: u32,
            foot: usize,
        }
        fn place(b: &mut Board, used: u64, from: usize, free: usize, n: u32) {
            b.best = b.best.max(n);
            let Some(at) = (from..b.cells).find(|&c| used >> c & 1 == 0) else { return };
            if n + (free / b.foot) as u32 <= b.best {
                return;
            }
            for k in 0..b.shapes.len() {
                let (w, h, mask) = b.shapes[k];
                if at % b.x + w <= b.x && at / b.x + h <= b.cells / b.x && used & mask << at == 0 {
                    place(b, used | mask << at, at + 1, free - w * h, n + 1);
                }
            }
            // This cell stays empty.
            place(b, used | 1 << at, at + 1, free - 1, n);
        }
        let mask = |w: usize, h: usize| (0..h).fold(0u64, |m, r| m | ((1u64 << w) - 1) << (r * x));
        let mut shapes = vec![(a, b)];
        if a != b {
            shapes.push((b, a));
        }
        let shapes = shapes.into_iter().filter(|s| s.0 <= x && s.1 <= y).map(|(w, h)| (w, h, mask(w, h))).collect();
        let mut board = Board { x, cells: x * y, shapes, best: 0, foot: a * b };
        place(&mut board, 0, 0, x * y, 0);
        board.best
    }

    #[test]
    fn small_floors_are_filled_as_well_as_possible() {
        for x in 2..=8 {
            for y in 2..=x {
                for a in 2..=5 {
                    for b in 1..a {
                        let n = found([x, y, 1], [a, b, 1], Turn::Upright, Effort::FULL);
                        assert_eq!(n, exact(x as usize, y as usize, a as usize, b as usize), "{a}x{b} in {x}x{y}");
                    }
                }
            }
        }
    }

    #[test]
    fn a_pinwheel_beats_straight_cuts() {
        let (hold, size) = ([500, 500, 100], [300, 200, 100]);
        assert_eq!(found(hold, size, Turn::Upright, Effort { wheels: 0, ..Effort::FULL }), 3);
        assert_eq!(found(hold, size, Turn::Upright, Effort::FULL), 4);
    }

    /// Published layers for the two common pallet sizes.
    #[test]
    fn pallet_layers_match_published_patterns() {
        for (floor, size, n) in [
            ([1200, 800], [400, 300], 8),
            ([1200, 800], [364, 276], 8),
            ([1200, 1000], [600, 400], 5),
            ([1200, 1000], [400, 300], 10),
            ([1200, 1000], [500, 300], 8),
        ] {
            assert_eq!(found([floor[0], floor[1], 100], [size[0], size[1], 100], Turn::Upright, Effort::FULL), n, "{size:?} on {floor:?}");
        }
    }

    #[test]
    fn a_second_face_uses_the_rest_of_the_height() {
        // Two layers upright leave 300 mm, just enough for boxes lying on their side.
        let (hold, size) = ([600, 400, 1100], [600, 300, 400]);
        let mut s = Search::default();
        assert_eq!(s.count(hold, &Turn::Upright.orientations(size), f64::INFINITY, Effort::FULL), 2);
        assert_eq!(s.count([600, 600, 1100], &Turn::Any.orientations(size), f64::INFINITY, Effort::FULL), 5);
        assert_eq!(count(&s.groups()), 5);
    }

    #[test]
    fn strength_limits_the_height_of_a_stack() {
        let mut s = Search::default();
        let ways = Turn::Upright.orientations([400, 300, 200]);
        for (carry, n) in [(0.0, 8), (1.0, 16), (2.9, 24), (100.0, 64)] {
            assert_eq!(s.count([1200, 800, 1600], &ways, carry, Effort::FULL), n);
        }
    }

    #[test]
    fn tiny_and_thin_boxes_do_not_overflow() {
        for (size, least) in [([40, 40, 40], 1_412_360), ([20, 10, 10], 40_000_000), ([2000, 5, 5], 1_600_000), ([400, 300, 1], 700_000)] {
            for turn in [Turn::Any, Turn::Upright] {
                let mut s = Search::default();
                let n = s.count([13_600, 2_480, 2_700], &turn.orientations(size), f64::INFINITY, Effort::FULL);
                assert!(n >= least, "{size:?} {turn:?}: {n}");
                let g = s.groups();
                assert_eq!(count(&g), n);
                assert!(g.iter().all(|g| turn.orientations(size).contains(&g.unit)));
            }
        }
    }

    #[test]
    fn nothing_fits_into_nothing() {
        let mut s = Search::default();
        assert_eq!(s.count([100, 100, 100], &[[200, 50, 50]], f64::INFINITY, Effort::FULL), 0);
        assert_eq!(s.groups(), vec![]);
        assert_eq!(s.count([100, 100, 100], &[], f64::INFINITY, Effort::FULL), 0);
        assert_eq!(bound([100, 100, 100], &[[200, 50, 50]], f64::INFINITY), 0);
    }

    /// With a gap beside it, a box needs more or less room depending on the face it lies on.
    #[test]
    fn gaps_make_faces_unequal() {
        let ways: Vec<[i32; 3]> = Turn::Any.orientations([208, 300, 220]).iter().map(|o| [o[0] + 5, o[1] + 5, o[2]]).collect();
        let mut s = Search::default();
        let hold = [5_903, 2_357, 2_393];
        let n = s.count(hold, &ways, f64::INFINITY, Effort::FULL);
        assert_eq!(count(&s.groups()), n);
        assert!(n <= bound(hold, &ways, f64::INFINITY));
    }

    fn turns() -> impl Strategy<Value = Turn> {
        prop_oneof![Just(Turn::Any), Just(Turn::Upright), Just(Turn::Fixed)]
    }

    proptest! {
        #![proptest_config(cases(300))]

        /// Whatever the sizes, the arrangement is legal and has the promised number of boxes.
        #[test]
        fn arrangements_are_legal(
            hold in [600..4000i32, 500..2500i32, 400..2700i32],
            size in [90..900i32, 90..700i32, 90..700i32],
            turn in turns(),
            top in prop_oneof![2 => Just(None), 1 => (0.0..80.0f64).prop_map(Some)],
            gap in prop_oneof![1 => Just(0), 1 => 1..25i32],
            quick in any::<bool>(),
        ) {
            let mut it = item(size, 10.0);
            it.turn = turn;
            it.top_load = top;
            let carry = top.map_or(f64::INFINITY, |t| t / 10.0);
            let mut s = Search::default();
            let ways: Vec<[i32; 3]> = it.orientations().iter().map(|o| [o[0] + gap, o[1] + gap, o[2]]).collect();
            let hold = [hold[0] + gap, hold[1] + gap, hold[2]];
            let n = s.count(hold, &ways, carry, if quick { Effort::QUICK } else { Effort::FULL });
            let groups = s.groups();
            prop_assert_eq!(count(&groups), n);
            prop_assert!(n <= bound(hold, &ways, carry));
            let room = Room { gap, ..Room::new([hold[0] - gap, hold[1] - gap, hold[2]], f64::INFINITY) };
            let legal = check(&room, &[it], &|_| 0, &groups);
            prop_assert!(legal.is_ok(), "{:?}", legal);
        }
    }
}
