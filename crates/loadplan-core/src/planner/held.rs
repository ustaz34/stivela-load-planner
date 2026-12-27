//! Vehicles that were loaded by hand: what their goods still carry, and which room goods
//! of another unloading stop must leave free.

use super::Invalid;
use crate::engine::Fixed;
use crate::geom::Cuboid;
use crate::model::{Group, Kind, Load, Loaded};
use crate::{order, verify};
use std::collections::HashMap;

pub struct Held {
    pub kind: usize,
    pub groups: Vec<Group>,
}

/// The least fraction of its base that a piece at the bottom of `g` finds on `under`.
/// Pieces that hang in the air do not count: nobody knows what holds them.
fn share(under: &[&Fixed], g: &Group) -> f64 {
    let base = g.unit[0] as f64 * g.unit[1] as f64;
    let mut least = 1.0f64;
    for x in 0..g.n[0] as i32 {
        for y in 0..g.n[1] as i32 {
            let c = Cuboid::at([g.pos[0] + x * g.unit[0], g.pos[1] + y * g.unit[1], g.pos[2]], g.unit);
            let held: i64 = under.iter().map(|f| f.c.footprint_overlap(&c)).sum();
            if held > 0 {
                least = least.min(held as f64 / base);
            }
        }
    }
    least
}

/// The room the goods of `g` take up, with the gap behind them in both directions. Goods
/// that were planned when another gap was asked for do not bring it along, and nothing new
/// may move up closer to them than to anything else.
fn room(load: &Load, g: &Group) -> Cuboid {
    let gap = load.rules.gap.max(0);
    let sorted = |mut d: [i32; 3]| {
        d.sort_unstable();
        d
    };
    let bare = sorted(g.unit) == sorted(load.items[g.item as usize].size);
    let dim = g.dim();
    Cuboid::new(
        g.pos,
        std::array::from_fn(|a| {
            // A piece is at least 1 mm thick, however small it is drawn.
            let missing = if bare { gap } else { gap.saturating_add(1).saturating_sub(g.unit[a]).max(0) };
            g.pos[a] + dim[a] + if a < 2 { missing.min(1_000_000) } else { 0 }
        }),
    )
}

/// Goods in their place, on top of `below`, with what may still be put on them.
pub fn settle(load: &Load, below: &[Fixed], groups: &[Group], stage: impl Fn(u32) -> u8) -> Vec<Fixed> {
    let level = load.level();
    let mut groups = groups.to_vec();
    groups.sort_by_key(|g| g.pos[2]);
    let mut out: Vec<Fixed> = Vec::with_capacity(groups.len());
    let mut spots = Vec::new();
    for g in &groups {
        let it = &load.items[g.item as usize];
        let c = room(load, g);
        let foot = g.unit[0] as f64 * g.unit[1] as f64;
        let press = it.weight / foot;
        // The load on top is spread over the footprint with the gap, as in the search.
        let limit = it.top_load.unwrap_or(f64::INFINITY);
        let own = if it.floor_only { 0.0 } else { limit / foot - press * (g.n[2] as f64 - 1.0) };
        let under: Vec<&Fixed> = below.iter().chain(&out).filter(|f| touches(f, &c, level)).collect();
        let weakest = under.iter().map(|f| f.cap as f64).fold(f64::INFINITY, f64::min);
        // Goods that stick out press harder on the part that holds them.
        let rest = weakest * share(&under, g) - press * g.n[2] as f64;
        if rest < -1e-6 * press {
            spots.push(c);
        }
        let cap = own.min(rest).max(0.0) as f32;
        out.push(Fixed { c, cap, weight: it.weight * g.count() as f64, stage: stage(g.item), pallet: it.kind == Kind::Pallet });
    }
    if !spots.is_empty() {
        allow_for(&spots, load, &groups, &mut out);
    }
    out
}

/// The search takes a surface for one that stands the same pressure everywhere, and never
/// puts more on any part of it. A person may: a heavy box in one spot is fine as long as its
/// weight is not too much. But then the goods below stand less than the usual pressure on
/// the rest of their surface.
fn allow_for(spots: &[Cuboid], load: &Load, groups: &[Group], placed: &mut [Fixed]) {
    let level = load.level();
    // Pressure that may be added everywhere on top of a group and the goods on it.
    let mut more: Vec<f64> = Vec::with_capacity(groups.len());
    for (i, (g, kg)) in groups.iter().zip(verify::on_top(load, groups)).enumerate() {
        let c = placed[i].c;
        let mut most = f64::INFINITY;
        if spots.iter().any(|s| s.a[2] >= c.b[2] && s.footprint_overlap(&c) > 0) {
            let limit = load.items[g.item as usize].top_load.unwrap_or(f64::INFINITY);
            most = (limit - kg).max(0.0) / (g.unit[0] as f64 * g.unit[1] as f64);
        }
        let under: Vec<usize> = (0..i).filter(|&j| touches(&placed[j], &c, level)).collect();
        let weakest = under.iter().map(|&j| more[j]).fold(f64::INFINITY, f64::min);
        let under: Vec<&Fixed> = under.iter().map(|&j| &placed[j]).collect();
        more.push(most.min(weakest * share(&under, g)));
        placed[i].cap = placed[i].cap.min(more[i] as f32);
    }
}

/// Whether a block at `c` rests on `f`.
fn touches(f: &Fixed, c: &Cuboid, level: i32) -> bool {
    (0..=level).contains(&(c.a[2] - f.c.b[2])) && f.c.footprint_overlap(c) > 0
}

/// The part of every block that lies in the hold. Whatever sticks out is no matter for the
/// goods inside.
pub fn inside(fixed: Vec<Fixed>, hold: [i32; 3]) -> Vec<Fixed> {
    let whole = Cuboid::new([0; 3], hold);
    fixed.into_iter().filter_map(|f| f.c.intersection(&whole).map(|c| Fixed { c, ..f })).collect()
}

/// Room that goods of stage `s` must keep clear of: the way out of goods that leave
/// earlier, the corner behind goods that leave later, and the room right under goods that
/// stick out over what they stand on. What fills that room would have to help carrying.
pub fn closed(fixed: &[Fixed], hold: [i32; 3], s: u8, level: i32) -> Vec<Cuboid> {
    let mut out = Vec::new();
    for f in fixed {
        let Cuboid { a, b } = f.c;
        if f.stage > s && b[0] < hold[0] {
            out.push(Cuboid::new([b[0], a[1], a[2]], [hold[0], b[1], b[2]]));
        } else if f.stage < s && a[0] > 0 {
            out.push(Cuboid::new([0, a[1], a[2]], [a[0], b[1], b[2]]));
        }
        let ground = || fixed.iter().filter(|o| touches(o, &f.c, level)).map(|o| o.c.footprint_overlap(&f.c)).sum::<i64>();
        if a[2] > level && ground() < f.c.size(0) as i64 * f.c.size(1) as i64 {
            out.push(Cuboid::new([a[0], a[1], a[2] - level - 1], [b[0], b[1], a[2]]));
        }
    }
    out
}

/// Checks what was loaded by hand as far as the planner depends on it. Whether it is a
/// good arrangement is not its business.
pub fn read(load: &Load, loaded: Vec<Loaded>) -> Result<Vec<Held>, Invalid> {
    let mut left: Vec<u32> = load.items.iter().map(|i| i.qty).collect();
    let mut free: Vec<u32> = load.fleet.iter().map(|f| f.count.unwrap_or(u32::MAX)).collect();
    let mut out = Vec::with_capacity(loaded.len());
    for (v, l) in loaded.into_iter().enumerate() {
        let vehicle = free.get_mut(l.fleet as usize).filter(|n| **n > 0);
        if vehicle.map(|n| *n -= 1).is_none() || !take(&mut left, &l.groups) {
            return Err(Invalid::Loaded(v as u32));
        }
        out.push(Held { kind: l.fleet as usize, groups: order::merge(l.groups) });
    }
    Ok(out)
}

/// Takes the pieces of `groups` off `left`. False if there are not as many, or if a group
/// has a place or a size that makes no sense.
pub fn take(left: &mut [u32], groups: &[Group]) -> bool {
    // Neither goods nor the gap behind them can be larger than this.
    const MOST: i64 = 1_000_000;
    groups.iter().all(|g| {
        let sane = g.pos.iter().all(|&d| (0..MOST).contains(&(d as i64)))
            && (0..3).all(|a| g.n[a] > 0 && g.unit[a] > 0 && g.n[a] as i64 * (g.unit[a] as i64) < 2 * MOST)
            && (g.n[0] as u64 * g.n[1] as u64 * g.n[2] as u64) <= 60_000;
        let rest = left.get(g.item as usize).filter(|_| sane).and_then(|q| q.checked_sub(g.count()));
        rest.is_some_and(|r| {
            left[g.item as usize] = r;
            true
        })
    })
}

/// Whether one of the pieces of `g` lies at `pos`.
fn has(g: &Group, item: u32, unit: [i32; 3], pos: [i32; 3]) -> bool {
    let along = |a: usize| {
        let d = pos[a] - g.pos[a];
        d >= 0 && d % unit[a] == 0 && d / unit[a] < g.n[a] as i32
    };
    g.item == item && g.unit == unit && (0..3).all(along)
}

/// Every piece of `part` lies in `groups` just the same, and as many of them where several
/// lie in one place.
pub fn includes(groups: &[Group], part: &[Group]) -> bool {
    let mut unmet: HashMap<_, u32> = HashMap::new();
    let mut open = 0u64;
    for p in part {
        for pos in p.pieces() {
            *unmet.entry((p.item, p.unit, pos)).or_default() += 1;
            open += 1;
        }
    }
    for g in groups {
        for pos in g.pieces() {
            if let Some(n) = unmet.get_mut(&(g.item, g.unit, pos)).filter(|n| **n > 0) {
                *n -= 1;
                open -= 1;
            }
        }
    }
    open == 0
}

/// `groups` without the pieces of `part`.
pub fn without(groups: &[Group], part: &[Group]) -> Vec<Group> {
    let mut out = Vec::with_capacity(groups.len());
    for g in groups {
        let c = Cuboid::at(g.pos, g.dim());
        let near: Vec<&Group> = part.iter().filter(|p| p.item == g.item && Cuboid::at(p.pos, p.dim()).intersects(&c)).collect();
        if near.is_empty() {
            out.push(*g);
        } else {
            let rest = g.pieces().filter(|&pos| !near.iter().any(|p| has(p, g.item, g.unit, pos)));
            out.extend(rest.map(|pos| Group { pos, n: [1; 3], ..*g }));
        }
    }
    out
}
