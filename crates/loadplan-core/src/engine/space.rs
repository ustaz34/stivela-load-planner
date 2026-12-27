//! Bookkeeping of the free room inside the hold.
//!
//! Free room is described by *maximal spaces*: every box shaped hole that cannot be made
//! larger. They overlap each other, which is what lets the search see every spot where a
//! block could go. With full support switched on, the floor of a space is always either
//! the floor of the hold or the flat top of boxes already placed.
//!
//! Placing a block cuts every space it meets into pieces beside, below and (without
//! support) above the block. A piece that lies inside another space is dropped. Only few
//! spaces can do that: a piece was cut off at one face of the block and reaches past the
//! block's edges across the other two axes, so a space around it that stays clear of the
//! block must end at that same face. The candidates are therefore the other pieces of
//! that face and the older spaces that end there, see [`Rivals`].
//!
//! With a level tolerance, tops that differ by little form one surface, and a space on it has
//! its floor at the highest top under it.

use super::slab::Slab;

/// Taken off the volume of a space that pallets may not stand in: of two spaces that are
/// as close, the one for pallets is filled first, or cartons would take its place.
const BARRED: i64 = 1 << 60;

/// Distance of a space that nothing of the current loading stage fits into. It is kept
/// for the stages to come but not looked at before.
const PARKED: i32 = i32::MAX;

/// Steps of the weights in [`Frame::near`] to one.
pub const WEIGHT: i32 = 16;

/// What the bookkeeping has to know about the hold.
#[derive(Clone, Copy, Debug)]
pub struct Frame {
    pub hold: [i32; 3],
    /// Smallest extent any box can have along each axis. Slivers below it are dropped.
    pub min: [i32; 3],
    /// Weights of the distance from the front wall, the side walls and the floor when the next
    /// space to fill is chosen, in units of [`WEIGHT`].
    pub near: [i32; 3],
    /// Every base has to rest on something flat.
    pub full: bool,
    /// Blocks are never pushed up against the ceiling: they rest on their floor, or some
    /// goods have to stand on the floor of the hold.
    pub grounded: bool,
    /// The load grows from the front wall only, not from both ends.
    pub front: bool,
    /// Tops whose heights differ by no more than this form one surface.
    pub level: i32,
    /// Goods may stick out over the edge of what they stand on.
    pub hanging: bool,
}

impl Frame {
    /// How far a space is from the closest corner the load may grow from.
    #[inline]
    fn distance(&self, s: &Slab) -> i32 {
        let far = [self.hold[0] - s.hi[0], self.hold[1] - s.hi[1], self.hold[2] - s.hi[2]];
        let x = if self.front { s.lo[0] } else { s.lo[0].min(far[0]) };
        let z = if self.grounded { s.lo[2] } else { s.lo[2].min(far[2]) };
        let [a, b, c] = self.near;
        x.saturating_mul(a).saturating_add(s.lo[1].min(far[1]).saturating_mul(b)).saturating_add(z.saturating_mul(c))
    }

    /// Axes along which a block goes to the upper end of the space instead of the lower.
    #[inline]
    pub fn flips(&self, s: &Slab) -> [bool; 3] {
        [
            !self.front && self.hold[0] - s.hi[0] < s.lo[0],
            self.hold[1] - s.hi[1] < s.lo[1],
            !self.grounded && self.hold[2] - s.hi[2] < s.lo[2],
        ]
    }

    #[inline]
    fn roomy(&self, s: &Slab, axis: usize) -> bool {
        s.size(axis) >= self.min[axis]
    }
}

/// The free spaces of one partial plan, with what decides which one is filled next.
#[derive(Default)]
pub struct Room {
    boxes: Vec<Slab>,
    distance: Vec<i32>,
    volume: Vec<i64>,
}

impl Clone for Room {
    fn clone(&self) -> Self {
        let mut r = Room::default();
        r.clone_from(self);
        r
    }
    fn clone_from(&mut self, o: &Self) {
        self.boxes.clone_from(&o.boxes);
        self.distance.clone_from(&o.distance);
        self.volume.clone_from(&o.volume);
    }
}

impl Room {
    /// An empty hold, which may be longer than [`Frame::hold`].
    pub fn new(size: [i32; 3], f: &Frame) -> Self {
        let mut r = Room::default();
        r.push(Slab::new([0; 3], size, f32::INFINITY), false, f);
        r
    }

    #[inline]
    pub fn get(&self, i: usize) -> &Slab {
        &self.boxes[i]
    }

    #[inline]
    fn push(&mut self, s: Slab, parked: bool, f: &Frame) {
        self.boxes.push(s);
        self.distance.push(if parked { PARKED } else { f.distance(&s) });
        self.volume.push(s.volume() - if s.barred() { BARRED } else { 0 });
    }

    #[inline]
    pub fn drop_space(&mut self, i: usize) {
        self.boxes.swap_remove(i);
        self.distance.swap_remove(i);
        self.volume.swap_remove(i);
    }

    #[inline]
    fn truncate(&mut self, n: usize) {
        self.boxes.truncate(n);
        self.distance.truncate(n);
        self.volume.truncate(n);
    }

    /// Puts a space aside until [`Room::wake`].
    #[inline]
    pub fn park(&mut self, i: usize) {
        self.distance[i] = PARKED;
    }

    pub fn wake(&mut self, f: &Frame) {
        for (d, s) in self.distance.iter_mut().zip(&self.boxes) {
            *d = f.distance(s);
        }
    }

    /// The next space to fill: the one closest to a corner, the largest of several.
    #[inline]
    pub fn next(&self) -> Option<usize> {
        let near = self.distance.iter().fold(PARKED, |m, &d| m.min(d));
        if near == PARKED {
            return None;
        }
        let mut best = (0, i64::MIN);
        for (i, (&d, &v)) in self.distance.iter().zip(&self.volume).enumerate() {
            if d == near && v > best.1 {
                best = (i, v);
            }
        }
        Some(best.0)
    }
}

/// Memory that is reused from one call to the next.
#[derive(Default)]
pub struct Scratch {
    /// Spaces that the new block cuts, and whether they were parked.
    cut: Vec<(Slab, bool)>,
    rivals: Rivals,
    lids: Vec<Slab>,
    covered: Vec<bool>,
    level: Vec<Slab>,
    link: Vec<Slab>,
    xs: Vec<i32>,
    ys: Vec<i32>,
    rows: Vec<u64>,
}

/// Bit of the face of a block below (`side` 0) or beyond it (`side` 1) along an axis.
const fn face(axis: usize, side: usize) -> i32 {
    1 << (2 * axis + side)
}

#[inline(always)]
fn bit(set: bool, value: i32) -> i32 {
    -(set as i32) & value
}

/// Bit for a floor that is worse: it carries less, or pallets may not stand on it.
const WEAKER: i32 = 1 << 6;

/// How many boxes are compared at once.
const LANES: usize = 8;

/// Everything that could make a piece superfluous.
///
/// Take the piece of space `t` below the block along x. It has the extent of `t` except
/// at its upper end, which is the face of the block. The piece of another space `o` at
/// the same face covers it when `o` covers `t` in every respect but the upper end along x.
/// One comparison of `o` with `t` thus settles all faces: if `o` falls short of `t` in
/// exactly one respect, then the piece at the face that belongs to it is superfluous. The
/// same goes for an older space `o`, provided it ends at that face.
///
/// Falling short in no respect cannot happen, because no space lies inside another one.
#[derive(Default)]
struct Rivals {
    packs: Vec<Pack>,
    n: usize,
}

/// Boxes in columns, which compilers turn into vector instructions.
#[derive(Clone, Copy)]
struct Pack {
    lo: [[i32; LANES]; 3],
    hi: [[i32; LANES]; 3],
    cap: [i32; LANES],
    bar: [i32; LANES],
    /// Faces at which the box can cover a piece.
    ends: [i32; LANES],
}

impl Pack {
    const EMPTY: Pack = Pack { lo: [[0; LANES]; 3], hi: [[0; LANES]; 3], cap: [0; LANES], bar: [0; LANES], ends: [0; LANES] };
}

impl Rivals {
    #[inline]
    fn clear(&mut self) {
        self.packs.clear();
        self.n = 0;
    }

    #[inline]
    fn add(&mut self, o: &Slab, ends: i32) {
        let lane = self.n % LANES;
        if lane == 0 {
            self.packs.push(Pack::EMPTY);
        }
        self.n += 1;
        let Some(p) = self.packs.last_mut() else { return };
        for axis in 0..3 {
            p.lo[axis][lane] = o.lo[axis];
            p.hi[axis][lane] = o.hi[axis];
        }
        p.cap[lane] = o.hi[3];
        p.bar[lane] = o.lo[3];
        p.ends[lane] = ends;
    }

    /// Those of the `asked` faces at which the piece of `t` lies inside another space.
    #[inline]
    fn superfluous(&self, t: &Slab, asked: i32) -> i32 {
        let mut found = 0;
        for p in &self.packs {
            let mut out = [0i32; LANES];
            for (l, out) in out.iter_mut().enumerate() {
                let short = bit(p.hi[0][l] < t.hi[0], face(0, 0))
                    | bit(p.lo[0][l] > t.lo[0], face(0, 1))
                    | bit(p.hi[1][l] < t.hi[1], face(1, 0))
                    | bit(p.lo[1][l] > t.lo[1], face(1, 1))
                    | bit(p.hi[2][l] < t.hi[2], face(2, 0))
                    | bit(p.lo[2][l] > t.lo[2], face(2, 1))
                    | bit(p.cap[l] < t.hi[3], WEAKER)
                    | bit(p.bar[l] > t.lo[3], WEAKER);
                let once = bit(short & (short - 1) == 0, -1);
                *out = short & p.ends[l] & once;
            }
            found |= out.iter().fold(0, |a, b| a | b);
            if asked & !found == 0 {
                break;
            }
        }
        found
    }
}

/// Takes every space that meets `b` out of the room. The last space moves into the gap.
#[inline]
fn carve(room: &mut Room, b: &Slab, s: &mut Scratch) {
    s.cut.clear();
    s.rivals.clear();
    let probe = b.probe();
    let mut n = room.boxes.len();
    let (boxes, distance, volume) = (&mut room.boxes[..], &mut room.distance[..n], &mut room.volume[..n]);
    let mut i = 0;
    while i < n {
        let t = boxes[i];
        if t.meets(&probe) {
            s.cut.push((t, distance[i] == PARKED));
            s.rivals.add(&t, i32::MAX);
            n -= 1;
            boxes[i] = boxes[n];
            distance[i] = distance[n];
            volume[i] = volume[n];
            continue;
        }
        if t.abuts(&probe) {
            let mut ends = 0;
            for axis in 0..3 {
                ends |= bit(t.hi[axis] == b.lo[axis], face(axis, 0));
                ends |= bit(t.lo[axis] == b.hi[axis], face(axis, 1));
            }
            s.rivals.add(&t, ends);
        }
        i += 1;
    }
    room.truncate(n);
}

/// Puts what is left of the cut spaces around `b` back into the room, except pieces that
/// lie inside another space. The part on top is left out when `lidless`.
#[inline]
fn give_back(room: &mut Room, b: &Slab, lidless: bool, f: &Frame, s: &Scratch) {
    for (t, parked) in &s.cut {
        let mut faces = 0;
        for axis in 0..3 {
            faces |= bit(b.lo[axis] - t.lo[axis] >= f.min[axis], face(axis, 0));
            faces |= bit(t.hi[axis] - b.hi[axis] >= f.min[axis] && !(lidless && axis == 2), face(axis, 1));
        }
        if faces != 0 {
            faces &= !s.rivals.superfluous(t, faces);
        }
        while faces != 0 {
            let k = faces.trailing_zeros() as usize;
            faces &= faces - 1;
            let (axis, beyond) = (k / 2, k & 1 == 1);
            let mut n = *t;
            if beyond {
                n.lo[axis] = b.hi[axis];
            } else {
                n.hi[axis] = b.lo[axis];
            }
            room.push(n, *parked, f);
        }
    }
}

/// Removes a placed block from the free room.
///
/// `tops` lists every placed block including the new one, which is the last entry; the
/// spare lane tells what may still be put on top. `floors` is the level part of the top of
/// each, in the same order. Both are only read when full support is required: then the room
/// above the block opens at the height of its top face, except where `walls` shut it off.
pub fn remove(room: &mut Room, tops: &[Slab], floors: &[Slab], walls: &[Slab], f: &Frame, s: &mut Scratch) {
    let b = tops[tops.len() - 1];
    carve(room, &b, s);
    s.lids.clear();
    if f.full && f.hold[2] - b.hi[2] >= f.min[2] {
        open_lid(tops, floors, walls, f, s);
        swallow(room, b.hi[2], s);
    }
    give_back(room, &b, f.full, f, s);
    for (i, lid) in s.lids.iter().enumerate() {
        // Of equal ones the first stays.
        let inside = |(k, o): (usize, &Slab)| k != i && o.covers(lid) && (k < i || o != lid);
        if !s.covered[i] && !s.lids.iter().enumerate().any(inside) {
            room.push(*lid, false, f);
        }
    }
}

/// Takes older spaces out of the room that lie inside a new space on top of the block: a
/// wider top can swallow the spaces that stood on its parts before. Also notes which of
/// the new spaces lie inside an older one.
fn swallow(room: &mut Room, z: i32, s: &mut Scratch) {
    s.covered.clear();
    s.covered.resize(s.lids.len(), false);
    if s.lids.is_empty() {
        return;
    }
    let mut keep = 0;
    for i in 0..room.boxes.len() {
        let o = room.boxes[i];
        if o.lo[2] >= z {
            if s.lids.iter().any(|n| n.covers(&o)) {
                continue;
            }
            for (lid, covered) in s.lids.iter().zip(&mut s.covered) {
                *covered |= o.covers(lid);
            }
        }
        if keep != i {
            room.boxes[keep] = o;
            room.distance[keep] = room.distance[i];
            room.volume[keep] = room.volume[i];
        }
        keep += 1;
    }
    room.truncate(keep);
}

/// Cuts a wall out of the free room without opening anything on top of it. Walls stand
/// where goods of an earlier stage shut off the room behind them.
pub fn block_off(room: &mut Room, wall: &Slab, f: &Frame, s: &mut Scratch) {
    carve(room, wall, s);
    give_back(room, wall, true, f, s);
}

/// Collects in `lids` the spaces that open up on top of the new block, joined with
/// neighbouring tops that end at the same height, give or take the level tolerance.
fn open_lid(tops: &[Slab], floors: &[Slab], walls: &[Slab], f: &Frame, s: &mut Scratch) {
    let (b, others) = match floors.split_last() {
        // Nothing may be put on a block that carries nothing.
        Some((b, others)) if b.hi[3] > 0 => (*b, others),
        _ => return,
    };
    let z = b.hi[2];
    s.lids.push(Slab { lo: [b.lo[0], b.lo[1], z, b.lo[3]], hi: [b.hi[0], b.hi[1], f.hold[2], b.hi[3]] });
    // Every height the surface could have at its highest point.
    let mut high = z;
    loop {
        let level = |t: &&Slab| t.hi[2] <= high && t.hi[2] >= high - f.level && t.hi[3] > 0;
        s.level.clear();
        s.level.extend(others.iter().filter(level));
        // Where pallets and other goods make one surface, the part that pallets alone make is
        // a floor of its own.
        let mixed = !b.barred() && s.level.iter().any(Slab::barred);
        if !s.level.is_empty() {
            merged(&b, f.hold[2], s);
        }
        if mixed {
            s.level.clear();
            s.level.extend(others.iter().filter(level).filter(|t| !t.barred()));
            if !s.level.is_empty() {
                merged(&b, f.hold[2], s);
            }
        }
        if f.level == 0 {
            break;
        }
        match others.iter().filter(|t| t.hi[3] > 0 && t.hi[2] > high && t.hi[2] <= z + f.level).map(|t| t.hi[2]).min() {
            Some(next) => high = next,
            None => break,
        }
    }
    // Whatever stands above this height cuts the new spaces. So do walls: tops of older goods
    // that were joined may lie behind something taller.
    let mut reach = s.lids[0].probe();
    for l in &s.lids[1..] {
        for k in 0..3 {
            reach.lo[k] = reach.lo[k].min(l.lo[k]);
            reach.hi[k] = reach.hi[k].max(l.hi[k]);
        }
    }
    tops.iter().chain(walls).filter(|t| t.meets(&reach)).for_each(|t| {
        let probe = t.probe();
        let mut i = 0;
        while i < s.lids.len() {
            if !s.lids[i].meets(&probe) {
                i += 1;
                continue;
            }
            let l = s.lids.swap_remove(i);
            for axis in 0..3 {
                if l.lo[axis] < t.lo[axis] {
                    let mut n = l;
                    n.hi[axis] = t.lo[axis];
                    if f.roomy(&n, axis) {
                        s.lids.push(n);
                    }
                }
                if axis < 2 && t.hi[axis] < l.hi[axis] {
                    let mut n = l;
                    n.lo[axis] = t.hi[axis];
                    if f.roomy(&n, axis) {
                        s.lids.push(n);
                    }
                }
            }
        }
    });
    s.lids.retain(|n| f.roomy(n, 0) && f.roomy(n, 1) && f.roomy(n, 2));
}

/// All maximal rectangles inside the union of the tops in `level` that touch the new one.
fn merged(b: &Slab, ceiling: i32, s: &mut Scratch) {
    // Only tops connected to the new block can take part.
    s.link.clear();
    s.link.push(*b);
    let mut k = 0;
    while k < s.link.len() {
        let c = s.link[k];
        let mut j = 0;
        while j < s.level.len() {
            let o = s.level[j];
            let touch_x = c.lo[0] <= o.hi[0] && o.lo[0] <= c.hi[0];
            let touch_y = c.lo[1] <= o.hi[1] && o.lo[1] <= c.hi[1];
            let share = (c.hi[0].min(o.hi[0]) - c.lo[0].max(o.lo[0])) + (c.hi[1].min(o.hi[1]) - c.lo[1].max(o.lo[1]));
            if touch_x && touch_y && share > 0 {
                s.link.push(s.level.swap_remove(j));
            } else {
                j += 1;
            }
        }
        k += 1;
        if s.link.len() > 24 {
            break;
        }
    }
    if s.link.len() == 1 {
        return;
    }
    s.xs.clear();
    s.ys.clear();
    for t in &s.link {
        s.xs.extend([t.lo[0], t.hi[0]]);
        s.ys.extend([t.lo[1], t.hi[1]]);
    }
    s.xs.sort_unstable();
    s.xs.dedup();
    s.ys.sort_unstable();
    s.ys.dedup();
    let (nx, ny) = (s.xs.len() - 1, s.ys.len() - 1);
    if nx > 63 {
        return;
    }
    // One bit per column, one word per row of the coordinate grid.
    s.rows.clear();
    s.rows.resize(ny, 0);
    for t in &s.link {
        let mut columns = 0u64;
        for i in 0..nx {
            columns |= ((s.xs[i] >= t.lo[0] && s.xs[i + 1] <= t.hi[0]) as u64) << i;
        }
        for (j, row) in s.rows.iter_mut().enumerate() {
            if s.ys[j] >= t.lo[1] && s.ys[j + 1] <= t.hi[1] {
                *row |= columns;
            }
        }
    }
    for j0 in 0..ny {
        let mut acc = u64::MAX;
        for j1 in j0..ny {
            acc &= s.rows[j1];
            if acc == 0 {
                break;
            }
            let mut bits = acc;
            while bits != 0 {
                let lo = bits.trailing_zeros() as usize;
                let run = (!(bits >> lo)).trailing_zeros() as usize;
                let hi = lo + run;
                let mask = if run == 64 { u64::MAX } else { ((1u64 << run) - 1) << lo };
                bits &= !mask;
                let grows_down = j0 > 0 && s.rows[j0 - 1] & mask == mask;
                let grows_up = j1 + 1 < ny && s.rows[j1 + 1] & mask == mask;
                if grows_down || grows_up {
                    continue;
                }
                let (x0, x1, y0, y1) = (s.xs[lo], s.xs[hi], s.ys[j0], s.ys[j1 + 1]);
                if x0 >= b.hi[0] || x1 <= b.lo[0] || y0 >= b.hi[1] || y1 <= b.lo[1] {
                    continue;
                }
                // The highest top below is the floor, the weakest decides what it can take, and
                // one that is no pallet keeps pallets off.
                let under = |t: &&Slab| t.lo[0] < x1 && x0 < t.hi[0] && t.lo[1] < y1 && y0 < t.hi[1];
                let (z, cap, bar) = s
                    .link
                    .iter()
                    .filter(under)
                    .fold((0, f32::INFINITY.to_bits() as i32, 0), |(z, m, b), t| (z.max(t.hi[2]), m.min(t.hi[3]), b.max(t.lo[3])));
                s.lids.push(Slab { lo: [x0, y0, z, bar], hi: [x1, y1, ceiling, cap] });
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::testing::Rng;
    use super::*;

    /// The largest empty boxes by trying all corners made of the coordinates that occur.
    /// With full support the floor of a box is the floor of the hold, or lies on tops of
    /// one height that may carry something and leave no gap. A floor keeps pallets off when
    /// one of those tops does, and a box whose floor takes them lies in no box whose floor
    /// does not.
    fn largest(placed: &[Slab], floors: &[Slab], walls: &[Slab], f: &Frame) -> Vec<Slab> {
        let lines = [0, 1, 2].map(|a| {
            let mut v = vec![0, f.hold[a]];
            v.extend(placed.iter().chain(floors).chain(walls).flat_map(|p| [p.lo[a], p.hi[a]]));
            v.sort_unstable();
            v.dedup();
            v
        });
        let valid = |s: &Slab| {
            let carried = || -> i64 {
                let on = floors.iter().filter(|p| p.hi[2] == s.lo[2] && p.hi[3] > 0);
                let shared = |p: &Slab, a: usize| (p.hi[a].min(s.hi[a]) - p.lo[a].max(s.lo[a])).max(0) as i64;
                on.map(|p| shared(p, 0) * shared(p, 1)).sum()
            };
            !placed.iter().chain(walls).any(|p| p.meets(&s.probe()))
                && (!f.full || s.lo[2] == 0 || carried() == s.size(0) as i64 * s.size(1) as i64)
        };
        let barred = |s: &Slab| {
            let under = |p: &&Slab| p.hi[2] == s.lo[2] && p.hi[3] > 0 && p.under([s.lo[0], s.lo[1], 0], &s.dims());
            f.full && floors.iter().filter(under).any(Slab::barred)
        };
        let mut out = Vec::new();
        let spans = |a: usize| {
            let n = lines[a].len();
            (0..n).flat_map(move |i| (i + 1..n).map(move |j| (i, j)))
        };
        for x in spans(0) {
            for y in spans(1) {
                for z in spans(2) {
                    let ends = [x, y, z];
                    let build = |ends: [(usize, usize); 3]| {
                        let lo = [0, 1, 2].map(|a| lines[a][ends[a].0]);
                        Slab::new(lo, [0, 1, 2].map(|a| lines[a][ends[a].1]), f32::INFINITY)
                    };
                    let s = build(ends);
                    if (0..3).any(|a| s.size(a) < f.min[a]) || !valid(&s) {
                        continue;
                    }
                    let better = |o: Slab| valid(&o) && (barred(&s) || !barred(&o));
                    let grows = (0..3).any(|a| {
                        let (mut low, mut high) = (ends, ends);
                        let down = ends[a].0 > 0 && !(f.full && a == 2) && {
                            low[a].0 -= 1;
                            better(build(low))
                        };
                        down || ends[a].1 + 1 < lines[a].len() && {
                            high[a].1 += 1;
                            better(build(high))
                        }
                    });
                    if !grows {
                        out.push(s.bar(barred(&s)));
                    }
                }
            }
        }
        out
    }

    fn sorted(mut v: Vec<Slab>) -> Vec<([i32; 4], [i32; 4])> {
        v.sort_unstable_by_key(|s| (s.lo, s.hi));
        v.iter().map(|s| (s.lo, s.hi)).collect()
    }

    #[test]
    fn the_room_consists_of_the_largest_empty_boxes() {
        let mut r = Rng(3);
        let (mut seen, mut both) = (0, 0);
        // Which tops keep pallets off comes from numbers of its own.
        let mut other = Rng(11);
        for round in 0..400 {
            let full = round % 2 == 0;
            let f = Frame {
                hold: [r.range(20, 60), r.range(20, 40), r.range(20, 40)],
                min: [3; 3].map(|m| r.range(1, m)),
                near: [WEIGHT; 3],
                full,
                grounded: full,
                front: r.one_in(2),
                level: 0,
                hanging: false,
            };
            // Few different sizes make tops of equal height likely.
            let sides = [r.range(4, 12), r.range(4, 12), r.range(8, 20)];
            let mut room = Room::new(f.hold, &f);
            let (mut tops, mut floors, mut walls): (Vec<Slab>, Vec<Slab>, Vec<Slab>) = Default::default();
            let mut s = Scratch::default();
            for step in 0..5 {
                if r.one_in(5) {
                    // A stage ends: what is in place shuts off the room up to the front wall.
                    for top in &tops[walls.len()..] {
                        let mut wall = *top;
                        wall.lo[0] = 0;
                        block_off(&mut room, &wall, &f, &mut s);
                        walls.push(wall);
                    }
                    assert_eq!(sorted(room.boxes.clone()), sorted(largest(&tops, &floors, &walls, &f)), "round {round} before step {step}");
                }
                let Some(sp) = (if r.one_in(3) && !room.boxes.is_empty() {
                    Some(r.range(0, room.boxes.len() as i32 - 1) as usize)
                } else {
                    room.next()
                }) else {
                    break;
                };
                let space = *room.get(sp);
                let dim = [0, 1, 2].map(|a| r.pick(&sides).min(space.size(a)));
                let flip = f.flips(&space);
                let pos = [0, 1, 2].map(|a| if flip[a] { space.hi[a] - dim[a] } else { space.lo[a] });
                // Nothing may stand on one block in five.
                let cap = if r.one_in(5) { 0.0 } else { f32::INFINITY };
                tops.push(Slab::at(pos, dim, cap));
                // Only a part of some tops is level.
                let level = if full && r.one_in(3) { [r.range(1, dim[0]), r.range(1, dim[1]), dim[2]] } else { dim };
                // In two rounds of four, one top in three keeps pallets off.
                floors.push(Slab::at(pos, level, cap).bar(round % 4 >= 2 && other.one_in(3)));
                remove(&mut room, &tops, &floors, &walls, &f, &mut s);
                let found = sorted(largest(&tops, &floors, &walls, &f));
                assert_eq!(sorted(room.boxes.clone()), found, "round {round} step {step}: {tops:?} {floors:?} {walls:?}");
                for (i, b) in room.boxes.iter().enumerate() {
                    let rank = b.volume() - if b.barred() { BARRED } else { 0 };
                    assert_eq!((room.volume[i], room.distance[i]), (rank, f.distance(b)));
                }
                seen += room.boxes.len();
                both += room.boxes.iter().filter(|b| !b.barred() && b.lo[2] > 0 && floors.iter().any(Slab::barred)).count();
            }
        }
        assert!(seen > 5_000, "only {seen} spaces, the test looks at nothing");
        assert!(both > 300, "only {both} floors for pallets beside others, the test looks at nothing");
    }

    #[test]
    fn no_floor_promises_more_than_its_weakest_part_can_take() {
        let mut r = Rng(5);
        for round in 0..300 {
            let f = Frame {
                hold: [60, 30, 30],
                min: [2; 3],
                near: [WEIGHT; 3],
                full: true,
                grounded: true,
                front: true,
                level: 0,
                hanging: false,
            };
            let mut room = Room::new(f.hold, &f);
            let mut tops: Vec<Slab> = Vec::new();
            let mut s = Scratch::default();
            for _ in 0..8 {
                let Some(sp) = room.next() else { break };
                let space = *room.get(sp);
                let dim = [0, 1, 2].map(|a| r.pick(&[5, 6, 10, 12]).min(space.size(a)));
                let cap = r.pick(&[0.0, 0.5, 1.0, 2.0, f32::INFINITY]).min(space.cap());
                let flip = f.flips(&space);
                tops.push(Slab::at([0, 1, 2].map(|a| if flip[a] { space.hi[a] - dim[a] } else { space.lo[a] }), dim, cap));
                remove(&mut room, &tops, &tops, &[], &f, &mut s);
                for (i, b) in room.boxes.iter().enumerate() {
                    let below = tops
                        .iter()
                        .filter(|t| t.hi[2] == b.lo[2] && t.lo[0] < b.hi[0] && b.lo[0] < t.hi[0] && t.lo[1] < b.hi[1] && b.lo[1] < t.hi[1]);
                    let weakest = below.map(Slab::cap).fold(f32::INFINITY, f32::min);
                    // A piece may keep the lower limit of the space it was cut from.
                    assert!(b.cap() > 0.0 && b.cap() <= weakest, "round {round}");
                    assert!(b.lo[2] > 0 || b.cap() == f32::INFINITY);
                    let nested = room.boxes.iter().enumerate().any(|(j, o)| i != j && o.covers(b));
                    assert!(!nested, "round {round}: one space lies inside another");
                }
            }
        }
    }
}
