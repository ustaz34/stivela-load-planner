//! Advice on cartons and on free room.
//!
//! * [`capacity`]: how many pieces of one kind a hold takes, in about a millisecond
//! * [`carton_map`] and [`best_changes`]: which small change of a carton's size lets far
//!   more of them fit, while the contents still have room
//! * [`fill_up`]: what still fits into a vehicle that has been planned
//!
//! Everything here is repeatable: the same question always gets the same answer.

#[cfg(test)]
pub(crate) mod check;
mod fill;
mod lighten;
pub mod pattern;

pub use fill::{Extra, Vacancy, fill_up, fill_up_mixed, with_extras};

use crate::axle;
use crate::balance::{self, in_rooms};
use crate::engine::Limit;
use crate::geom::Cuboid;
use crate::model::{Group, Item, Kind, Rules, Turn, Vehicle, fits_door};
use crate::order;
use lighten::{Burden, lighten};
use pattern::{Effort, Search};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::cmp::Reverse;
use std::collections::HashMap;
use std::ops::Range;

/// A box by its outside size, height last, and its weight in kilograms.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Piece {
    pub size: [i32; 3],
    pub weight: f64,
}

/// How many pieces fit and how they lie.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Capacity {
    pub count: u32,
    /// More pieces would have room, but the vehicle may not carry them.
    pub limited_by_weight: bool,
    /// One valid arrangement of `count` pieces. The item index is always 0.
    pub layout: Vec<Group>,
}

/// How many equal pieces fit into a plain box shaped hold.
///
/// The answer comes from the best floor patterns for every side the piece may lie on,
/// stacked over the height. Every piece is fully supported and carries no more than
/// `top_load`.
pub fn capacity(hold: [i32; 3], piece: Piece, turn: Turn, payload: f64, top_load: Option<f64>) -> Capacity {
    let carton = Carton { size: piece.size, weight: piece.weight, turn, top_load, floor_only: false, pallet: false };
    capacity_in(&Room::new(hold, payload), &carton)
}

/// A carton with everything that decides how it may be loaded.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Carton {
    pub size: [i32; 3],
    pub weight: f64,
    #[serde(default)]
    pub turn: Turn,
    #[serde(default)]
    pub top_load: Option<f64>,
    #[serde(default)]
    pub floor_only: bool,
    /// A pallet: pallets that stand on one another are no higher than the door.
    #[serde(default)]
    pub pallet: bool,
}

impl From<&Item> for Carton {
    fn from(it: &Item) -> Self {
        let pallet = it.kind == Kind::Pallet;
        Self { size: it.size, weight: it.weight, turn: it.turn, top_load: it.top_load, floor_only: it.floor_only, pallet }
    }
}

impl Carton {
    fn volume(&self) -> f64 {
        self.size.iter().map(|&d| d as f64).product()
    }

    /// Equal cartons one carton can carry.
    fn carry(&self) -> f64 {
        match self.top_load {
            _ if self.floor_only => 0.0,
            Some(t) if self.weight > 0.0 => t / self.weight,
            _ => f64::INFINITY,
        }
    }

    fn sane(&self, room: &Room) -> bool {
        self.size.iter().all(|&d| d > 0 && d < 1_000_000)
            && room.size.iter().map(|&d| d as f64).product::<f64>() / self.volume() < MOST
            && self.weight.is_finite()
            && self.weight >= 0.0
            && self.top_load.is_none_or(|t| t.is_finite() && t >= 0.0)
    }
}

/// Counts are kept in 32 bits.
const MOST: f64 = 1e9;

/// The hold of a vehicle as far as it matters for equal cartons.
#[derive(Clone, Debug, PartialEq)]
pub struct Room {
    /// Inside length, width and height.
    pub size: [i32; 3],
    pub payload: f64,
    /// Clear width and height of the door opening.
    pub door: Option<[i32; 2]>,
    /// Room kept beside every carton.
    pub gap: i32,
    /// Parts of the hold that cannot be used.
    pub blocked: Vec<Cuboid>,
    /// Axle and centre of gravity limits that no load may break.
    pub limits: Vec<Limit>,
    /// Narrower ones that a load comes as close to as it can without giving up a piece. A
    /// light load may be unable to reach them: an empty tractor with a short container has
    /// less than a quarter of the weight on its driven axle already.
    pub aim: Vec<Limit>,
}

impl Room {
    pub fn new(size: [i32; 3], payload: f64) -> Self {
        Self { size, payload, door: None, gap: 0, blocked: vec![], limits: vec![], aim: vec![] }
    }

    /// With the limits the planner works with, so that both come to the same number.
    pub fn of(v: &Vehicle, rules: &Rules) -> Self {
        let (payload, limits, aim) =
            if rules.use_axles { (axle::payload(v), axle::hard_limits(v), axle::limits(v)) } else { (v.payload, vec![], vec![]) };
        Self {
            size: v.inner,
            payload,
            door: v.door,
            gap: rules.gap.max(0),
            // Saturating: nobody measures wheel arches, and a plan file may say anything.
            blocked: v.blocked.iter().map(|b| Cuboid::new([b[0], b[1], b[2]], [0, 1, 2].map(|k| b[k].saturating_add(b[k + 3])))).collect(),
            limits,
            aim,
        }
    }

    /// The hold as far as it can be used for `c`. Pallets that stand on one another come in
    /// together on the forks, so a hold of pallets is no higher than its door.
    fn for_goods(&self, c: &Carton) -> Cow<'_, Room> {
        match self.door {
            Some([_, high]) if c.pallet && high < self.size[2] => {
                Cow::Owned(Room { size: [self.size[0], self.size[1], high], ..self.clone() })
            }
            _ => Cow::Borrowed(self),
        }
    }

    /// For goods that join a finished plan. They must not cause a warning it did not have.
    fn strict(self) -> Self {
        Self { limits: self.aim.clone(), ..self }
    }

    /// The hold as the pattern search sees it. The last piece in every row does not need
    /// the gap beside it, so the hold grows by one gap.
    fn hold(&self) -> [i32; 3] {
        [self.size[0] + self.gap, self.size[1] + self.gap, self.size[2]]
    }

    fn sane(&self) -> bool {
        self.size.iter().all(|&d| d > 0 && d < 1_000_000) && !self.payload.is_nan() && self.payload > 0.0 && self.gap >= 0
    }

    /// Orientations that pass the door, with the gap added.
    fn ways(&self, c: &Carton) -> Vec<[i32; 3]> {
        let mut v = c.turn.orientations(c.size);
        v.retain(|o| fits_door(self.door, self.size[1], c.turn, o));
        v.iter().map(|o| [o[0] + self.gap, o[1] + self.gap, o[2]]).collect()
    }

    /// Pieces of this weight the payload allows.
    fn payload_count(&self, weight: f64) -> u32 {
        if weight <= 0.0 { u32::MAX } else { (self.payload / weight * (1.0 + 1e-9)).min(u32::MAX as f64) as u32 }
    }
}

/// How many cartons fit into a vehicle, with its door, wheel arches, gap, payload and axle
/// limits. They lie as well balanced as the same pieces can, block by block in an order in
/// which they can be loaded.
pub fn capacity_in(room: &Room, carton: &Carton) -> Capacity {
    let room = &*room.for_goods(carton);
    let mut counter = Counter::new(room, Effort::FULL);
    let mut c = counter.capacity(carton);
    if !room.aim.is_empty() && !c.layout.is_empty() {
        let layout = counter.balanced(c.layout.clone(), carton);
        if counter.burden().allows(&layout, &|_| carton.weight) {
            c.layout = layout;
        }
        counter.settle(&mut c.layout, carton, &room.aim);
        c.layout = order::sequence(c.layout, |_| 0);
    }
    c
}

/// Counts cartons of changing size in the same room.
struct Counter<'a> {
    room: &'a Room,
    effort: Effort,
    search: Search,
    /// Counts of free boxes seen for the current carton.
    seen: HashMap<[i32; 3], u32>,
    /// Pieces per layer of upright cartons, by length and width.
    flat: HashMap<[i32; 2], u32>,
}

/// A free box of the hold: its corner and its size.
type Part = ([i32; 2], [i32; 3]);

impl<'a> Counter<'a> {
    fn new(room: &'a Room, effort: Effort) -> Self {
        Self { room, effort, search: Search::default(), seen: HashMap::new(), flat: HashMap::new() }
    }

    fn capacity(&mut self, c: &Carton) -> Capacity {
        if !self.room.sane() || !c.sane(self.room) {
            return Capacity::default();
        }
        let ways = self.room.ways(c);
        let (count, parts) = self.parts(&ways, c.carry());
        let mut layout = Vec::new();
        let single = parts.len() == 1 && parts[0].1 == self.room.hold();
        for (at, size) in parts {
            // The arrangement of an undivided hold is still at hand.
            if !single {
                self.search.count(size, &ways, c.carry(), self.effort);
            }
            layout.extend(self.search.groups().into_iter().map(|mut g| {
                g.pos[0] += at[0];
                g.pos[1] += at[1];
                g
            }));
        }
        debug_assert_eq!(count, layout.iter().map(|g| g.count()).sum::<u32>());
        let burden = self.burden();
        let weight = |_| c.weight;
        if burden.allows(&layout, &weight) {
            return Capacity { count, limited_by_weight: false, layout };
        }
        // The pattern begins at the front wall. A few long pieces belong in the middle.
        let moved = self.balanced(layout.clone(), c);
        if burden.allows(&moved, &weight) {
            return Capacity { count, limited_by_weight: false, layout: moved };
        }
        let of = |layout: Vec<Group>| {
            let layout = lighten(&layout, &burden, &weight, &|_| 1.0);
            Capacity { count: layout.iter().map(|g| g.count()).sum(), limited_by_weight: true, layout }
        };
        let (stays, moves) = (of(layout.clone()), of(moved));
        let best = if moves.count > stays.count { moves } else { stays };
        // Taking pieces off where the axles are missed can take more than the payload asks:
        // what the payload allows lies as a block of its own, which may only have to move.
        let weighed = Burden { limits: &[], ..self.burden() };
        let mut block = lighten(&layout, &weighed, &weight, &|_| 1.0);
        let most: u32 = block.iter().map(|g| g.count()).sum();
        if most <= best.count {
            return best;
        }
        self.settle(&mut block, c, &self.room.limits);
        if !burden.allows(&block, &weight) {
            block = self.balanced(block, c);
        }
        if burden.allows(&block, &weight) { Capacity { count: most, limited_by_weight: true, layout: block } } else { best }
    }

    /// The same pieces, moved to where the vehicle is balanced best.
    fn balanced(&self, layout: Vec<Group>, c: &Carton) -> Vec<Group> {
        let r = self.room;
        let limits = |l: &[Limit]| in_rooms(l.to_vec(), r.gap);
        let set = balance::Setting {
            hold: r.hold(),
            blocked: &r.blocked,
            limits: &limits(&r.aim),
            // It is the count that matters here.
            easy: &[],
            hard: &limits(&r.limits),
            weight: &|_| c.weight,
            volume: &|_| 1.0,
            stage: &|_| 0,
            level: 0,
        };
        order::merge(balance::improve(layout, &set))
    }

    /// Slides the whole load along the hold when it misses a limit it could keep, to the
    /// middle of the stretch in which it keeps all of them. Balancing only pushes a load
    /// towards the doors, and one that pieces were taken off can stand too far back.
    fn settle(&self, layout: &mut [Group], c: &Carton, limits: &[Limit]) {
        let r = self.room;
        let aim = in_rooms(limits.to_vec(), r.gap);
        let (mut kg, mut moment, mut first, mut end) = (0.0, 0.0, i32::MAX, 0);
        for g in layout.iter() {
            let w = c.weight * g.count() as f64;
            kg += w;
            moment += w * (g.pos[0] as f64 + g.dim()[0] as f64 / 2.0);
            first = first.min(g.pos[0]);
            end = end.max(g.pos[0] + g.dim()[0]);
        }
        if kg <= 0.0 || aim.iter().all(|l| l.at(kg, moment) <= l.max + l.max.abs() * balance::slack(kg)) {
            return;
        }
        // Every limit is linear in the way the load slides.
        let (mut from, mut to) = (-first as f64, (r.hold()[0] - end) as f64);
        for l in &aim {
            let (k, spare) = (l.per_moment * kg, l.max - l.at(kg, moment));
            if k > 0.0 {
                to = to.min(spare / k);
            } else if k < 0.0 {
                from = from.max(spare / k);
            } else if spare < 0.0 {
                return;
            }
        }
        let by = ((from + to) / 2.0).round() as i32;
        if from > to || (by as f64) < from || (by as f64) > to {
            return;
        }
        let moved: Vec<Group> = layout.iter().map(|g| Group { pos: [g.pos[0] + by, g.pos[1], g.pos[2]], ..*g }).collect();
        if !moved.iter().any(|g| r.blocked.iter().any(|b| b.intersects(&Cuboid::at(g.pos, g.dim())))) {
            layout.copy_from_slice(&moved);
        }
    }

    /// The count of [`Counter::capacity`].
    fn count(&mut self, c: &Carton) -> u32 {
        // Without axle limits the arrangement does not matter.
        if self.room.limits.is_empty() { self.rough(c) } else { self.capacity(c).count }
    }

    /// Pieces that have room and are not too heavy, whatever the axles say.
    fn rough(&mut self, c: &Carton) -> u32 {
        if !self.room.sane() || !c.sane(self.room) {
            return 0;
        }
        let ways = self.room.ways(c);
        let height = self.room.size[2];
        let n = if c.turn != Turn::Any && self.room.blocked.is_empty() && c.size[2] <= height {
            // Layers are all alike, so other heights only change their number.
            let room = [self.room.hold()[0], self.room.hold()[1], c.size[2]];
            let (search, effort) = (&mut self.search, self.effort);
            let layer = *self.flat.entry([c.size[0], c.size[1]]).or_insert_with(|| search.count(room, &ways, 0.0, effort));
            let layers = (height / c.size[2]) as f64;
            (layer as f64 * layers.min(1.0 + (c.carry() * 1.000_01).floor())) as u32
        } else {
            self.parts(&ways, c.carry()).0
        };
        n.min(self.room.payload_count(c.weight))
    }

    fn burden(&self) -> Burden<'a> {
        let r = self.room;
        Burden { payload: r.payload, limits: &r.limits, fixed: [0.0; 2], length: r.size[0], height: r.size[2], gap: r.gap }
    }

    /// Splits the hold around the parts that cannot be used. Nothing stands on such a part,
    /// and goods below one that hangs from the roof only reach up to it.
    fn parts(&mut self, ways: &[[i32; 3]], carry: f64) -> (u32, Vec<Part>) {
        let hold = self.room.hold();
        let whole = Cuboid::new([0; 3], hold);
        let blocked: Vec<Cuboid> = self.room.blocked.iter().copied().filter(|b| b.intersects(&whole)).collect();
        if blocked.is_empty() {
            return (self.search.count(hold, ways, carry, self.effort), vec![([0, 0], hold)]);
        }
        self.seen.clear();
        best_cuts(hold[0], &edges(&blocked, 0, hold[0]), |from, to| {
            let near: Vec<&Cuboid> = blocked.iter().filter(|b| b.a[0] < to && from < b.b[0]).collect();
            let inside: Vec<Cuboid> = near.iter().map(|b| **b).collect();
            best_cuts(hold[1], &edges(&inside, 1, hold[1]), |left, right| {
                let height = near.iter().filter(|b| b.a[1] < right && left < b.b[1]).map(|b| b.a[2].max(0)).fold(hold[2], i32::min);
                let size = [to - from, right - left, height];
                if size.contains(&0) {
                    return (0, vec![]);
                }
                let (search, effort) = (&mut self.search, self.effort);
                let n = *self.seen.entry(size).or_insert_with(|| search.count(size, ways, carry, effort));
                (n, vec![([from, left], size)])
            })
        })
    }
}

/// Places along an axis where the free height or width of the hold changes.
fn edges(blocked: &[Cuboid], axis: usize, end: i32) -> Vec<i32> {
    let mut v: Vec<i32> = blocked.iter().flat_map(|b| [b.a[axis], b.b[axis]]).filter(|&p| p > 0 && p < end).collect();
    v.sort_unstable();
    v.dedup();
    // Every pair of edges is a part to look at. Holds have few; the rest is merged.
    while v.len() > 10 {
        let k = (1..v.len()).min_by_key(|&k| v[k] - v[k - 1]).unwrap_or(1);
        v.remove(k);
    }
    v
}

/// Best way to cut a length at some of `edges`, given what every section holds.
fn best_cuts(end: i32, edges: &[i32], mut section: impl FnMut(i32, i32) -> (u32, Vec<Part>)) -> (u32, Vec<Part>) {
    let mut at = vec![0];
    at.extend(edges);
    at.push(end);
    let mut best: Vec<(u32, Vec<Part>)> = vec![(0, vec![])];
    for to in 1..at.len() {
        let mut top = (0, vec![]);
        for from in 0..to {
            let (n, parts) = section(at[from], at[to]);
            if best[from].0 + n > top.0 {
                top = (best[from].0 + n, [&best[from].1[..], &parts].concat());
            }
        }
        best.push(top);
    }
    best.pop().unwrap_or_default()
}

// ---------------------------------------------------------------- other sizes

/// Which carton sizes to look at.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Sweep {
    /// Largest change of a side, up and down, in millimetres.
    pub range: i32,
    /// Distance between two sizes that are looked at.
    pub step: i32,
    /// Change of the height in a [`carton_map`]. [`best_changes`] looks at all heights.
    pub height: i32,
    /// Smallest and largest change of the carton's volume, as a fraction. The contents have
    /// to fit, and room inside the carton that nobody needs is paid for on every trip.
    pub volume: [f64; 2],
}

impl Default for Sweep {
    fn default() -> Self {
        Self { range: 60, step: 5, height: 0, volume: [-0.02, 0.05] }
    }
}

impl Sweep {
    /// Changes along one side: `-range, ..., 0, ..., range`.
    fn steps(&self) -> impl Iterator<Item = i32> + Clone + use<> {
        let (n, step) = (self.side() as i32 / 2, self.step.max(1));
        (-n..=n).map(move |k| k * step)
    }

    /// Cells along one side of the map.
    pub fn side(&self) -> usize {
        (2 * (self.range.max(0) / self.step.max(1)) + 1) as usize
    }

    /// Cells of the whole map, for splitting the work.
    pub fn cells(&self) -> usize {
        self.side() * self.side()
    }

    fn allows(&self, change: f64) -> bool {
        change >= self.volume[0] - 1e-9 && change <= self.volume[1] + 1e-9
    }
}

/// One size on the map.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Cell {
    pub size: [i32; 3],
    /// Change of the carton's volume as a fraction.
    pub volume: f64,
    /// Cartons per vehicle. `None` when the volume changes too much.
    pub count: Option<u32>,
}

fn changed(c: &Carton, by: [i32; 3]) -> Option<(Carton, f64)> {
    let size = [0, 1, 2].map(|k| c.size[k] + by[k]);
    if size.iter().any(|&d| d <= 0) {
        return None;
    }
    let new = Carton { size, ..*c };
    Some((new, new.volume() / c.volume() - 1.0))
}

/// Cartons per vehicle for every combination of a new length and a new width.
///
/// The map has [`Sweep::side`] rows, one per change of the length, with as many cells, one
/// per change of the width. `cells` selects a run of it, so that several workers can share
/// the work or a page can show the map while it grows. The weight stays the same: the
/// contents do.
pub fn carton_map(room: &Room, carton: &Carton, sweep: &Sweep, cells: Range<usize>) -> Vec<Cell> {
    let steps: Vec<i32> = sweep.steps().collect();
    let room = &*room.for_goods(carton);
    let mut counter = Counter::new(room, Effort::FULL);
    cells
        .take_while(|&k| k < sweep.cells())
        .map(|k| match changed(carton, [steps[k / steps.len()], steps[k % steps.len()], sweep.height]) {
            Some((c, volume)) => Cell { size: c.size, volume, count: sweep.allows(volume).then(|| counter.count(&c)) },
            None => Cell { size: [0; 3], volume: -1.0, count: None },
        })
        .collect()
}

/// A new carton size worth talking about.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub size: [i32; 3],
    /// Change of length, width and height in millimetres.
    pub by: [i32; 3],
    /// Cartons per vehicle with the new size.
    pub count: u32,
    /// More cartons per vehicle than before.
    pub gain: u32,
    /// The gain as a fraction of the count before.
    pub gain_share: f64,
    /// Change of the carton's volume as a fraction.
    pub volume: f64,
}

impl Change {
    fn amount(&self) -> i32 {
        self.by.iter().map(|d| d.abs()).sum()
    }

    fn sides(&self) -> usize {
        self.by.iter().filter(|&&d| d != 0).count()
    }
}

/// One of several equal shares of a job.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Share {
    pub index: usize,
    pub of: usize,
}

impl Share {
    pub const ALL: Share = Share { index: 0, of: 1 };
}

/// The best few changes of length, width and height, most gained cartons first.
///
/// A change is only listed when no other gains as much by changing less: every further
/// entry either moves fewer millimetres or leaves more sides alone. Workers can split the
/// job into shares and join the lists with [`merge_changes`].
pub fn best_changes(room: &Room, carton: &Carton, sweep: &Sweep, top: usize, share: Share) -> Vec<Change> {
    let room = &*room.for_goods(carton);
    let mut full = Counter::new(room, Effort::FULL);
    let before = full.count(carton);
    if before == 0 {
        return vec![];
    }
    let steps = sweep.steps();
    let mut tries: Vec<Change> = Vec::new();
    for l in steps.clone() {
        for w in steps.clone() {
            for h in steps.clone().filter(|&h| [l, w, h] != [0; 3]) {
                if let Some((c, volume)) = changed(carton, [l, w, h]).filter(|c| sweep.allows(c.1)) {
                    tries.push(Change { size: c.size, by: [l, w, h], count: 0, gain: 0, gain_share: 0.0, volume });
                }
            }
        }
    }
    tries.sort_by_key(|t| (t.amount(), t.sides(), t.by));
    // A quick look at every size that may beat the smaller changes before it.
    let mut quick = Counter::new(room, Effort::QUICK);
    let mut best = [before; 4];
    let mut rough: Vec<Change> = Vec::new();
    for mut t in tries.into_iter().skip(share.index).step_by(share.of.max(1)) {
        let c = Carton { size: t.size, ..*carton };
        let known = best[t.sides()];
        let most = pattern::bound(room.hold(), &room.ways(&c), c.carry()).min(room.payload_count(c.weight));
        if most <= known {
            continue;
        }
        t.count = quick.rough(&c);
        if t.count as f64 * MISSED > known as f64 {
            rough.push(t);
        }
        for b in &mut best[t.sides()..] {
            *b = (*b).max(t.count);
        }
    }
    // The exact count for the most promising ones, unless a smaller change is known to do
    // at least as well.
    rough.sort_by_key(|t| (Reverse(t.count), t.amount(), t.sides(), t.by));
    let mut found: Vec<Change> = Vec::new();
    for mut t in rough {
        let hopeful = (t.count as f64 * MISSED) as u32;
        if hopeful <= before || found.iter().any(|f| f.count >= hopeful && f.amount() <= t.amount() && f.sides() <= t.sides()) {
            continue;
        }
        t.count = full.count(&Carton { size: t.size, ..*carton });
        if t.count > before {
            t.gain = t.count - before;
            t.gain_share = t.gain as f64 / before as f64;
            found.push(t);
        }
    }
    merge_changes(found, top)
}

/// The quick count may miss a few pieces; one in a hundred is already rare.
const MISSED: f64 = 1.01;

/// Joins the lists of several workers.
pub fn merge_changes(mut found: Vec<Change>, top: usize) -> Vec<Change> {
    found.sort_by_key(|t| (Reverse(t.count), t.amount(), t.sides(), t.by));
    let mut out: Vec<Change> = Vec::new();
    for t in found {
        if out.len() < top && out.iter().all(|o| t.amount() < o.amount() || t.sides() < o.sides()) {
            out.push(t);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::check::{cases, check, count, item, loads, van};
    use super::*;
    use crate::model::{Axles, FleetEntry, Load, Severity, VehiclePlan};
    use crate::{real, verify};
    use proptest::prelude::*;

    const SEMI: [i32; 3] = [13_600, 2_480, 2_700];

    fn carton(size: [i32; 3], weight: f64, turn: Turn) -> Carton {
        Carton { size, weight, turn, top_load: None, floor_only: false, pallet: false }
    }

    fn legal(room: &Room, c: &Carton, layout: &[Group]) -> Result<(), String> {
        let it = Item { turn: c.turn, top_load: c.top_load, floor_only: c.floor_only, ..item(c.size, c.weight) };
        check(room, &[it], &|_| 0, layout)
    }

    /// Cartons per pallet as published by producers and pallet calculators.
    #[test]
    fn published_pallet_loads_are_reached() {
        for (size, hold, n) in [
            ([400, 300, 250], [1200, 800, 1350], 40),
            ([364, 276, 290], [1200, 800, 1450], 40),
            ([600, 400, 180], [1200, 1000, 1800], 50),
            ([400, 300, 180], [1200, 1000, 1800], 100),
            ([500, 300, 220], [1200, 1000, 1760], 64),
            ([500, 300, 130], [1200, 1000, 1950], 120),
            ([400, 300, 140], [1200, 1000, 1680], 120),
        ] {
            let c = capacity(hold, Piece { size, weight: 5.0 }, Turn::Upright, 1_500.0, None);
            assert_eq!((c.count, c.limited_by_weight), (n, false), "{size:?}");
        }
    }

    #[test]
    fn a_heavy_carton_fills_the_payload_and_not_the_room() {
        let piece = Piece { size: [400, 300, 250], weight: 20.0 };
        let c = capacity(SEMI, piece, Turn::Upright, 24_000.0, None);
        assert_eq!((c.count, c.limited_by_weight), (1_200, true));
        assert_eq!(count(&c.layout), 1_200);
        legal(&Room::new(SEMI, 24_000.0), &carton(piece.size, 20.0, Turn::Upright), &c.layout).unwrap();
        // Taken off the top: the floor is still covered and the load is low.
        let floor: i64 = c.layout.iter().filter(|g| g.pos[2] == 0).map(|g| g.dim()[0] as i64 * g.dim()[1] as i64).sum();
        assert!(floor > 32_000_000);
        assert!(c.layout.iter().all(|g| g.pos[2] + g.dim()[2] <= 1_250));
        let light = capacity(SEMI, Piece { weight: 5.0, ..piece }, Turn::Upright, 24_000.0, None);
        assert_eq!((light.count, light.limited_by_weight), (2_720, false));
    }

    #[test]
    fn strength_floor_and_doors_are_respected() {
        let room = Room::new([4_000, 2_000, 2_000], 10_000.0);
        let c = carton([500, 500, 400], 10.0, Turn::Any);
        assert_eq!(capacity_in(&room, &c).count, 160);
        assert_eq!(capacity_in(&room, &Carton { top_load: Some(25.0), turn: Turn::Upright, ..c }).count, 96);
        assert_eq!(capacity_in(&room, &Carton { floor_only: true, turn: Turn::Upright, ..c }).count, 32);
        let tall = carton([500, 500, 1_800], 10.0, Turn::Any);
        assert_eq!(capacity_in(&room, &tall).count, 32);
        // Through a low door the same boxes only come in lying down.
        let low = Room { door: Some([1_900, 1_500]), ..room.clone() };
        let c = capacity_in(&low, &tall);
        assert!(c.count > 0 && c.layout.iter().all(|g| g.unit[2] == 500));
        assert_eq!(capacity_in(&low, &Carton { turn: Turn::Upright, ..tall }).count, 0);
    }

    #[test]
    fn a_gap_is_kept_between_cartons_only() {
        // Five cartons of 400 with four gaps of 10 fill 2,040 to the millimetre.
        let room = Room { gap: 10, ..Room::new([2_040, 810, 500], 1e9) };
        assert_eq!(capacity_in(&room, &carton([400, 400, 500], 1.0, Turn::Upright)).count, 10);
        let tight = Room { size: [2_039, 810, 500], ..room };
        assert_eq!(capacity_in(&tight, &carton([400, 400, 500], 1.0, Turn::Upright)).count, 8);
    }

    #[test]
    fn wheel_arches_cost_no_more_than_the_room_around_them() {
        let mut room = Room::new([3_000, 1_600, 1_600], 1e9);
        let c = carton([400, 400, 400], 5.0, Turn::Upright);
        assert_eq!(capacity_in(&room, &c).count, 7 * 4 * 4);
        room.blocked = vec![Cuboid::new([1_200, 0, 0], [2_000, 200, 300]), Cuboid::new([1_200, 1_400, 0], [2_000, 1_600, 300])];
        // The two rows beside the arches lose one stack each.
        let with = capacity_in(&room, &c);
        assert_eq!(with.count, (5 * 4 + 2 * 3) * 4);
        legal(&room, &c, &with.layout).unwrap();
        // Something under the roof only lowers the stacks below it.
        room.blocked = vec![Cuboid::new([0, 0, 1_300], [800, 1_600, 1_600])];
        assert_eq!(capacity_in(&room, &c).count, 7 * 4 * 4 - 2 * 4);
    }

    #[test]
    fn nonsense_gets_an_empty_answer() {
        let room = Room::new([1_000, 1_000, 1_000], 100.0);
        let good = carton([100, 100, 100], 1.0, Turn::Any);
        for c in [
            Carton { size: [0, 100, 100], ..good },
            Carton { size: [-5, 100, 100], ..good },
            Carton { weight: f64::NAN, ..good },
            Carton { weight: -1.0, ..good },
            Carton { top_load: Some(f64::NAN), ..good },
            Carton { weight: 101.0, ..good },
        ] {
            assert_eq!(capacity_in(&room, &c).count, 0, "{c:?}");
            assert_eq!(best_changes(&room, &c, &Sweep { range: 5, ..Sweep::default() }, 3, Share::ALL), vec![]);
        }
        for r in [Room::new([0, 100, 100], 1.0), Room::new([100, 100, 100], 0.0), Room::new([100, 100, 100], f64::NAN)] {
            assert_eq!(capacity_in(&r, &good), Capacity::default());
            assert!(carton_map(&r, &good, &Sweep::default(), 0..3).iter().all(|c| c.count.unwrap_or(0) == 0));
        }
        // One millimetre cubes: more than anybody can count.
        assert_eq!(capacity(SEMI, Piece { size: [1, 1, 1], weight: 0.0 }, Turn::Any, 1.0, None), Capacity::default());
    }

    #[test]
    fn the_map_can_be_made_in_slices() {
        let room = Room::new([5_898, 2_352, 2_393], 20_000.0);
        let c = carton([400, 300, 250], 6.0, Turn::Any);
        let sweep = Sweep { range: 20, step: 5, volume: [-0.05, 0.05], ..Sweep::default() };
        assert_eq!((sweep.side(), sweep.cells()), (9, 81));
        let map = carton_map(&room, &c, &sweep, 0..sweep.cells());
        assert_eq!(map.len(), 81);
        let slices: Vec<Cell> = [0..10, 10..41, 41..500].into_iter().flat_map(|r| carton_map(&room, &c, &sweep, r)).collect();
        assert_eq!(slices, map);
        assert_eq!((map[40].size, map[40].volume), (c.size, 0.0));
        assert_eq!(map[40].count, Some(capacity_in(&room, &c).count));
        // Rows change the length, columns the width.
        assert_eq!((map[0].size, map[1].size, map[9].size), ([380, 280, 250], [380, 285, 250], [385, 280, 250]));
        for cell in &map {
            assert_eq!(cell.count.is_some(), cell.volume.abs() <= 0.05 + 1e-9);
            if let Some(n) = cell.count {
                assert_eq!(n, capacity_in(&room, &Carton { size: cell.size, ..c }).count);
            }
        }
    }

    /// Ten cells of a map, each tried with a full plan of the engine that has more cartons
    /// ordered than the cell says.
    #[test]
    fn the_map_agrees_with_the_planner() {
        use crate::model::{FleetEntry, Load, Rules};
        use crate::planner::Planner;
        let v = van([5_898, 2_352, 2_393], 20_000.0);
        let rules = Rules { use_axles: false, ..Rules::default() };
        let c = carton([400, 300, 250], 6.0, Turn::Upright);
        let sweep = Sweep { range: 60, step: 5, volume: [-1.0, 1.0], ..Sweep::default() };
        let map = carton_map(&Room::of(&v, &rules), &c, &sweep, 0..sweep.cells());
        for k in [0, 24, 137, 250, 312, 318, 400, 468, 600, 624] {
            let (size, count) = (map[k].size, map[k].count.unwrap());
            let load = Load {
                name: String::new(),
                items: vec![Item { turn: c.turn, qty: count + 200, ..item(size, c.weight) }],
                stops: vec![],
                fleet: vec![FleetEntry { vehicle: v.clone(), count: Some(1), cost: 0.0 }],
                rules,
            };
            let mut p = Planner::new(load, 1).unwrap();
            let mut tries = 0;
            p.step(|| {
                tries += 1;
                tries > 3_000
            });
            let on_board = p.plan().unwrap().vehicles[0].stats.pieces;
            // The planner builds box by box and may miss a few; it never gets more in.
            assert!(on_board <= count && on_board as f64 >= 0.98 * count as f64, "cell {k} {size:?}: map {count}, plan {on_board}");
        }
    }

    #[test]
    fn a_blocked_part_of_absurd_length_is_no_reason_to_stop() {
        let mut v = van([1_000, 1_000, 1_000], 100.0);
        v.blocked = vec![[500, 0, 0, i32::MAX, 1_000, 1_000]];
        let room = Room::of(&v, &Rules { use_axles: false, ..Rules::default() });
        assert_eq!(capacity_in(&room, &carton([500, 500, 500], 1.0, Turn::Fixed)).count, 4);
    }

    #[test]
    fn a_carton_just_too_wide_is_told_so() {
        // Seven cartons of 343 across are 1 mm too wide for the hold.
        let room = Room::new([4_000, 2_400, 1_000], 1e9);
        let c = carton([400, 343, 250], 5.0, Turn::Fixed);
        assert_eq!(capacity_in(&room, &c).count, 10 * 6 * 4);
        let found = best_changes(&room, &c, &Sweep { range: 3, step: 1, height: 0, volume: [-0.05, 0.05] }, 3, Share::ALL);
        assert_eq!((found[0].by, found[0].count, found[0].gain), ([0, -1, 0], 280, 40));
        assert!((found[0].gain_share - 40.0 / 240.0).abs() < 1e-12);
        assert_eq!(found.len(), 1, "nothing gains more by changing more: {found:?}");
    }

    #[test]
    fn workers_together_find_the_same_changes() {
        let sweep = Sweep { range: 30, ..Sweep::default() };
        for (size, turn) in [([400, 300, 250], Turn::Any), ([387, 283, 231], Turn::Upright), ([612, 389, 407], Turn::Any)] {
            let room = Room::new([5_898, 2_352, 2_393], 20_000.0);
            let c = carton(size, 6.0, turn);
            let whole = best_changes(&room, &c, &sweep, 5, Share::ALL);
            let parts = (0..3).flat_map(|index| best_changes(&room, &c, &sweep, 5, Share { index, of: 3 })).collect();
            let joined = merge_changes(parts, 5);
            assert!(!whole.is_empty());
            assert_eq!(joined[0].count, whole[0].count, "{size:?}");
            for list in [&whole, &joined] {
                for (k, t) in list.iter().enumerate() {
                    assert_eq!(t.count, capacity_in(&room, &Carton { size: t.size, ..c }).count);
                    assert_eq!(t.size, [0, 1, 2].map(|k| size[k] + t.by[k]));
                    assert!(t.gain > 0 && sweep.allows(t.volume));
                    assert!(list[..k].iter().all(|o| o.count >= t.count && (t.amount() < o.amount() || t.sides() < o.sides())));
                }
            }
        }
    }

    #[test]
    fn heavy_goods_stay_within_the_axle_limits() {
        let v = van([4_200, 2_100, 2_200], 3_000.0);
        let c = carton([400, 300, 250], 12.0, Turn::Upright);
        let with = capacity_in(&Room::of(&v, &Rules::default()), &c);
        let without = capacity_in(&Room::of(&v, &Rules { use_axles: false, ..Rules::default() }), &c);
        assert_eq!(without.count, 250);
        assert!(with.limited_by_weight && with.count <= without.count);
        assert!(with.count > 220, "{}", with.count);
        legal(&Room::of(&v, &Rules::default()), &c, &with.layout).unwrap();
    }

    /// Pallets that the weight limits, taken off both ends of a longer load, stand where the
    /// driven axle keeps a quarter of the gross weight. The curtain trailer of the program's
    /// library with the limits of Turkish law.
    #[test]
    fn heavy_pallets_keep_all_axle_limits() {
        let v: Vehicle = serde_json::from_str(
            r#"{"id":"tilt","name":"tilt","kind":"semi","inner":[13610,2480,2600],"payload":24750,"tare":6610,
                "axles":{"type":"semi","kingpin":1668,"group":9298,"wheelbase":3800,"fifth":770,"tareSteer":5322,
                "tareDrive":3497,"tareGroup":4830,"maxSteer":8000,"maxDrive":11500,"maxGroup":24000,"tareKingpin":1780,
                "maxKingpin":10961,"maxGross":40000,"groupAxles":3,"driveAxles":1,"leastDrive":0.25}}"#,
        )
        .unwrap();
        for (kg, count) in [(1_500.0, 16), (2_000.0, 12)] {
            let room = Room::of(&v, &Rules { gap: 0, ..Rules::default() });
            let pallet = Carton { floor_only: true, ..carton([1_200, 800, 1_500], kg, Turn::Upright) };
            let c = capacity_in(&room, &pallet);
            assert_eq!(c.count, count);
            let (w, m) = c.layout.iter().fold((0.0, 0.0), |(w, m), g| {
                let own = kg * g.count() as f64;
                (w + own, m + own * (g.pos[0] as f64 + g.dim()[0] as f64 / 2.0))
            });
            // Load on the driven axle and in all, counted here from the two levers.
            let pin = w * (9_298.0 - m / w) / (9_298.0 - 1_668.0);
            let drive = 3_497.0 + pin * (1.0 - 770.0 / 3_800.0);
            assert!(drive >= 0.25 * (13_649.0 + w) && drive <= 11_500.0, "{kg} kg: {drive}");
            let steer = 5_322.0 + pin * 770.0 / 3_800.0;
            assert!(steer <= 8_000.0 && 4_830.0 + w - pin <= 24_000.0 && 1_780.0 + pin <= 10_961.0);
        }
    }

    /// Cartons of 300 kg fill a 40' container by weight long before by room. All that the payload
    /// allows lie as a block which only has to stand a little further towards the doors: without
    /// that, 78 of them were counted where 81 fit, fewer than on 16 pallets.
    #[test]
    fn heavy_cartons_are_not_taken_off_where_moving_them_will_do() {
        let v: Vehicle = serde_json::from_str(
            r#"{"id":"40","name":"40","kind":"container","inner":[12025,2348,2385],"door":[2340,2275],"payload":24421,"tare":3640,
                "axles":{"type":"semi","kingpin":866,"group":8948,"wheelbase":3800,"fifth":770,"tareSteer":5464,"tareDrive":4058,
                "tareGroup":6057,"tareKingpin":2483,"maxSteer":8000,"maxDrive":11500,"maxGroup":24000,"maxKingpin":10961,
                "maxGross":40000,"groupAxles":3,"driveAxles":1,"leastDrive":0.25}}"#,
        )
        .unwrap();
        for kg in [290.0, 300.0, 400.0] {
            let room = Room::of(&v, &Rules::default());
            let c = carton([400, 300, 250], kg, Turn::Upright);
            let out = capacity_in(&room, &c);
            assert_eq!(out.count, (24_421.0 / kg) as u32, "{kg} kg");
            legal(&room, &c, &out.layout).unwrap();
        }
    }

    /// A 20' container at the back of a chassis, behind a tractor that has 24.8 % of the empty
    /// weight on its driven axle. The law wants a quarter there, which no light load reaches.
    fn box20() -> Vehicle {
        let axles = Axles::Semi {
            kingpin: -2_866.0,
            group: 5_216.0,
            wheelbase: 3_800.0,
            fifth: 770.0,
            tare_steer: 5_369.0,
            tare_drive: 3_682.0,
            tare_group: 5_788.0,
            max_steer: 8_000.0,
            max_drive: 11_500.0,
            max_group: 24_000.0,
            max_kingpin: Some(14_000.0),
            max_gross: 40_000.0,
            group_axles: 3,
            drive_axles: 1,
            tare_kingpin: 2_012.0,
            least_drive: 0.25,
        };
        Vehicle { payload: 25_161.0, axles, ..real::box20() }
    }

    #[test]
    fn a_rule_the_empty_vehicle_misses_costs_no_piece() {
        let (v, light) = (box20(), carton([600, 400, 400], 12.0, Turn::Upright));
        let without = capacity_in(&Room::of(&v, &Rules { use_axles: false, ..Rules::default() }), &light);
        let c = capacity_in(&Room::of(&v, &Rules::default()), &light);
        assert!(without.count > 200);
        assert_eq!((c.count, c.limited_by_weight), (without.count, false));
        // The planner agrees: this many go into one container.
        let load = Load {
            name: String::new(),
            items: vec![Item { qty: c.count, ..item(light.size, light.weight) }],
            stops: vec![],
            fleet: vec![FleetEntry { vehicle: v, count: Some(1), cost: 0.0 }],
            rules: Rules::default(),
        };
        let plan = VehiclePlan { fleet: 0, groups: c.layout, stats: Default::default() };
        let errors: Vec<_> = verify::check(&load, &plan).into_iter().filter(|i| i.severity == Severity::Error).collect();
        assert!(errors.is_empty(), "{errors:?}");
    }

    #[test]
    fn a_long_piece_goes_into_the_middle_of_a_container() {
        let v = Vehicle { payload: 26_700.0, ..real::box40() };
        for (long, count) in [(7_000, 1), (4_900, 2), (5_800, 2)] {
            let c = capacity_in(&Room::of(&v, &Rules::default()), &carton([long, 2_000, 2_000], 6_000.0, Turn::Upright));
            assert_eq!((c.count, c.limited_by_weight), (count, false), "{long} mm");
            let middle = c.layout.iter().map(|g| (g.pos[0] + g.dim()[0] / 2) as f64 * g.count() as f64).sum::<f64>() / count as f64;
            assert!((middle / v.inner[0] as f64 - 0.5).abs() <= 0.05, "{long} mm: {middle}");
        }
    }

    proptest! {
        #![proptest_config(cases(200))]

        /// Doors, wheel arches, gaps, strength, payload and axles, in any combination.
        #[test]
        fn capacities_are_legal(load in loads()) {
            let room = Room::of(&load.fleet[0].vehicle, &load.rules);
            for it in &load.items {
                let c = Carton::from(it);
                let n = capacity_in(&room, &c);
                prop_assert_eq!(count(&n.layout), n.count);
                let ok = legal(&room, &c, &n.layout);
                prop_assert!(ok.is_ok(), "{:?} {:?}", ok, c);
                // The count without a layout is the same number.
                prop_assert_eq!(Counter::new(&room, Effort::FULL).count(&c), n.count);
                if !n.limited_by_weight {
                    let free = Room { payload: 1e12, limits: vec![], aim: vec![], ..room.clone() };
                    prop_assert_eq!(capacity_in(&free, &c).count, n.count);
                }
            }
        }
    }
}
