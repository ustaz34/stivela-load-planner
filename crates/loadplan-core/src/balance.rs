//! Moves whole sections of a finished load to bring its centre of gravity where it belongs.
//!
//! A load can be cut across wherever no piece crosses the cut. The sections between two
//! cuts are independent: they may be mirrored from left to right, moved towards the middle,
//! swapped, or pushed back together without disturbing what stands on what. When that is
//! not enough to make the load legal, goods have to stay behind.

use crate::engine::{Limit, excess};
use crate::geom::{Cuboid, overlap};
use crate::model::Group;
use crate::secure::{FILL, TIGHT};

/// Relative excess that still counts as legal for a load of `kg`: far less than any scale can
/// show, far more than the rounding of the sums. The limits are made for tonnes, a light load
/// has to keep closer to them to be as well balanced.
pub fn slack(kg: f64) -> f64 {
    1e-9 * (kg / 1000.0).clamp(1e-6, 1.0)
}

/// The engine and the balancing take the middle of the room a piece is given for its centre
/// of gravity. The piece stands at the front of that room, so its true centre is half a gap
/// closer to the front wall. This moves the limits instead of every piece.
pub fn in_rooms(limits: Vec<Limit>, gap: i32) -> Vec<Limit> {
    let half = gap as f64 / 2.0;
    limits.into_iter().map(|l| Limit { per_kg: l.per_kg - l.per_moment * half, ..l }).collect()
}

pub struct Setting<'a> {
    pub hold: [i32; 3],
    pub blocked: &'a [Cuboid],
    /// What to aim for.
    pub limits: &'a [Limit],
    /// The same with weight to spare, for a load that the front wall does not hold anyway, see
    /// [`crate::axle::easy_limits`].
    pub easy: &'a [Limit],
    /// What must be kept, see [`crate::axle::hard_limits`].
    pub hard: &'a [Limit],
    pub weight: &'a dyn Fn(u32) -> f64,
    pub volume: &'a dyn Fn(u32) -> f64,
    pub stage: &'a dyn Fn(u32) -> u8,
    /// Difference in height that counts as level, see [`crate::model::Load::level`].
    pub level: i32,
}

impl Setting<'_> {
    /// Weight of a load and its lengthwise moment.
    fn mass(&self, groups: &[Group]) -> (f64, f64) {
        groups.iter().fold((0.0, 0.0), |(w, m), g| {
            let kg = (self.weight)(g.item) * g.count() as f64;
            (w + kg, m + kg * (g.pos[0] as f64 + g.dim()[0] as f64 / 2.0))
        })
    }

    /// Whether the load is legal, once it has been pushed back by up to `room`.
    fn is_legal(&self, (kg, moment): (f64, f64), room: i32) -> bool {
        excess(self.hard, kg, moment, room as f64) <= slack(kg)
    }
}

#[derive(Clone)]
struct Section {
    len: i32,
    /// Groups with `x` measured from the start of the section.
    groups: Vec<Group>,
    weight: f64,
    /// Sum of weight times distance from the centre line.
    side: f64,
    /// Sum of weight times distance from the start of the section.
    along: f64,
    stages: (u8, u8),
}

/// Balances a load without taking anything off it.
pub fn improve(groups: Vec<Group>, s: &Setting) -> Vec<Group> {
    let mut sections = cut(&groups, s);
    let total: f64 = sections.iter().map(|k| k.weight).sum();
    if total <= 0.0 {
        return groups;
    }
    level(&mut sections, s, total);
    let used: i32 = sections.iter().map(|k| k.len).sum();
    let room = (s.hold[0] - used).max(0);
    if excess(s.limits, total, moment(&sections), 0.0) > 0.0 {
        reorder(&mut sections, s, total, room as f64);
    }
    centre(&mut sections, s, total);
    let flat = join(&sections, 0);
    let least = least_shift(s.limits, total, moment(&sections), room);
    // Pushed back, the load can run into a part of the hold that is not free.
    let ways = [spared(&flat, s, least, room), least];
    ways.into_iter().map(|push| join(&sections, push)).find(|out| fits(out, s)).unwrap_or(flat)
}

/// How far a load is pushed back that has to go `least` for the limits: no further while it
/// leans on the front wall. Off the wall there is nothing to lose, so it goes on to where the
/// axles have weight to spare, unless that takes it further from a limit on some leg of the
/// trip, or makes a gap too wide that empty pallets could still close.
fn spared(groups: &[Group], s: &Setting, least: i32, room: i32) -> i32 {
    if least <= TIGHT {
        return least;
    }
    let (kg, moment) = s.mass(groups);
    let far = least_shift(s.easy, kg, moment, if least <= FILL { room.min(FILL) } else { room });
    // What is on board after every stop. The goods of stage 0 leave last.
    let last = groups.iter().map(|g| (s.stage)(g.item)).max().unwrap_or(0);
    let mut legs = vec![(0.0, 0.0); last as usize + 1];
    for g in groups {
        let (kg, moment) = s.mass(std::slice::from_ref(g));
        for leg in &mut legs[(s.stage)(g.item) as usize..] {
            *leg = (leg.0 + kg, leg.1 + moment);
        }
    }
    let miss = |limits: &[Limit], (kg, moment): (f64, f64), push: i32| excess(limits, kg, moment + kg * push as f64, 0.0);
    let worse = |&leg: &(f64, f64)| [s.limits, s.hard].iter().any(|l| miss(l, leg, far) > miss(l, leg, least) + slack(leg.0));
    if far < least || legs.iter().any(worse) { least } else { far }
}

/// Balances a load and takes goods off it until it keeps to the hard limits.
pub fn lighten(groups: Vec<Group>, s: &Setting) -> Vec<Group> {
    let mut groups = improve(groups, s);
    let end = |groups: &[Group]| groups.iter().map(|g| g.pos[0] + g.dim()[0]).max().unwrap_or(0);
    // Counting on a push towards the doors saves the most goods. When something is in the
    // way of that push, the load has to become legal where it stands.
    for push in [true, false] {
        if s.is_legal(s.mass(&groups), 0) {
            return groups;
        }
        let mut room = 0;
        if push {
            // What stays on board may have to stand further forward than all of it does.
            groups = moved_up(groups, s);
            room = s.hold[0] - end(&groups);
        }
        let less = unload(&groups, s, room);
        let better = improve(less.clone(), s);
        if s.is_legal(s.mass(&better), 0) {
            return better;
        }
        groups = if push { better } else { less };
    }
    groups
}

/// The load up against the front wall, unless something is in the way there.
fn moved_up(groups: Vec<Group>, s: &Setting) -> Vec<Group> {
    let first = groups.iter().map(|g| g.pos[0]).min().unwrap_or(0);
    let up: Vec<Group> = groups.iter().map(|g| Group { pos: [g.pos[0] - first, g.pos[1], g.pos[2]], ..*g }).collect();
    if fits(&up, s) { up } else { groups }
}

/// Takes goods off that stand around others, `kept`, which were loaded by hand. Nothing can
/// be moved there, so the load has to be legal as it stands. What `kept` breaks by itself
/// cannot be mended; it must only not get worse.
pub fn relieve(kept: &[Group], groups: Vec<Group>, s: &Setting) -> Vec<Group> {
    let (kg, moment) = s.mass(kept);
    let on_top = |l: &Limit| Limit { base: l.at(kg, moment), max: l.max.max(l.at(kg, moment)), ..*l };
    let hard: Vec<Limit> = s.hard.iter().map(on_top).collect();
    let s = Setting { hard: &hard, ..*s };
    if s.is_legal(s.mass(&groups), 0) { groups } else { unload(&groups, &s, 0) }
}

/// Takes off the goods that do most to make the load legal for the room they fill.
fn unload(groups: &[Group], s: &Setting, room: i32) -> Vec<Group> {
    let mut p = Pieces::of(groups, s);
    let (mut kg, mut moment) = s.mass(groups);
    let mut off: Vec<usize> = Vec::new();
    while !s.is_legal((kg, moment), room) {
        let over = excess(s.hard, kg, moment, room as f64);
        let mut offers: Vec<(f64, usize)> = (0..p.all.len())
            .filter_map(|i| {
                if p.gone[i] {
                    return None;
                }
                let stack = p.stack(i);
                let sum = |f: fn(&Piece) -> f64| stack.iter().map(|&j| f(&p.all[j])).sum::<f64>();
                let less = sum(|p| p.kg);
                let gain = over - excess(s.hard, kg - less, moment - sum(|p| p.moment), room as f64);
                (less > 0.0).then(|| (gain / sum(|p| p.volume), i))
            })
            .collect();
        if offers.is_empty() {
            break;
        }
        offers.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        // Judging all pieces again whenever one is gone takes too long for a load of
        // thousands, so up to a fiftieth of them goes at a time.
        for &(_, i) in offers.iter().take(offers.len().div_ceil(50)) {
            if p.gone[i] {
                continue;
            }
            for j in p.stack(i) {
                p.gone[j] = true;
                off.push(j);
                kg -= p.all[j].kg;
                moment -= p.all[j].moment;
            }
            if s.is_legal((kg, moment), room) {
                break;
            }
        }
    }
    // The last ones to go may have been more than it took.
    off.sort_by_key(|&j| (p.all[j].c.a[2], j));
    for j in off {
        let (more, further) = (kg + p.all[j].kg, moment + p.all[j].moment);
        if p.below[j].iter().all(|&i| !p.gone[i]) && s.is_legal((more, further), room) {
            p.gone[j] = false;
            (kg, moment) = (more, further);
        }
    }
    p.regroup(groups)
}

struct Piece {
    c: Cuboid,
    kg: f64,
    moment: f64,
    volume: f64,
}

/// The single pieces of a load, group by group, and what rests on what.
struct Pieces {
    all: Vec<Piece>,
    above: Vec<Vec<usize>>,
    below: Vec<Vec<usize>>,
    gone: Vec<bool>,
    /// Which pieces the last walk up from one of them has passed, see [`Pieces::stack`].
    mark: Vec<u32>,
    walks: u32,
}

impl Pieces {
    fn of(groups: &[Group], s: &Setting) -> Self {
        let mut all = Vec::new();
        for g in groups {
            let (kg, volume) = ((s.weight)(g.item), (s.volume)(g.item).max(1e-12));
            for x in 0..g.n[0] as i32 {
                for y in 0..g.n[1] as i32 {
                    for z in 0..g.n[2] as i32 {
                        let at = [x, y, z];
                        let c = Cuboid::at([0, 1, 2].map(|k| g.pos[k] + at[k] * g.unit[k]), g.unit);
                        all.push(Piece { c, kg, moment: kg * (c.a[0] + c.b[0]) as f64 / 2.0, volume });
                    }
                }
            }
        }
        let n = all.len();
        let mut lowest_first: Vec<usize> = (0..n).collect();
        lowest_first.sort_by_key(|&i| all[i].c.a[2]);
        let (mut above, mut below) = (vec![vec![]; n], vec![vec![]; n]);
        for i in 0..n {
            let c = all[i].c;
            let from = lowest_first.partition_point(|&j| all[j].c.a[2] < c.b[2]);
            for &j in lowest_first[from..].iter().take_while(|&&j| all[j].c.a[2] <= c.b[2] + s.level) {
                if all[j].c.footprint_overlap(&c) > 0 {
                    above[i].push(j);
                    below[j].push(i);
                }
            }
        }
        Self { all, above, below, gone: vec![false; n], mark: vec![0; n], walks: 0 }
    }

    /// A piece and everything on top of it, which cannot stay without it.
    fn stack(&mut self, i: usize) -> Vec<usize> {
        self.walks += 1;
        self.mark[i] = self.walks;
        let mut out = vec![i];
        let mut k = 0;
        while k < out.len() {
            for &j in &self.above[out[k]] {
                if !self.gone[j] && self.mark[j] != self.walks {
                    self.mark[j] = self.walks;
                    out.push(j);
                }
            }
            k += 1;
        }
        out
    }

    /// Groups of what is left. A column only ever loses pieces from its top.
    fn regroup(&self, groups: &[Group]) -> Vec<Group> {
        let mut out = Vec::new();
        let mut from = 0;
        for g in groups {
            let gone = &self.gone[from..from + g.count() as usize];
            from += gone.len();
            if gone.iter().all(|&x| !x) {
                out.push(*g);
                continue;
            }
            for (row, x) in gone.chunks((g.n[1] * g.n[2]) as usize).zip(0..) {
                let high: Vec<u32> = row.chunks(g.n[2] as usize).map(|c| c.iter().filter(|&&x| !x).count() as u32).collect();
                let mut y = 0;
                for same in high.chunk_by(|a, b| a == b) {
                    if same[0] > 0 {
                        let pos = [g.pos[0] + x * g.unit[0], g.pos[1] + y * g.unit[1], g.pos[2]];
                        out.push(Group { pos, n: [1, same.len() as u32, same[0]], ..*g });
                    }
                    y += same.len() as i32;
                }
            }
        }
        out
    }
}

fn fits(groups: &[Group], s: &Setting) -> bool {
    let hold = Cuboid::new([0; 3], s.hold);
    groups.iter().all(|g| {
        let c = Cuboid::at(g.pos, g.dim());
        hold.contains(&c) && !s.blocked.iter().any(|b| b.intersects(&c))
    })
}

fn join(sections: &[Section], shift: i32) -> Vec<Group> {
    let mut x = shift;
    let mut out = Vec::new();
    for k in sections {
        for g in &k.groups {
            let mut g = *g;
            g.pos[0] += x;
            out.push(g);
        }
        x += k.len;
    }
    out
}

fn moment(sections: &[Section]) -> f64 {
    let mut x = 0.0;
    let mut m = 0.0;
    for k in sections {
        m += k.along + k.weight * x;
        x += k.len as f64;
    }
    m
}

fn cut(groups: &[Group], s: &Setting) -> Vec<Section> {
    let end = groups.iter().map(|g| g.pos[0] + g.dim()[0]).max().unwrap_or(0);
    let mut planes: Vec<i32> = Vec::new();
    for g in groups {
        for k in 0..=g.n[0] as i32 {
            planes.push(g.pos[0] + k * g.unit[0]);
        }
    }
    planes.push(0);
    planes.sort_unstable();
    planes.dedup();
    planes.retain(|&p| {
        p == 0
            || p == end
            || (p < end
                && groups.iter().all(|g| {
                    let (a, b) = (g.pos[0], g.pos[0] + g.dim()[0]);
                    p <= a || p >= b || (p - a) % g.unit[0] == 0
                }))
    });
    let mid = s.hold[1] as f64 / 2.0;
    planes
        .windows(2)
        .map(|w| {
            let (from, to) = (w[0], w[1]);
            let mut k = Section { len: to - from, groups: vec![], weight: 0.0, side: 0.0, along: 0.0, stages: (u8::MAX, 0) };
            for g in groups {
                let (a, b) = (g.pos[0], g.pos[0] + g.dim()[0]);
                let (lo, hi) = (a.max(from), b.min(to));
                if lo >= hi {
                    continue;
                }
                let mut part = *g;
                part.n[0] = ((hi - lo) / g.unit[0]) as u32;
                part.pos[0] = lo - from;
                let w = (s.weight)(g.item) * part.count() as f64;
                let d = part.dim();
                k.weight += w;
                k.side += w * (part.pos[1] as f64 + d[1] as f64 / 2.0 - mid);
                k.along += w * (part.pos[0] as f64 + d[0] as f64 / 2.0);
                let st = (s.stage)(g.item);
                k.stages = (k.stages.0.min(st), k.stages.1.max(st));
                k.groups.push(part);
            }
            k
        })
        .collect()
}

fn mirror(k: &mut Section, width: i32) {
    for g in &mut k.groups {
        g.pos[1] = width - g.pos[1] - g.dim()[1];
    }
    k.side = -k.side;
}

/// Runs of sections that are tried for levelling.
const RUNS: usize = 60;

/// Mirrors one run of neighbouring sections so that left and right weigh the same. One
/// run is enough in practice and keeps the pattern easy to load.
fn level(sections: &mut [Section], s: &Setting, total: f64) {
    let now: f64 = sections.iter().map(|k| k.side).sum();
    // Ten millimetres off centre is as good as level.
    if now.abs() <= total * 10.0 {
        return;
    }
    let n = sections.len();
    // The best few runs, best first. There are about half as many runs as the square of the
    // number of sections, too many to list when goods are a few millimetres long.
    let mut runs: Vec<(f64, usize, usize)> = Vec::with_capacity(RUNS + 1);
    for i in 0..n {
        let mut run = 0.0;
        for (j, k) in sections.iter().enumerate().skip(i) {
            run += k.side;
            let off = (now - 2.0 * run).abs();
            if off + total * 2.0 < now.abs() && (runs.len() < RUNS || off < runs[RUNS - 1].0) {
                runs.insert(runs.partition_point(|r| r.0 <= off), (off, i, j + 1));
                runs.truncate(RUNS);
            }
        }
    }
    // Goods that change sides may end up in front of goods that leave earlier, or in a
    // blocked part of the hold. The next best run usually does not.
    for &(_, i, j) in &runs {
        sections[i..j].iter_mut().for_each(|k| mirror(k, s.hold[1]));
        let groups = join(sections, 0);
        if fits(&groups, s) && keeps_order(&groups, s) {
            return;
        }
        sections[i..j].iter_mut().for_each(|k| mirror(k, s.hold[1]));
    }
}

/// Share of the width the centre of gravity may be off the middle before goods are moved
/// away from a side wall, which holds them on the road. A little under the share at which
/// the checker warns, which does not count the gap as width.
const ASIDE: f64 = 0.045;

/// Moves sections that do not fill the width from their wall towards the middle, when the
/// load is still lopsided after mirroring. Only sections on the heavy side move, all by the
/// same part of their way, so that a single row stays a straight row.
fn centre(sections: &mut [Section], s: &Setting, total: f64) {
    let off: f64 = sections.iter().map(|k| k.side).sum();
    if off.abs() <= total * ASIDE * s.hold[1] as f64 {
        return;
    }
    let mut x = 0;
    let ways: Vec<i32> = sections
        .iter()
        .map(|k| {
            let from = x;
            x += k.len;
            let low = k.groups.iter().map(|g| g.pos[1]).min().unwrap_or(0);
            let high = k.groups.iter().map(|g| g.pos[1] + g.dim()[1]).max().unwrap_or(0);
            // What brings the centre of the section to the middle, as far as there is room.
            let way = ((-k.side / k.weight.max(f64::MIN_POSITIVE)).round() as i32).max(-low).min(s.hold[1] - high);
            let helps = way as f64 * off < 0.0;
            if helps && fits(&join(std::slice::from_ref(&shifted(k, way)), from), s) { way } else { 0 }
        })
        .collect();
    let gain: f64 = sections.iter().zip(&ways).map(|(k, &way)| k.weight * way as f64).sum();
    if gain == 0.0 {
        return;
    }
    let part = (-off / gain).min(1.0);
    let moved: Vec<Section> = sections.iter().zip(&ways).map(|(k, &way)| shifted(k, (way as f64 * part) as i32)).collect();
    let groups = join(&moved, 0);
    if fits(&groups, s) && keeps_order(&groups, s) {
        sections.clone_from_slice(&moved);
    }
}

/// The section moved `way` millimetres to the right.
fn shifted(k: &Section, way: i32) -> Section {
    let mut k = k.clone();
    k.groups.iter_mut().for_each(|g| g.pos[1] += way);
    k.side += k.weight * way as f64;
    k
}

/// No group stands between the doors and one that has to leave before it.
fn keeps_order(groups: &[Group], s: &Setting) -> bool {
    let of: Vec<(u8, Cuboid)> = groups.iter().map(|g| ((s.stage)(g.item), Cuboid::at(g.pos, g.dim()))).collect();
    // With one stage there is nothing to look for, and there may be very many groups.
    if of.iter().all(|g| g.0 == of[0].0) {
        return true;
    }
    let meet = |a: &Cuboid, b: &Cuboid, k: usize| overlap(a.a[k], a.b[k], b.a[k], b.b[k]) > 0;
    !of.iter().any(|(stays, front)| {
        of.iter().any(|(leaves, behind)| stays < leaves && front.a[0] >= behind.b[0] && meet(front, behind, 1) && meet(front, behind, 2))
    })
}

/// Swaps sections of the same loading stage until the axles are happy.
fn reorder(sections: &mut Vec<Section>, s: &Setting, total: f64, room: f64) {
    let one_stage = |a: &Section, b: &Section| a.stages.0 == a.stages.1 && a.stages == b.stages;
    let score = |v: &[Section]| excess(s.limits, total, moment(v), room);
    let mut now = score(sections);
    if now == 0.0 {
        return;
    }
    // Turning the whole load around is the cheapest change when all goods share a stage.
    if sections.iter().all(|k| one_stage(k, &sections[0])) {
        let mut turned = sections.clone();
        turned.reverse();
        let t = score(&turned);
        if t < now && fits(&join(&turned, 0), s) {
            *sections = turned;
            now = t;
        }
    }
    let n = sections.len();
    let mut tries = 0;
    while now > 0.0 && tries < 6 {
        tries += 1;
        // Where every section begins and what stands before it. With these the moment after
        // a swap takes no walk along the load, of which there are too many to make.
        let mut before = Vec::with_capacity(n + 1);
        before.push((0.0, 0.0));
        for k in sections.iter() {
            let (x, w): (f64, f64) = before[before.len() - 1];
            before.push((x + k.len as f64, w + k.weight));
        }
        let m = moment(sections);
        let mut best = (now, 0, 0);
        for i in 0..n {
            let a = &sections[i];
            if !one_stage(a, a) {
                continue;
            }
            for (j, b) in sections.iter().enumerate().skip(i + 1) {
                if !one_stage(b, a) {
                    break;
                }
                // The second takes the place of the first, the first ends where the second
                // did, and what is between them moves by the difference of their lengths.
                let (longer, apart) = ((b.len - a.len) as f64, before[j].0 - before[i].0);
                let between = before[j].1 - before[i + 1].1;
                let t = excess(s.limits, total, m + a.weight * (apart + longer) - b.weight * apart + between * longer, room);
                if t < best.0 - 1e-9 {
                    best = (t, i, j);
                }
            }
        }
        if best.2 == 0 {
            break;
        }
        sections.swap(best.1, best.2);
        if !fits(&join(sections, 0), s) {
            sections.swap(best.1, best.2);
            break;
        }
        now = best.0;
    }
}

/// Shortest push towards the doors, in whole millimetres, that satisfies the limits, or the
/// one that comes closest to it.
fn least_shift(limits: &[Limit], w: f64, m: f64, room: i32) -> i32 {
    let miss = |d: i32| excess(limits, w, m + w * d as f64, 0.0);
    // Every limit is linear in the push, so the worst of them has a single valley. First
    // some place at its bottom, then the nearest one.
    let (mut lo, mut hi) = (0, room.max(0));
    while hi - lo > 2 {
        let third = (hi - lo) / 3;
        if miss(lo + third) <= miss(hi - third) { hi -= third } else { lo += third }
    }
    let bottom = (lo..=hi).min_by(|&a, &b| miss(a).total_cmp(&miss(b))).unwrap_or(0);
    let good = miss(bottom) + slack(w);
    let (mut lo, mut hi) = (0, bottom);
    while lo < hi {
        let mid = lo + (hi - lo) / 2;
        if miss(mid) <= good { hi = mid } else { lo = mid + 1 }
    }
    hi
}

#[cfg(test)]
mod tests {
    use super::*;

    fn g(item: u32, pos: [i32; 3], unit: [i32; 3], n: [u32; 3]) -> Group {
        Group { item, pos, unit, n }
    }

    fn setting<'a>(limits: &'a [Limit], weight: &'a dyn Fn(u32) -> f64, stage: &'a dyn Fn(u32) -> u8) -> Setting<'a> {
        Setting {
            hold: [10_000, 2_400, 2_600],
            blocked: &[],
            limits,
            easy: limits,
            hard: limits,
            weight,
            volume: &|_| 1.0,
            stage,
            level: 0,
        }
    }

    #[test]
    fn a_lopsided_load_is_levelled() {
        // Two sections with a gap on the same side.
        let groups = vec![g(0, [0, 0, 0], [1000, 1000, 1000], [4, 2, 2])];
        let s = setting(&[], &|_| 100.0, &|_| 0);
        let out = improve(groups, &s);
        let side: f64 = out.iter().map(|g| g.count() as f64 * (g.pos[1] as f64 + g.dim()[1] as f64 / 2.0 - 1200.0)).sum();
        assert!(side.abs() < 1.0, "{side}");
        assert_eq!(out.iter().map(|g| g.count()).sum::<u32>(), 16);
    }

    #[test]
    fn goods_that_leave_first_are_not_shut_in_to_level_the_load() {
        // Stage 1 leaves before stage 0. Mirroring the second section would level the load
        // and put the heavy late box in front of the early one; the first may be mirrored.
        let early = g(1, [0, 1400, 0], [1000, 1000, 1000], [1, 1, 1]);
        let late = g(0, [1000, 0, 0], [1000, 1000, 1000], [1, 1, 1]);
        let front = g(2, [2000, 0, 0], [1000, 1000, 1000], [1, 1, 1]);
        let weight = |i: u32| [100.0, 60.0, 40.0][i as usize];
        let stage = |i: u32| [0, 1, 1][i as usize];
        let s = setting(&[], &weight, &stage);
        let out = improve(vec![early, late, front], &s);
        assert!(keeps_order(&out, &s), "{out:?}");
        // Still better than before: 60 kg against 140 on the other side.
        let side: f64 = out.iter().map(|g| weight(g.item) * (g.pos[1] as f64 - 700.0)).sum();
        assert!(side.abs() < 80.0 * 700.0, "{side}");
    }

    fn side_of(groups: &[Group], weight: &dyn Fn(u32) -> f64) -> f64 {
        let (kg, m) = groups.iter().fold((0.0, 0.0), |(kg, m), g| {
            let w = weight(g.item) * g.count() as f64;
            (kg + w, m + w * (g.pos[1] as f64 + g.dim()[1] as f64 / 2.0 - 1200.0))
        });
        m / kg
    }

    #[test]
    fn a_single_heavy_piece_stands_in_the_middle() {
        let weight = |i: u32| [14_000.0, 1.0][i as usize];
        let s = setting(&[], &weight, &|_| 0);
        let out = improve(vec![g(0, [0, 0, 0], [3000, 2000, 900], [1; 3]), g(1, [0, 0, 900], [500; 3], [1; 3])], &s);
        // What lies on it goes along.
        assert_eq!((out[0].pos[1], out[1].pos[1]), (200, 200), "{out:?}");
    }

    #[test]
    fn goods_stay_at_the_wall_while_the_balance_is_fine() {
        // 100 mm off centre in a hold of 2.4 m.
        let s = setting(&[], &|_| 1_000.0, &|_| 0);
        let groups = vec![g(0, [0, 0, 0], [1000, 2200, 900], [1, 1, 1])];
        assert_eq!(improve(groups.clone(), &s), groups);
    }

    #[test]
    fn only_the_heavy_side_moves_and_only_as_far_as_needed() {
        // A light box on the right, a heavy one on the left, each with nothing beside it.
        let weight = |i: u32| [3_000.0, 1_000.0][i as usize];
        let s = setting(&[], &weight, &|_| 0);
        let out = improve(vec![g(1, [0, 1400, 0], [1000; 3], [1; 3]), g(0, [1000, 0, 0], [1000; 3], [1; 3])], &s);
        assert_eq!(out[0].pos[1], 1400);
        assert!(side_of(&out, &weight).abs() < 1.0, "{out:?}");
        assert!((400..500).contains(&out[1].pos[1]), "{out:?}");
    }

    #[test]
    fn a_wheel_arch_or_a_later_stop_keeps_goods_where_they_are() {
        let arch = [Cuboid::new([0, 2100, 0], [1000, 2400, 300])];
        let s = Setting { blocked: &arch, ..setting(&[], &|_| 1_000.0, &|_| 0) };
        let groups = vec![g(0, [0, 0, 0], [1000, 2000, 900], [1, 1, 1])];
        assert_eq!(improve(groups.clone(), &s), groups);
        // In the middle the heavy box would stand between the light one and the doors.
        let weight = |i: u32| [5_000.0, 10.0][i as usize];
        let stage = |i: u32| i as u8;
        let s = setting(&[], &weight, &stage);
        let groups = vec![g(1, [0, 1400, 0], [1000; 3], [1; 3]), g(0, [1000, 0, 0], [1000; 3], [1; 3])];
        assert_eq!(improve(groups.clone(), &s), groups);
    }

    #[test]
    fn a_heavy_front_is_pushed_back() {
        let limits = [Limit { base: 0.0, per_kg: 1.0, per_moment: -1.0 / 5_000.0, max: 1_000.0 }];
        // 10 t centred at 1 m; the limit asks for at least 4.5 m.
        let groups = vec![g(0, [0, 0, 0], [2000, 2400, 1000], [1, 1, 1])];
        let s = setting(&limits, &|_| 10_000.0, &|_| 0);
        let out = improve(groups, &s);
        assert_eq!(out[0].pos[0] + 1000, 4_500);
    }

    #[test]
    fn off_the_front_wall_the_axles_get_weight_to_spare() {
        // 10 t centred at 1 m; the limit asks for 4.5 m, with a tenth to spare for 4.55 m.
        let front = Limit { base: 0.0, per_kg: 1.0, per_moment: -1.0 / 5_000.0, max: 1_000.0 };
        let easy = [Limit { max: 900.0, ..front }];
        let load = |x: i32| vec![g(0, [0, 0, 0], [2 * x, 2400, 1000], [1, 1, 1])];
        let at = |s: &Setting, x: i32| improve(load(x), s)[0].pos[0];
        let mut s = Setting { easy: &easy, ..setting(std::slice::from_ref(&front), &|_| 10_000.0, &|_| 0) };
        assert_eq!(at(&s, 1_000), 3_550);
        // At the front wall, or as good as there, it stays: the wall holds more than the reserve is worth.
        assert_eq!(at(&s, 4_500), 0);
        assert_eq!(at(&s, 4_490), 10);
        // A gap that empty pallets can close does not become wider than that.
        assert_eq!(at(&s, 3_320), 1_200);
        // A limit at the other end counts more than the reserve.
        let rear = Limit { base: 0.0, per_kg: 0.0, per_moment: 1.0 / 5_000.0, max: 9_060.0 };
        let both = [front, rear];
        (s.limits, s.hard) = (&both, &both);
        assert_eq!(at(&s, 1_000), 3_500);
        // Something that stands in the way of the reserve only.
        let post = [Cuboid::new([5_520, 0, 0], [5_620, 2_400, 2_600])];
        let s = Setting { easy: &easy, blocked: &post, ..setting(std::slice::from_ref(&front), &|_| 10_000.0, &|_| 0) };
        assert_eq!(at(&s, 1_000), 3_500);
    }

    /// The first stop's goods stand behind. Once they are gone, what is left would be too far
    /// back with the reserve that the full load asks for.
    #[test]
    fn the_reserve_of_the_full_load_costs_no_limit_after_a_stop() {
        let front = Limit { base: 0.0, per_kg: 1.0, per_moment: -1.0 / 5_000.0, max: 12_000.0 };
        let easy = [Limit { max: 11_800.0, ..front }];
        // 10 t for the last stop, then 10 t that leave first.
        let load = || vec![g(0, [0, 0, 0], [1_600, 2_400, 1_000], [1, 1, 1]), g(1, [1_600, 0, 0], [1_600, 2_400, 1_000], [1, 1, 1])];
        let stage = |i: u32| i as u8;
        let push = |limits: &[Limit]| improve(load(), &Setting { easy: &easy, ..setting(limits, &|_| 10_000.0, &stage) })[0].pos[0];
        // The full load, centred at 1.6 m, has to be at 2 m, and at 2.05 m to have some to spare.
        assert_eq!(push(&[front]), 450);
        // The goods that stay on board must not be further back than 1.21 m.
        let left = Limit { base: 0.0, per_kg: -3.0, per_moment: 1.0 / 2_000.0, max: -23_950.0 };
        assert_eq!(push(&[front, left]), 400);
    }

    /// Two boxes are too much wherever they stand, and make the balancing push them back as
    /// far as it goes. One box alone is legal, but only a little further forward.
    #[test]
    fn a_load_that_was_pushed_back_may_come_forward_again() {
        let front = Limit { base: 0.0, per_kg: 1.0, per_moment: -1.0 / 10_000.0, max: 100.0 };
        let rear = Limit { base: 0.0, per_kg: 0.0, per_moment: 1.0 / 10_000.0, max: 940.0 };
        let limits = [front, rear];
        let mut s = setting(&limits, &|_| 1_000.0, &|_| 0);
        let two = vec![g(0, [0, 0, 0], [1000, 1000, 1000], [2, 1, 1])];
        let out = lighten(two.clone(), &s);
        assert!(s.is_legal(s.mass(&out), 0), "{out:?}");
        assert_eq!(out.iter().map(|g| g.count()).sum::<u32>(), 1, "{out:?}");
        // Unless something is in the way there: what is left has to fit all the same.
        let arch = [Cuboid::new([0, 0, 0], [7_500, 300, 300])];
        s.blocked = &arch;
        let out = lighten(vec![g(0, [8_000, 0, 0], [1000, 1000, 1000], [2, 1, 1])], &s);
        assert!(fits(&out, &s) && s.is_legal(s.mass(&out), 0), "{out:?}");
    }

    #[test]
    fn a_light_load_keeps_to_the_limits_as_closely_as_a_heavy_one() {
        // At least 4 m behind the front wall, in the form it has for containers.
        let limits = [Limit { base: 1_000.0, per_kg: 0.4, per_moment: -1.0 / 10_000.0, max: 1_000.0 }];
        let s = setting(&limits, &|_| 0.0, &|_| 0);
        for kg in [0.001, 0.7, 1_000.0, 28_000.0] {
            assert!(s.is_legal((kg, kg * 4_000.0), 0), "{kg}");
            assert!(!s.is_legal((kg, kg * 3_999.0), 0), "{kg}");
            assert!(s.is_legal((kg, kg * 3_999.0), 1), "{kg}");
        }
    }

    /// Nothing floats, nothing that was there before has moved, and the limits are kept.
    fn check_lightened(before: &[Group], after: &[Group], s: &Setting) {
        assert!(s.is_legal(s.mass(after), 0), "{after:?}");
        let boxes =
            |v: &[Group]| -> Vec<(u32, Cuboid)> { v.iter().flat_map(|g| g.pieces().map(|p| (g.item, Cuboid::at(p, g.unit)))).collect() };
        let (old, new) = (boxes(before), boxes(after));
        assert!(new.iter().all(|b| old.contains(b)));
        for (_, b) in new.iter().filter(|b| b.1.a[2] > 0) {
            let base: i64 = new.iter().filter(|o| o.1.b[2] == b.a[2]).map(|o| o.1.footprint_overlap(b)).sum();
            assert_eq!(base, b.size(0) as i64 * b.size(1) as i64, "{b:?}");
        }
    }

    #[test]
    fn as_little_as_possible_goes_until_the_load_is_legal() {
        // The front carries 15.2 t and may carry 14. One box at the front wall with the two
        // light ones on top of it relieves it by 1.44 t.
        let limits = [Limit { base: 0.0, per_kg: 1.0, per_moment: -1.0 / 10_000.0, max: 14_000.0 }];
        let groups = vec![g(0, [0, 0, 0], [1000, 1200, 1000], [10, 2, 1]), g(1, [0, 0, 1000], [1000, 1200, 500], [10, 2, 2])];
        let weight = |i: u32| [1_500.0, 10.0][i as usize];
        let s = setting(&limits, &weight, &|_| 0);
        let out = unload(&groups, &s, 0);
        check_lightened(&groups, &out, &s);
        let count = |i: u32| out.iter().filter(|g| g.item == i).map(|g| g.count()).sum::<u32>();
        assert_eq!((count(0), count(1)), (19, 38));
    }

    #[test]
    fn what_is_wide_goes_with_all_that_stands_on_it() {
        let limits = [Limit { base: 0.0, per_kg: 1.0, per_moment: 0.0, max: 1_000.0 }];
        // A plate on two boxes, small boxes on the plate, and one box that has nothing to do
        // with it. Only the weight of the plate is too much.
        let groups = vec![
            g(0, [0, 0, 0], [1000, 1000, 1000], [2, 1, 1]),
            g(1, [0, 0, 1000], [2000, 1000, 100], [1, 1, 1]),
            g(2, [0, 0, 1100], [500, 500, 500], [4, 2, 1]),
            g(0, [2000, 0, 0], [1000, 1000, 1000], [1, 1, 1]),
        ];
        let weight = |i: u32| [100.0, 900.0, 1.0][i as usize];
        let s = setting(&limits, &weight, &|_| 0);
        let out = unload(&groups, &s, 0);
        check_lightened(&groups, &out, &s);
        assert_eq!(out.iter().map(|g| (g.item, g.count())).collect::<Vec<_>>(), [(0, 2), (0, 1)]);
    }

    #[test]
    fn the_shortest_legal_push_is_found_however_narrow_the_window() {
        // 1 t whose centre has to end up between 4321 and `to`.
        for to in [4_321.0, 4_323.0, 9_000.0] {
            let limits = [
                Limit { base: 0.0, per_kg: 4_321.0, per_moment: -1.0, max: 0.0 },
                Limit { base: 0.0, per_kg: -to, per_moment: 1.0, max: 0.0 },
            ];
            assert_eq!(least_shift(&limits, 1_000.0, 1_000.0 * 1_000.0, 9_000), 3_321, "{to}");
        }
        // Out of reach: as far as there is room.
        let limits = [Limit { base: 0.0, per_kg: 4_321.0, per_moment: -1.0, max: 0.0 }];
        assert_eq!(least_shift(&limits, 1_000.0, 1_000.0 * 1_000.0, 500), 500);
        assert_eq!(least_shift(&[], 1_000.0, 0.0, 500), 0);
    }

    /// Goods a few millimetres long make thousands of sections. Neither the memory nor the
    /// time it takes to level and reorder them may grow with their cube.
    #[test]
    fn thousands_of_sections_are_balanced_in_no_time() {
        // Slabs all on the left, and limits on the centre of gravity that no order can meet.
        let n = 3_000;
        let groups: Vec<Group> = (0..n).map(|k| g((k % 2) as u32, [3 * k, 0, 0], [3, 1_000, 100], [1; 3])).collect();
        let limits = [
            Limit { base: 100.0, per_kg: -1.0, per_moment: 1.0 / 100.0, max: 100.0 },
            Limit { base: 100.0, per_kg: 1.0, per_moment: -1.0 / 200.0, max: 100.0 },
        ];
        let weight = |i: u32| [1.0, 2.0][i as usize];
        let s = setting(&limits, &weight, &|_| 0);
        let start = std::time::Instant::now();
        let out = improve(groups, &s);
        assert!(start.elapsed().as_secs() < 3, "{:?}", start.elapsed());
        assert_eq!(out.len(), n as usize);
    }

    /// A tall column of thin goods: what a piece takes with it must be found without
    /// looking through what has been found already.
    #[test]
    fn a_tall_column_is_unloaded_in_no_time() {
        let limits = [Limit { base: 0.0, per_kg: 1.0, per_moment: 0.0, max: 2_000.0 }];
        let groups = vec![g(0, [0, 0, 0], [500, 500, 1], [1, 1, 4_000])];
        let s = setting(&limits, &|_| 1.0, &|_| 0);
        let start = std::time::Instant::now();
        let out = unload(&groups, &s, 0);
        assert!(start.elapsed().as_secs() < 2, "{:?}", start.elapsed());
        assert_eq!(out.iter().map(|g| g.count()).sum::<u32>(), 2_000);
    }
}
