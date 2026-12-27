//! Repair of finished plans, box by box.
//!
//! The search places blocks and leaves gaps where no block fits. Here every box that was
//! left out is tried at the places where much of the room around it is empty and only a
//! few boxes are in the way. Those go out, and the hole around the new box is filled up
//! again with whatever fits. A move that ends with more value than before is kept.
//!
//! With full support a box only goes where its whole base is carried by tops that can take
//! the pressure, and everything that stood on a box that goes is taken out as well, so no
//! move ever leaves a box hanging. A pallet only goes on the floor or on pallets, no higher
//! than the door.

mod spots;

use super::keys::KeySet;
use super::{EngineInput, Support};
use crate::geom::{Cuboid, overlap};
use crate::model::Group;
use spots::{Air, Edges, Line};

/// Most boxes that may have to go for one box.
const HITS: usize = 6;
/// Places tried in one round of repair.
const SPOTS: usize = 100;
/// Places looked at in one round of repair, counted as columns of possible heights.
const PAIRS: usize = 40_000;
/// Least free volume around a box that is tried, as a fraction of its own volume.
const AIR: f32 = 0.2;
/// Largest value of the boxes that may go for one box, as a multiple of its own.
const RATIO: f32 = 4.0;
/// How far the entry level for places is lowered after a plan that offered too few.
const EASE: f32 = 0.7;

/// Longer plans are left alone: 64 boxes per word of a set.
const WORDS: usize = 8;

/// A box has three sides, so it can have three lengths along an axis.
const SIDES: usize = 3;

/// A set of boxes of the plan, by number.
type Mask = [u64; WORDS];

/// Marks parts of the vehicle and goods that stay where they are, and boxes that no stack of
/// the original plan holds any more.
const NONE: u32 = u32::MAX;

/// One kind of box, as far as the repair is concerned.
#[derive(Clone, Default)]
struct Kind {
    orients: Vec<[i32; 3]>,
    count: u32,
    /// The different lengths of the box along each axis.
    sides: [Vec<i32>; 3],
    /// Least room needed along each axis.
    least: [i32; 3],
    value: f64,
    weight: f32,
    top_load: f32,
    floor_only: bool,
    pallet: bool,
}

/// A place for a box that was left out.
#[derive(Clone, Copy)]
struct Spot {
    kind: u32,
    dim: [i32; 3],
    pos: [i32; 3],
    n: u8,
    hits: [u16; HITS],
    /// Value of the boxes in the way.
    out: f64,
    /// Free room around the box compared with what goes out. Places where this is large
    /// lead to a better plan far more often than others.
    merit: f32,
}

/// A top that a box may stand on.
#[derive(Clone, Copy)]
struct Top {
    c: Cuboid,
    /// Pressure that may still be put on it.
    cap: f32,
    pallet: bool,
}

/// Free room for one box, and what its floor can take.
#[derive(Clone, Copy)]
struct Room {
    c: Cuboid,
    cap: f32,
    /// The floor of a level room is the top of a pallet.
    pallet: bool,
    /// The whole floor of the room carries. If not, every place in it has to be tested.
    level: bool,
}

/// A box that a move puts into the plan.
#[derive(Clone, Copy)]
struct Put {
    kind: u32,
    c: Cuboid,
    /// Pressure that may be put on top of it.
    cap: f32,
}

#[derive(Default)]
pub(super) struct Polish {
    kinds: Vec<Kind>,
    /// Kinds by falling value.
    order: Vec<u32>,
    /// Shortest and longest side any box can have along each axis.
    least: [i32; 3],
    longest: [i32; 3],
    /// Least value per volume of any kind.
    poorest: f32,
    size: [i32; 3],
    /// Highest top of a pallet that stands on another.
    door: i32,
    full: bool,
    max_weight: f64,
    /// What is in the hold from the start and never moves.
    fixed: Vec<Top>,
    fixed_weight: f64,
    luck: u64,
    /// Merit of the last place that was looked at in the plan before.
    bar: f32,
    // the plan
    boxes: Vec<Cuboid>,
    /// How many of them, at the start of the list, never move.
    still: usize,
    item: Vec<u32>,
    /// Pressure each box can still take on top.
    cap: Vec<f32>,
    /// The stack of the original plan a box belongs to.
    stack: Vec<u32>,
    broken: Vec<bool>,
    left: Vec<u32>,
    weight: f64,
    // scratch
    air: Air,
    edges: [Edges; 3],
    /// One line for every length of a box along every axis.
    lines: [[Line; SIDES]; 3],
    stops: [Vec<[u16; 2]>; SIDES],
    carried: Vec<Mask>,
    spots: Vec<Spot>,
    seen: KeySet,
    spaces: Vec<Cuboid>,
    fresh: Vec<Cuboid>,
    near: Vec<(i32, u32)>,
    tops: Vec<Top>,
    rooms: Vec<Room>,
    put: Vec<Put>,
}

impl Polish {
    /// None when the load follows rules the repair does not know: goods for several stops
    /// must not block each other, which cannot be seen from a single hole.
    pub fn new(input: &EngineInput) -> Option<Self> {
        let mut stages = input.items.iter().filter(|i| i.count > 0).map(|i| i.stage);
        let stage = stages.next()?;
        if stages.any(|s| s != stage) {
            return None;
        }
        let shut = |c| Top { c, cap: 0.0, pallet: false };
        let mut fixed: Vec<Top> = input.blocked.iter().filter_map(|b| input.inside(b, input.size[0])).map(shut).collect();
        for f in &input.fixed {
            let Some(c) = input.inside(&f.c, input.size[0]) else { continue };
            fixed.push(Top { c, cap: f.cap, pallet: f.pallet });
            if f.stage < stage && c.a[0] > 0 {
                // Goods that stay on board longer shut off what lies behind them.
                fixed.push(shut(Cuboid::new([0, c.a[1], c.a[2]], [c.a[0], c.b[1], c.b[2]])));
            }
        }
        if fixed.len() >= 64 * WORDS {
            return None;
        }
        let fits = |d: &[i32; 3]| (0..3).all(|a| d[a] <= input.size[a]);
        let kinds: Vec<Kind> = input
            .items
            .iter()
            .map(|it| {
                let mut orients: Vec<[i32; 3]> = it.orients.iter().copied().filter(fits).collect();
                orients.sort_unstable();
                orients.dedup();
                let sides = [0, 1, 2].map(|a| {
                    let mut v: Vec<i32> = orients.iter().map(|d| d[a]).collect();
                    v.sort_unstable();
                    v.dedup();
                    v
                });
                Kind {
                    least: [0, 1, 2].map(|a| orients.iter().map(|d| d[a]).min().unwrap_or(i32::MAX)),
                    // Without a fitting orientation there is nothing to place.
                    value: if orients.is_empty() { 0.0 } else { it.value },
                    count: it.count,
                    orients,
                    sides,
                    weight: it.weight,
                    top_load: it.top_load,
                    floor_only: it.floor_only,
                    pallet: it.pallet,
                }
            })
            .collect();
        if kinds.iter().any(|k| k.sides.iter().any(|s| s.len() > SIDES)) {
            return None;
        }
        let mut least = [i32::MAX; 3];
        let mut longest = [0; 3];
        let mut poorest = f32::INFINITY;
        for (k, _) in kinds.iter().zip(&input.items).filter(|(k, it)| it.count > 0 && !k.orients.is_empty()) {
            for d in &k.orients {
                for a in 0..3 {
                    least[a] = least[a].min(d[a]);
                    longest[a] = longest[a].max(d[a]);
                }
            }
            poorest = poorest.min(k.value as f32 / k.orients[0].iter().map(|&d| d as f32).product::<f32>());
        }
        if least[0] == i32::MAX {
            return None;
        }
        let mut order: Vec<u32> = (0..kinds.len() as u32).filter(|&k| kinds[k as usize].value > 0.0).collect();
        order.sort_by(|&a, &b| kinds[b as usize].value.total_cmp(&kinds[a as usize].value).then(a.cmp(&b)));
        Some(Self {
            kinds,
            order,
            least,
            longest,
            poorest,
            size: input.size,
            door: input.stack_height(),
            full: input.support == Support::Full,
            max_weight: input.max_weight,
            fixed,
            fixed_weight: input.fixed.iter().map(|f| f.weight).sum(),
            air: Air::new(&input.size),
            ..Self::default()
        })
    }

    /// Improves a plan for as long as that works. Returns what was gained.
    pub fn run(&mut self, plan: &mut Vec<Group>) -> f64 {
        let boxes: usize = plan.iter().map(|g| g.count() as usize).sum();
        if boxes + self.fixed.len() > 64 * WORDS {
            return 0.0;
        }
        self.unpack(plan);
        let mut total = 0.0;
        let mut touched: Vec<Cuboid> = Vec::new();
        while self.boxes.len() <= 64 * WORDS {
            let gain = self.round(&mut touched);
            if gain <= 0.0 {
                break;
            }
            total += gain;
        }
        if total > 0.0 {
            self.pack(plan);
        }
        total
    }

    /// Splits a plan into single boxes.
    fn unpack(&mut self, plan: &[Group]) {
        self.boxes.clear();
        self.item.clear();
        self.cap.clear();
        self.stack.clear();
        self.broken.clear();
        self.broken.resize(plan.len(), false);
        self.left.clear();
        self.left.extend(self.kinds.iter().map(|k| k.count));
        self.weight = self.fixed_weight;
        for t in &self.fixed {
            self.boxes.push(t.c);
            self.item.push(NONE);
            self.cap.push(t.cap);
            self.stack.push(NONE);
        }
        self.still = self.boxes.len();
        for (k, g) in plan.iter().enumerate() {
            for x in 0..g.n[0] as i32 {
                for y in 0..g.n[1] as i32 {
                    for z in 0..g.n[2] as i32 {
                        let pos = [g.pos[0] + x * g.unit[0], g.pos[1] + y * g.unit[1], g.pos[2] + z * g.unit[2]];
                        self.boxes.push(Cuboid::at(pos, g.unit));
                        self.item.push(g.item);
                        self.cap.push(f32::INFINITY);
                        self.stack.push(k as u32);
                    }
                }
            }
            self.left[g.item as usize] -= g.count();
            self.weight += self.kinds[g.item as usize].weight as f64 * g.count() as f64;
        }
        if self.full {
            // What a box can take depends on what is below it, so from the floor upwards.
            let mut order: Vec<usize> = (self.still..self.boxes.len()).collect();
            order.sort_unstable_by_key(|&i| (self.boxes[i].a[2], i));
            for i in order {
                let c = self.boxes[i];
                let below = (0..self.boxes.len()).filter(|&j| self.boxes[j].b[2] == c.a[2]).map(|j| self.top(j));
                let ground = ground(&c, below).unwrap_or(0.0);
                self.cap[i] = self.cap_on(self.item[i], &c, ground);
            }
        }
    }

    /// The top of box `i` of the plan. The boxes that never move lead the list.
    fn top(&self, i: usize) -> Top {
        let pallet = if i < self.still { self.fixed[i].pallet } else { self.kinds[self.item[i] as usize].pallet };
        Top { c: self.boxes[i], cap: self.cap[i], pallet }
    }

    /// Pressure that may be put on a box which itself stands on ground that can take `ground`.
    fn cap_on(&self, kind: u32, c: &Cuboid, ground: f32) -> f32 {
        let k = &self.kinds[kind as usize];
        let foot = c.size(0) as f32 * c.size(1) as f32;
        (k.top_load / foot).min((ground - k.weight / foot).max(0.0))
    }

    /// Writes the plan back. Stacks that were not touched stay as they are; the boxes of the
    /// others are put together again as far as they still form stacks.
    fn pack(&self, plan: &mut Vec<Group>) {
        let mut k = 0;
        plan.retain(|_| {
            k += 1;
            !self.broken[k - 1]
        });
        let mut loose: Vec<Group> = (self.still..self.boxes.len())
            .filter(|&i| self.stack[i] == NONE || self.broken[self.stack[i] as usize])
            .map(|i| Group { item: self.item[i], pos: self.boxes[i].a, unit: self.boxes[i].dims(), n: [1; 3] })
            .collect();
        for a in [2, 1, 0] {
            let (u, v) = ((a + 1) % 3, (a + 2) % 3);
            loose.sort_unstable_by_key(|g| (g.item, g.unit, g.n[u], g.n[v], g.pos[u], g.pos[v], g.pos[a]));
            loose.dedup_by(|g, last| {
                let next = g.item == last.item
                    && g.unit == last.unit
                    && (g.n[u], g.n[v], g.pos[u], g.pos[v]) == (last.n[u], last.n[v], last.pos[u], last.pos[v])
                    && g.pos[a] == last.pos[a] + last.n[a] as i32 * last.unit[a];
                if next {
                    last.n[a] += g.n[a];
                }
                next
            });
        }
        plan.append(&mut loose);
    }

    /// Goes through the most promising places once, near `touched` only if there are any.
    /// The regions that changed are left in `touched`.
    fn round(&mut self, touched: &mut Vec<Cuboid>) -> f64 {
        self.air.fill(&self.boxes);
        self.find_spots(touched);
        touched.clear();
        let mut spots = std::mem::take(&mut self.spots);
        let mut total = 0.0;
        for s in &mut spots {
            // Earlier moves of this round may have changed what is in the way.
            if !touched.is_empty() && (self.left[s.kind as usize] == 0 || !self.look_again(s)) {
                continue;
            }
            self.settle(s);
            let gain = self.try_spot(s);
            // Rounding must not pass for a gain, or two equal boxes could change places for ever.
            if gain > 1e-9 * self.kinds[s.kind as usize].value {
                total += gain;
                self.apply(s, touched);
            }
        }
        self.spots = spots;
        total
    }

    /// Finds the boxes in the way of a spot. False when there are too many, or when the box
    /// could no longer stand there.
    fn look_again(&self, s: &mut Spot) -> bool {
        let c = Cuboid::at(s.pos, s.dim);
        s.n = 0;
        for (i, b) in self.boxes.iter().enumerate() {
            if b.intersects(&c) && !self.push_out(s, i) {
                return false;
            }
        }
        let mut k = 0;
        while self.full && k < s.n as usize {
            let c = self.boxes[s.hits[k] as usize];
            for (i, b) in self.boxes.iter().enumerate() {
                let carried = b.a[2] == c.b[2] && b.footprint_overlap(&c) > 0 && !s.hits[..s.n as usize].contains(&(i as u16));
                if carried && !self.push_out(s, i) {
                    return false;
                }
            }
            k += 1;
        }
        s.out = s.hits[..s.n as usize].iter().map(|&h| self.kinds[self.item[h as usize] as usize].value).sum();
        self.stands(s.kind, &c, &s.hits[..s.n as usize]).is_some()
    }

    fn push_out(&self, s: &mut Spot, i: usize) -> bool {
        if s.n as usize == HITS || i < self.still {
            return false;
        }
        s.hits[s.n as usize] = i as u16;
        s.n += 1;
        true
    }

    /// What the ground under a box can take, or none if the box must not stand there.
    fn stands(&self, kind: u32, c: &Cuboid, without: &[u16]) -> Option<f32> {
        let k = &self.kinds[kind as usize];
        if k.floor_only && c.a[2] > 0 {
            return None;
        }
        if !self.full {
            return Some(f32::INFINITY);
        }
        let stacked = k.pallet && c.a[2] > 0;
        if stacked && c.b[2] > self.door {
            return None;
        }
        let tops = (0..self.boxes.len()).filter(|&i| !without.contains(&(i as u16))).map(|i| self.top(i));
        let cap = ground(c, tops.filter(|t| t.pallet || !stacked))?;
        let press = k.weight / (c.size(0) as f32 * c.size(1) as f32);
        (press <= cap * 1.000_01).then_some(cap)
    }

    fn apply(&mut self, s: &Spot, touched: &mut Vec<Cuboid>) {
        let mut free: Vec<usize> = s.hits[..s.n as usize].iter().map(|&h| h as usize).collect();
        for &h in &free {
            touched.push(self.boxes[h]);
            let item = self.item[h] as usize;
            self.left[item] += 1;
            self.weight -= self.kinds[item].weight as f64;
            if self.stack[h] != NONE {
                self.broken[self.stack[h] as usize] = true;
            }
        }
        let put = std::mem::take(&mut self.put);
        for p in &put {
            touched.push(p.c);
            self.left[p.kind as usize] -= 1;
            self.weight += self.kinds[p.kind as usize].weight as f64;
            match free.pop() {
                Some(i) => {
                    self.boxes[i] = p.c;
                    self.item[i] = p.kind;
                    self.cap[i] = p.cap;
                    self.stack[i] = NONE;
                }
                None => {
                    self.boxes.push(p.c);
                    self.item.push(p.kind);
                    self.cap.push(p.cap);
                    self.stack.push(NONE);
                }
            }
        }
        self.put = put;
        // Fewer boxes than before: close the gaps in the list. Boxes get new numbers by this,
        // which is why every later move looks for its hits again.
        free.sort_unstable();
        while let Some(i) = free.pop() {
            self.boxes.swap_remove(i);
            self.item.swap_remove(i);
            self.cap.swap_remove(i);
            self.stack.swap_remove(i);
        }
    }

    /// Slides the box into the corner of its hole where it touches the most.
    fn settle(&self, s: &mut Spot) {
        let hits = &s.hits[..s.n as usize];
        // A box that has to stand on something keeps its height.
        let axes = if self.full { 2 } else { 3 };
        let mut best = (-1i64, s.pos);
        for way in 0..1 << axes {
            let mut c = Cuboid::at(s.pos, s.dim);
            for ax in 0..axes {
                let up = way >> ax & 1 == 1;
                let (u, v) = ((ax + 1) % 3, (ax + 2) % 3);
                let mut to = if up { self.size[ax] - s.dim[ax] } else { 0 };
                for (i, b) in self.boxes.iter().enumerate() {
                    if b.a[u] < c.b[u] && b.b[u] > c.a[u] && b.a[v] < c.b[v] && b.b[v] > c.a[v] && !hits.contains(&(i as u16)) {
                        if up {
                            if b.a[ax] >= c.b[ax] {
                                to = to.min(b.a[ax] - s.dim[ax]);
                            }
                        } else if b.b[ax] <= c.a[ax] {
                            to = to.max(b.b[ax]);
                        }
                    }
                }
                c.a[ax] = to;
                c.b[ax] = to + s.dim[ax];
            }
            let area = self.contact(&c, hits);
            if area > best.0 && self.stands(s.kind, &c, hits).is_some() {
                best = (area, c.a);
            }
        }
        s.pos = best.1;
    }

    /// Area of a box that touches walls or boxes other than `without`.
    fn contact(&self, c: &Cuboid, without: &[u16]) -> i64 {
        let d = c.dims();
        let mut area = 0i64;
        for ax in 0..3 {
            let face = d[(ax + 1) % 3] as i64 * d[(ax + 2) % 3] as i64;
            area += face * ((c.a[ax] == 0) as i64 + (c.b[ax] == self.size[ax]) as i64);
        }
        for (i, b) in self.boxes.iter().enumerate() {
            let o = [0, 1, 2].map(|a| c.b[a].min(b.b[a]) - c.a[a].max(b.a[a]));
            if (o[0] | o[1] | o[2]) < 0 || without.contains(&(i as u16)) {
                continue;
            }
            for ax in 0..3 {
                if o[ax] == 0 {
                    area += o[(ax + 1) % 3] as i64 * o[(ax + 2) % 3] as i64;
                }
            }
        }
        area
    }

    /// What the plan gains when the box goes to its spot and the hole around it is filled
    /// up again. The boxes for that, the first one included, are left in `put`.
    fn try_spot(&mut self, s: &Spot) -> f64 {
        let own = Cuboid::at(s.pos, s.dim);
        let hits = &s.hits[..s.n as usize];
        self.put.clear();
        self.spaces.clear();
        self.tops.clear();
        let Some(under) = self.stands(s.kind, &own, hits) else {
            return 0.0;
        };
        let mut room_for = self.max_weight - self.weight + hits.iter().map(|&h| self.weight_of(h)).sum::<f64>();
        room_for -= self.kinds[s.kind as usize].weight as f64;
        if room_for < 0.0 {
            return 0.0;
        }
        self.put.push(Put { kind: s.kind, c: own, cap: self.cap_on(s.kind, &own, under) });
        // Free room around the boxes that go.
        if !hits.is_empty() {
            let mut hole = self.boxes[hits[0] as usize];
            for &h in &hits[1..] {
                let b = &self.boxes[h as usize];
                for a in 0..3 {
                    hole.a[a] = hole.a[a].min(b.a[a]);
                    hole.b[a] = hole.b[a].max(b.b[a]);
                }
            }
            let mut window = hole;
            for a in 0..3 {
                window.a[a] = (window.a[a] - self.longest[a]).max(0);
                window.b[a] = (window.b[a] + self.longest[a]).min(self.size[a]);
            }
            self.near.clear();
            for (i, b) in self.boxes.iter().enumerate() {
                if b.intersects(&window) && !hits.contains(&(i as u16)) {
                    let gap = (0..3).map(|a| (b.a[a] - hole.b[a]).max(hole.a[a] - b.b[a]).max(0)).sum::<i32>();
                    self.near.push((gap, i as u32));
                }
            }
            // The closest first: they cut away most of the room that has nothing to do with
            // the hole.
            self.near.sort_unstable();
            self.spaces.push(window);
            let gone: [Cuboid; HITS] = std::array::from_fn(|k| if k < hits.len() { self.boxes[hits[k] as usize] } else { own });
            let gone = &gone[..hits.len()];
            let holds = |c: &Cuboid| gone.iter().any(|g| g.intersects(c));
            cut(&mut self.spaces, &own, &self.least, &mut self.fresh, holds);
            for &(_, i) in &self.near {
                if self.spaces.is_empty() {
                    break;
                }
                let b = self.boxes[i as usize];
                cut(&mut self.spaces, &b, &self.least, &mut self.fresh, holds);
            }
            if self.full {
                for k in 0..self.near.len() {
                    let top = self.top(self.near[k].1 as usize);
                    self.tops.push(top);
                }
                self.tops.push(Top { c: own, cap: self.put[0].cap, pallet: self.kinds[s.kind as usize].pallet });
            }
        }
        // Fill up with the most valuable that fits, again and again.
        let mut got = self.kinds[s.kind as usize].value;
        self.open_rooms();
        for k in 0..self.order.len() {
            if self.rooms.is_empty() {
                break;
            }
            let kind = self.order[k];
            let mut n = self.left[kind as usize] - (kind == s.kind) as u32;
            n += hits.iter().filter(|&&h| self.item[h as usize] == kind).count() as u32;
            while n > 0 && self.kinds[kind as usize].weight as f64 <= room_for {
                let Some((c, cap)) = self.fit(kind) else {
                    break;
                };
                got += self.kinds[kind as usize].value;
                room_for -= self.kinds[kind as usize].weight as f64;
                self.put.push(Put { kind, c, cap });
                cut(&mut self.spaces, &c, &self.least, &mut self.fresh, |_| true);
                self.tops.push(Top { c, cap, pallet: self.kinds[kind as usize].pallet });
                self.open_rooms();
                n -= 1;
            }
        }
        got - s.out
    }

    fn weight_of(&self, i: u16) -> f64 {
        self.kinds[self.item[i as usize] as usize].weight as f64
    }

    /// Finds out where in the open spaces a box can stand.
    fn open_rooms(&mut self) {
        self.rooms.clear();
        for s in &self.spaces {
            if !self.full || s.a[2] == 0 {
                self.rooms.push(Room { c: *s, cap: f32::INFINITY, pallet: false, level: true });
                continue;
            }
            let from = self.rooms.len();
            for t in &self.tops {
                if t.c.b[2] != s.a[2] || t.cap <= 0.0 {
                    continue;
                }
                let mut c = *s;
                for a in 0..2 {
                    c.a[a] = c.a[a].max(t.c.a[a]);
                    c.b[a] = c.b[a].min(t.c.b[a]);
                }
                if c.size(0) > 0 && c.size(1) > 0 {
                    self.rooms.push(Room { c, cap: t.cap, pallet: t.pallet, level: true });
                }
            }
            if self.rooms.len() > from + 1 {
                // Several tops side by side may carry a box together.
                self.rooms.push(Room { c: *s, cap: f32::INFINITY, pallet: false, level: false });
            }
        }
        let least = self.least;
        self.rooms.retain(|r| (0..3).all(|a| r.c.size(a) >= least[a]));
    }

    /// Best place for a box in the open rooms: where the least is left beside it. Also says
    /// what may be put on top of it there.
    fn fit(&self, kind: u32) -> Option<(Cuboid, f32)> {
        let k = &self.kinds[kind as usize];
        let mut best = None;
        let mut key = i32::MAX;
        for r in &self.rooms {
            let d = r.c.dims();
            if d[0] < k.least[0] || d[1] < k.least[1] || d[2] < k.least[2] || (k.floor_only && r.c.a[2] > 0) {
                continue;
            }
            for o in &k.orients {
                let g = [d[0] - o[0], d[1] - o[1], d[2] - o[2]];
                if (g[0] | g[1] | g[2]) < 0 {
                    continue;
                }
                let beside = g[0].min(g[1]).min(g[2]) * 4 + g[0] + g[1] + g[2];
                let stacked = k.pallet && r.c.a[2] > 0;
                if beside >= key || (stacked && (r.c.a[2] + o[2] > self.door || (r.level && !r.pallet))) {
                    continue;
                }
                let press = k.weight / (o[0] as f32 * o[1] as f32);
                if r.level {
                    if press <= r.cap * 1.000_01 {
                        key = beside;
                        let c = Cuboid::at(r.c.a, *o);
                        best = Some((c, self.cap_on(kind, &c, r.cap)));
                    }
                    continue;
                }
                for corner in 0..4 {
                    let at = |a: usize| r.c.a[a] + if corner >> a & 1 == 1 { g[a] } else { 0 };
                    let c = Cuboid::at([at(0), at(1), r.c.a[2]], *o);
                    if let Some(cap) = ground(&c, self.tops.iter().copied().filter(|t| t.pallet || !stacked))
                        && press <= cap * 1.000_01
                    {
                        key = beside;
                        best = Some((c, self.cap_on(kind, &c, cap)));
                        break;
                    }
                }
            }
        }
        best
    }
}

/// What the ground under a box can take, or none when a part of its base is not carried.
fn ground(c: &Cuboid, tops: impl Iterator<Item = Top>) -> Option<f32> {
    if c.a[2] == 0 {
        return Some(f32::INFINITY);
    }
    let mut open = c.size(0) as i64 * c.size(1) as i64;
    let mut least = f32::INFINITY;
    for Top { c: t, cap, .. } in tops {
        if t.b[2] == c.a[2] && cap > 0.0 {
            let area = overlap(c.a[0], c.b[0], t.a[0], t.b[0]) as i64 * overlap(c.a[1], c.b[1], t.a[1], t.b[1]) as i64;
            if area > 0 {
                open -= area;
                least = least.min(cap);
            }
        }
    }
    (open <= 0).then_some(least)
}

/// Takes a box out of a list of largest free rooms. Pieces that are too small for any box
/// or fail the test are dropped.
fn cut(spaces: &mut Vec<Cuboid>, b: &Cuboid, least: &[i32; 3], fresh: &mut Vec<Cuboid>, keep: impl Fn(&Cuboid) -> bool) {
    fresh.clear();
    let mut i = 0;
    while i < spaces.len() {
        let s = spaces[i];
        if !s.intersects(b) {
            i += 1;
            continue;
        }
        spaces.swap_remove(i);
        for (a, &least) in least.iter().enumerate() {
            if b.a[a] - s.a[a] >= least {
                let mut n = s;
                n.b[a] = b.a[a];
                if keep(&n) {
                    fresh.push(n);
                }
            }
            if s.b[a] - b.b[a] >= least {
                let mut n = s;
                n.a[a] = b.b[a];
                if keep(&n) {
                    fresh.push(n);
                }
            }
        }
    }
    for k in 0..fresh.len() {
        let f = fresh[k];
        let inside =
            spaces.iter().any(|o| o.contains(&f)) || fresh.iter().enumerate().any(|(j, o)| j != k && o.contains(&f) && (*o != f || j < k));
        if !inside {
            spaces.push(f);
        }
    }
}
