//! Stacks worked out for the space at hand, instead of being listed beforehand.
//!
//! Every grid of equal boxes that fits the space is judged, with the same score as listed
//! blocks. Goods may stick out over the edge of the surface they stand on, as far as the
//! rules of the load allow it.

use super::score::{Keep, Pick, Power};
use super::task::{Scratch as Borrowed, State, Task};
use crate::engine::blocks::{Block, Build};
use crate::engine::contact::Around;
use crate::engine::slab::Slab;
use crate::engine::{EngineInput, Params};
use std::collections::HashMap;

/// One kind of box in one orientation.
#[derive(Clone, Copy)]
struct Family {
    item: u16,
    unit: [i32; 3],
    /// Boxes there are.
    stock: u32,
    /// Value of one box, scaled to the largest kind and raised to `Params::delta`.
    worth: f32,
    weight: f32,
    /// Pressure of one box on what carries it, and what it can carry itself.
    press: f32,
    allow: f32,
    /// Most boxes on top of each other.
    high: u32,
    floor_only: bool,
    stage: u8,
    pallet: bool,
}

impl Family {
    /// No stack in the hold has more boxes than this.
    fn most(&self, hold: [i32; 3], max_weight: f64) -> u32 {
        let room: i64 = (0..3).map(|a| (hold[a] / self.unit[a]) as i64).product();
        // Rounded up, because the search adds up weights in single precision.
        let heavy = if self.weight > 0.0 { max_weight * 1.001 / self.weight as f64 + 1.0 } else { f64::INFINITY };
        // Goods that are outside the hold can weigh more than the vehicle may carry.
        (self.stock as i64).min(room).min(heavy as i64).max(0) as u32
    }
}

/// A family that fits the space, with the most boxes along each axis.
#[derive(Clone, Copy)]
struct Fit {
    /// No stack of this family can score more.
    bound: f32,
    family: u32,
    stock: u32,
    most: [u32; 3],
}

/// What stays the same during the search, and the stacks that have been given a block.
pub struct Stacks {
    families: Vec<Family>,
    /// `n` to the power of `delta - gamma`: what `n` boxes score compared to one.
    gain: Vec<f32>,
    /// Rank of every stack that has been picked, by family and size. A long list of goods
    /// has more families than 16 bits count: one for every way every kind can lie.
    known: HashMap<(u32, [u16; 3]), u32>,
    /// Height of average goods that one unit of pressure can carry.
    lift: f32,
    /// Longest horizontal side of any box.
    widest: i32,
}

impl Stacks {
    pub fn new(input: &EngineInput, params: &Params, long: i32) -> Self {
        let families = families(input, params.delta);
        let most = families.iter().map(|f| f.most([long, input.size[1], input.size[2]], input.max_weight)).max().unwrap_or(0);
        let gain = (0..=most).map(|n| (n as f32).powf(params.delta - params.gamma)).collect();
        let (bulk, mass) = input.items.iter().filter(|i| i.count > 0 && !i.orients.is_empty()).fold((0.0, 0.0), |(v, m), i| {
            let one: f64 = i.orients[0].iter().map(|&d| d as f64).product();
            (v + one * i.count as f64, m + i.weight as f64 * i.count as f64)
        });
        let widest = families.iter().map(|f| f.unit[0].max(f.unit[1])).max().unwrap_or(0);
        Self { families, gain, known: HashMap::new(), lift: (bulk / f64::max(mass, 1e-9)) as f32, widest }
    }
}

#[derive(Clone, Copy)]
struct Stack {
    score: f32,
    family: u32,
    n: [u16; 3],
}

/// Memory that is reused from one call to the next.
#[derive(Default)]
pub struct Scratch {
    fits: Vec<Fit>,
    best: Vec<Stack>,
    counts: Vec<u32>,
    footing: Footing,
}

/// Lengths at which something beside the space ends. Stacks that end there too leave a flat
/// front for whatever comes next.
struct Flush {
    n: usize,
    at: [i32; 8],
}

impl Flush {
    fn new(ar: &Around, length: i32) -> Self {
        let mut f = Flush { n: 0, at: [0; 8] };
        for side in [&ar.near[1], &ar.far[1]] {
            if side.wall {
                continue;
            }
            for r in &side.r[..side.n] {
                if r[1] < length && f.n < f.at.len() && !f.at[..f.n].contains(&r[1]) {
                    f.at[f.n] = r[1];
                    f.n += 1;
                }
            }
        }
        f
    }

    /// Numbers of boxes that end just before or just behind one of the lengths.
    fn counts(&self, unit: i32, most: u32, out: &mut Vec<u32>) {
        out.clear();
        for &e in &self.at[..self.n] {
            let k = (e / unit) as u32;
            for k in [k, k + 1] {
                if k >= 1 && k < most && !out.contains(&k) {
                    out.push(k);
                }
            }
        }
    }
}

/// A top that goods on a surface may rest on, as a rectangle local to the anchor.
#[derive(Clone, Copy)]
struct Rest {
    /// From and to lengthwise, from and to crosswise.
    r: [i32; 4],
    cap: f32,
}

/// Where boxes of one family can stand on a surface when they may stick out over its edge.
#[derive(Default)]
struct Footing {
    rests: Vec<Rest>,
    /// Boxes in a row from the anchor that stand safely, for the first row, the first two
    /// rows and so on.
    rows: Vec<u32>,
}

impl Footing {
    /// Works out how many of the `stock` boxes of a family stand safely. Returns the least
    /// pressure any of the tops they rest on can take, or zero if not even the first box has
    /// a footing.
    ///
    /// `base` is the part of the surface that is solid throughout. A top that is too weak
    /// for a single layer must not be touched at all. Neither must one that carries nothing,
    /// like a wheel arch, not even by goods whose weight nobody has entered.
    fn measure(&mut self, unit: [i32; 2], most: [u32; 2], stock: u32, base: [i32; 2], share: f32, press: f32) -> f32 {
        self.rows.clear();
        let foot = unit[0] as f64 * unit[1] as f64;
        // With just half of its base on something a box is about to tip over.
        let need = (foot * share as f64 * (1.0 - 1e-6)).max(foot / 2.0 + 0.5);
        let mut weakest = f32::INFINITY;
        let mut along = most[0];
        for j in 0..most[1].min(stock) as i32 {
            along = along.min(stock / (j as u32 + 1));
            let y = [j * unit[1], (j + 1) * unit[1]];
            let mut i = if y[1] <= base[1] { (base[0] / unit[0]) as u32 } else { 0 };
            while i < along {
                let x = [i as i32 * unit[0], (i as i32 + 1) * unit[0]];
                let mut held = 0i64;
                let mut centre = false;
                for r in &self.rests {
                    let dx = x[1].min(r.r[1]) - x[0].max(r.r[0]);
                    let dy = y[1].min(r.r[3]) - y[0].max(r.r[2]);
                    if dx <= 0 || dy <= 0 {
                        continue;
                    }
                    if r.cap <= 0.0 || press > r.cap * share {
                        held = -1;
                        break;
                    }
                    held += dx as i64 * dy as i64;
                    let (mx, my) = (x[0] + x[1], y[0] + y[1]);
                    centre |= 2 * r.r[0] <= mx && mx <= 2 * r.r[1] && 2 * r.r[2] <= my && my <= 2 * r.r[3];
                    weakest = weakest.min(r.cap);
                }
                if !centre || (held as f64) < need {
                    break;
                }
                i += 1;
            }
            along = along.min(i);
            if along == 0 {
                break;
            }
            self.rows.push(along);
        }
        if self.rows.is_empty() { 0.0 } else { weakest }
    }

    /// Area of a base of this size that rests on something.
    fn area(&self, x: i32, y: i32) -> i64 {
        self.rests.iter().map(|r| (x.min(r.r[1]) - r.r[0]).max(0) as i64 * (y.min(r.r[3]) - r.r[2]).max(0) as i64).sum()
    }
}

fn families(input: &EngineInput, delta: f32) -> Vec<Family> {
    let largest = input.items.iter().filter(|i| i.count > 0).map(|i| i.value).fold(1e-12, f64::max);
    let mut out = Vec::new();
    for (i, it) in input.items.iter().enumerate() {
        for d in it.orients.iter().filter(|d| it.count > 0 && (0..3).all(|a| d[a] <= input.size[a])) {
            let foot = d[0] as f32 * d[1] as f32;
            let (press, allow) = (it.weight / foot, it.top_load / foot);
            let above = if press > 0.0 { (allow * 1.000_01 / press) as u32 } else { u32::MAX };
            out.push(Family {
                item: i as u16,
                unit: *d,
                stock: it.count.min(u16::MAX as u32),
                worth: ((it.value / largest) as f32).powf(delta),
                weight: it.weight,
                press,
                allow,
                high: if it.floor_only { 1 } else { above.saturating_add(1) },
                floor_only: it.floor_only,
                stage: it.stage,
                pallet: it.pallet,
            });
        }
    }
    out
}

/// Keeps `out` sorted from the best score down and no longer than `w`.
fn insert(out: &mut Vec<Stack>, p: Stack, w: usize) {
    if w == 1 {
        out.clear();
        out.push(p);
        return;
    }
    let at = out.partition_point(|o| o.score >= p.score);
    if out.len() == w {
        out.pop();
    }
    out.insert(at, p);
}

impl Task {
    /// Finds the best stacks for a space.
    pub(super) fn scan_stacks<K: Keep>(&mut self, st: &State, sp: usize, s: &mut Borrowed, keep: &mut K) {
        let most = keep.most();
        if self.share < 1.0 && st.room.get(sp).lo[2] > 0 {
            self.scan_room::<true>(st, sp, s, most);
        } else {
            self.scan_room::<false>(st, sp, s, most);
        }
        for k in 0..s.stacks.best.len() {
            let found = s.stacks.best[k];
            let rank = self.stack_block(found.family, found.n);
            let pick = Pick { score: found.score, rank };
            if pick.beats(&keep.worst()) {
                keep.put(pick);
            }
        }
    }

    /// The space with the room beside it that goods may stick out into, for at most one piece.
    fn widened(&self, st: &State, c: &Slab, widest: i32, flip: [bool; 3]) -> Slab {
        let hold = [self.length(st), self.input.size[1]];
        let mut e = *c;
        for ax in [1, 0] {
            if flip[ax] {
                e.lo[ax] = (e.lo[ax] - widest).max(0);
            } else {
                e.hi[ax] = (e.hi[ax] + widest).min(hold[ax]);
            }
            for q in st.tops.iter().chain(&st.walls) {
                if q.meets(&e.probe()) {
                    if flip[ax] { e.lo[ax] = q.hi[ax] } else { e.hi[ax] = q.lo[ax] }
                }
            }
        }
        e
    }

    /// Lists the tops that belong to the surface under a space.
    fn find_footing(&self, st: &State, e: &Slab, flip: [bool; 3], footing: &mut Footing) {
        let floor = e.lo[2];
        let local = |a: i32, b: i32, k: usize| {
            let (a, b) = if flip[k] { (e.hi[k] - b, e.hi[k] - a) } else { (a - e.lo[k], b - e.lo[k]) };
            (a.max(0), b.min(e.size(k)))
        };
        footing.rests.clear();
        for t in &st.floors {
            if t.hi[2] > floor || t.hi[2] < floor - self.level {
                continue;
            }
            let (x0, x1) = local(t.lo[0], t.hi[0], 0);
            let (y0, y1) = local(t.lo[1], t.hi[1], 1);
            if x0 < x1 && y0 < y1 {
                footing.rests.push(Rest { r: [x0, x1, y0, y1], cap: t.cap() * 1.000_01 });
            }
        }
    }

    /// `OVER` says that goods may stick out over the edge of the surface they stand on.
    fn scan_room<const OVER: bool>(&mut self, st: &State, sp: usize, s: &mut Borrowed, w: usize) {
        let Borrowed { around, stacks: Scratch { fits, best, counts, footing }, .. } = s;
        best.clear();
        let mut space = *st.room.get(sp);
        space.hi[0] = space.hi[0].min(self.length(st));
        let flip = self.frame.flips(&space);
        let base = space.dims();
        let Some(widest) = self.stacks.as_ref().map(|k| k.widest) else { return };
        if OVER {
            space = self.widened(st, &space, widest, flip);
            self.find_footing(st, &space, flip, footing);
        }
        let size = space.dims();
        let weight_left = self.weight_left(st);
        let on_floor = space.lo[2] == 0;
        // Room for pallets above what stands here already, and whether pallets may stand here.
        let (under_door, barred) = (self.door - space.lo[2], space.barred());
        let cap = space.cap() * 1.000_01;
        let Some(stacks) = &self.stacks else { return };
        fits.clear();
        let mut lead = (0.0f32, 0usize);
        for (k, f) in stacks.families.iter().enumerate() {
            let mut stock = st.left[f.item as usize] as u32;
            let room = (0..3).all(|a| f.unit[a] <= size[a]) && f.press <= cap && f.weight <= weight_left;
            if stock == 0 || !room || f.stage != st.stage || (f.floor_only && !on_floor) {
                continue;
            }
            let mut high = f.high.min((size[2] / f.unit[2]) as u32);
            if f.press > 0.0 {
                high = high.min((cap / f.press) as u32);
                stock = stock.min((weight_left / f.weight) as u32);
            }
            let mut most = [(size[0] / f.unit[0]) as u32, (size[1] / f.unit[1]) as u32, high];
            if f.pallet {
                // Pallets stand on one another no higher than the door. One alone on the floor
                // only has to get in.
                if !on_floor && (barred || f.unit[2] > under_door) {
                    continue;
                }
                most[2] = high.min((under_door / f.unit[2]).max(1) as u32);
                // They never stick out over what they stand on.
                if OVER {
                    most = [most[0].min((base[0] / f.unit[0]) as u32), most[1].min((base[1] / f.unit[1]) as u32), most[2]];
                    if most[0] == 0 || most[1] == 0 {
                        continue;
                    }
                }
            }
            let bound = f.worth * stacks.gain[stock.min(most[0].saturating_mul(most[1].saturating_mul(most[2]))) as usize];
            if bound > lead.0 {
                lead = (bound, fits.len());
            }
            fits.push(Fit { bound, family: k as u32, stock, most });
        }
        if fits.is_empty() {
            return;
        }
        fits.swap(0, lead.1);
        let hold = [self.length(st), self.input.size[1], self.input.size[2]];
        around.look(&space, &st.tops, &hold, &self.touch, &flip);

        let ar: &Around = around;
        let flush = Flush::new(ar, size[0]);
        let [l, d, h] = size;
        let inv = [1.0 / l as f32, 1.0 / d as f32, 1.0 / h as f32];
        let (contact_power, room_power): (&Power, &Power) = (&self.contact, &self.room);
        let twice = |gap: i32, a: usize| if gap <= self.touch[a] { 2.0 } else { 1.0 };
        // As long as more boxes score more, lower and narrower stacks can be left out in one go
        // once the most boxes they could have are not enough.
        let rising = self.params.delta >= self.params.gamma;
        let mut worst = 0.0f32;
        for fit in fits.iter() {
            if fit.bound <= worst {
                continue;
            }
            let f = &stacks.families[fit.family as usize];
            let [ux, uy, uz] = f.unit;
            flush.counts(ux, fit.most[0], counts);
            let mut most = fit.most;
            // Stacks that stay on the solid part may be as heavy as the space allows, others
            // press on less than their whole base.
            let mut high_over = 0;
            let over = OVER && !f.pallet;
            if over {
                let weakest = footing.measure([ux, uy], [most[0], most[1]], fit.stock, [base[0], base[1]], self.share, f.press);
                most[1] = footing.rows.len() as u32;
                high_over = if f.press > 0.0 { (weakest * self.share / f.press) as u32 } else { u32::MAX };
            }
            let gain = |n: u32| f.worth * stacks.gain[n.min(fit.stock) as usize];
            for nz in (1..=most[2].min(fit.stock)).rev() {
                let row = nz.saturating_mul(fit.most[0]);
                if rising && gain(row.saturating_mul(fit.most[1])) <= worst {
                    break;
                }
                let z = nz as i32 * uz;
                // Room above that the stack is too weak to have filled is lost.
                let mut above = self.reach[2][(h - z) as usize] as f32;
                let left = (f.allow - (nz - 1) as f32 * f.press).min(space.cap() - nz as f32 * f.press);
                above = above.min(left * stacks.lift);
                let used_z = (z as f32 + above.max(0.0)) * inv[2];
                for ny in (1..=most[1].min(fit.stock / nz)).rev() {
                    if rising && gain(row.saturating_mul(ny)) <= worst {
                        break;
                    }
                    let y = ny as i32 * uy;
                    if over {
                        let solid = if y <= base[1] { (base[0] / ux) as u32 } else { 0 };
                        most[0] = if nz <= high_over { footing.rows[ny as usize - 1] } else { solid };
                        if most[0] == 0 {
                            continue;
                        }
                    }
                    let used_yz = (y + self.reach[1][(d - y) as usize]) as f32 * inv[1] * used_z;
                    let cross = ny * nz;
                    let longest = most[0].min(fit.stock / cross);
                    if gain(longest * cross) <= worst {
                        continue;
                    }
                    let ax = y as f32 * z as f32;
                    let front = ar.near[0].area(y, z, i32::MAX);
                    let shorter = counts.iter().copied().filter(|&k| k < longest);
                    for nx in std::iter::once(longest).chain(shorter) {
                        let x = nx as i32 * ux;
                        let used = (x + self.reach[0][(l - x) as usize]) as f32 * inv[0] * used_yz;
                        let used = room_power.of(used);
                        let (ay, az) = (x as f32 * z as f32, x as f32 * y as f32);
                        let total = 2.0 * (ax + ay + az);
                        let base = gain(nx * cross) * used;
                        let reach = (ax * twice(l - x, 0) + ay * twice(d - y, 1) + az * twice(h - z, 2)) / total;
                        if base * contact_power.of(reach) <= worst {
                            continue;
                        }
                        let held = if over { footing.area(x, y) } else { x as i64 * y as i64 };
                        let mut contact = front + ar.near[1].area(x, z, i32::MAX) + held;
                        if l - x <= self.touch[0] {
                            contact += ar.far[0].area(y, z, self.touch[0] - (l - x));
                        }
                        if d - y <= self.touch[1] {
                            contact += ar.far[1].area(x, z, self.touch[1] - (d - y));
                        }
                        if h - z <= self.touch[2] {
                            contact += ar.far[2].area(x, y, self.touch[2] - (h - z));
                        }
                        let score = base * contact_power.of(contact as f32 / total);
                        if score > worst {
                            insert(best, Stack { score, family: fit.family, n: [nx as u16, ny as u16, nz as u16] }, w);
                            if best.len() == w {
                                worst = best[w - 1].score;
                            }
                        }
                    }
                }
            }
        }
    }

    /// The rank of a stack, which gets a block when it is picked for the first time.
    fn stack_block(&mut self, family: u32, n: [u16; 3]) -> u32 {
        let key = (family, n);
        let Some(stacks) = &self.stacks else { return u32::MAX };
        if let Some(&rank) = stacks.known.get(&key) {
            return rank;
        }
        let f = stacks.families[family as usize];
        let boxes = n.iter().map(|&k| k as u32).product::<u32>();
        let dim = [0, 1, 2].map(|a| f.unit[a] * n[a] as i32);
        let value = self.input.items[f.item as usize].value * boxes as f64;
        let rank = self.add(Block {
            dim,
            boxes,
            value,
            volume: f.unit.iter().map(|&v| v as i64).product::<i64>() * boxes as i64,
            weight: f.weight * boxes as f32,
            press: f.press * n[2] as f32,
            top: (f.allow - (n[2] - 1) as f32 * f.press).max(0.0),
            lid: [dim[0], dim[1]],
            floor_only: f.floor_only,
            stage: f.stage,
            on_pallets: f.pallet,
            pallet_top: if f.pallet { dim[2] } else { 0 },
            lid_pallets: f.pallet,
            com_x: f.unit[0] as f32 * n[0] as f32 / 2.0,
            need: vec![(f.item, boxes as u16)],
            build: Build::Grid { item: f.item, n, unit: f.unit },
        });
        if let Some(stacks) = &mut self.stacks {
            stacks.known.insert(key, rank);
        }
        rank
    }
}
