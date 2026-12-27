//! Block generation.
//!
//! A *grid* block is one kind of box in one orientation, repeated along the three axes.
//! A *joined* block puts two smaller blocks side by side when the pair is still tight.
//! The search only ever places blocks, which keeps its steps large and its walls flat.
//!
//! Joined blocks may hold small voids, so their top is not always level. With full support
//! every block knows the rectangle at its low corner that others may stand on, its *lid*.

use super::keys::{KeyMap, KeySet, mix};
use super::pairs::{Partners, Scale};
use super::{EngineInput, Params, Support};
use std::collections::hash_map::Entry;

#[derive(Clone, Copy, Debug)]
pub enum Build {
    Grid { item: u16, n: [u16; 3], unit: [i32; 3] },
    Join { axis: u8, a: u32, b: u32 },
}

#[derive(Clone, Debug)]
pub struct Block {
    pub dim: [i32; 3],
    pub boxes: u32,
    pub value: f64,
    pub volume: i64,
    pub weight: f32,
    /// Highest pressure this block puts on whatever carries it (kg per square unit).
    pub press: f32,
    /// Pressure that may still be put on top of it.
    pub top: f32,
    /// Length and width of the level area at the low corner of its top. Only kept up to date
    /// when full support is asked for.
    pub lid: [i32; 2],
    pub floor_only: bool,
    pub stage: u8,
    /// Some pallet stands at the bottom: above the floor, the block needs pallets under it.
    pub on_pallets: bool,
    /// Top of the highest pallet in the block, zero without any.
    pub pallet_top: i32,
    /// The lid is made of pallets alone, so pallets may stand on it.
    pub lid_pallets: bool,
    /// Lengthwise distance of the centre of gravity from the front face of the block.
    pub com_x: f32,
    /// Boxes used, as (item, count), sorted by item.
    pub need: Vec<(u16, u16)>,
    pub build: Build,
}

/// How many times blocks are joined to larger ones.
const GENERATIONS: u32 = 5;
/// Share of the free places in the list that one generation of joined blocks may take.
const SHARE: f64 = 0.5;

pub fn generate(input: &EngineInput, params: &Params) -> Vec<Block> {
    let mut seen = KeySet::with_capacity_and_hasher(params.max_blocks * 2, Default::default());
    let mut blocks = grids(input, params, &mut seen);
    join(&mut blocks, input, params);
    blocks
}

fn grids(input: &EngineInput, params: &Params, seen: &mut KeySet) -> Vec<Block> {
    let fitting = || {
        let all = input.items.iter().flat_map(|it| it.orients.iter().map(|d| (maxima(input, d, it), it.count)));
        all.filter(|(m, _)| !m.contains(&0))
    };
    // Every orientation is there as a single box at least.
    let room = (params.max_blocks * 7 / 10).max(fitting().count());
    // Hundreds of kinds of small boxes can be piled up in billions of ways, so counting ends
    // as soon as the list is too long.
    let fits = |grids_of: &dyn Fn([u32; 3], u32) -> usize| {
        let mut total = 0;
        fitting().all(|(m, count)| {
            total += grids_of(m, count);
            total <= room
        })
    };
    // Large loads would create far more grids than the search can look at, so the steps
    // along each axis are thinned out until the list fits.
    let mut dense = usize::MAX;
    if !fits(&count_combos) {
        dense = 24;
        while dense > 1 && !fits(&|m, count| count_thinned(m, count, dense)) {
            dense -= 1;
        }
    }

    let mut out = Vec::new();
    for (i, it) in input.items.iter().enumerate() {
        if it.count == 0 {
            continue;
        }
        for d in &it.orients {
            let m = maxima(input, d, it);
            if m.contains(&0) {
                continue;
            }
            let foot = d[0] as f32 * d[1] as f32;
            let unit_press = it.weight / foot;
            let allow = it.top_load / foot;
            let mut list = if dense == usize::MAX { all_combos(m, it.count) } else { thinned(m, it.count, dense) };
            if !list.contains(&[1, 1, 1]) {
                list.push([1, 1, 1]);
            }
            for n in list {
                if it.floor_only && n[2] > 1 {
                    continue;
                }
                let above = (n[2] - 1) as f32 * unit_press;
                if above > allow * 1.000_01 {
                    continue;
                }
                let boxes = n[0] * n[1] * n[2];
                let b = Block {
                    dim: [d[0] * n[0] as i32, d[1] * n[1] as i32, d[2] * n[2] as i32],
                    boxes,
                    value: it.value * boxes as f64,
                    volume: d.iter().map(|&v| v as i64).product::<i64>() * boxes as i64,
                    weight: it.weight * boxes as f32,
                    press: unit_press * n[2] as f32,
                    top: (allow - above).max(0.0),
                    lid: [d[0] * n[0] as i32, d[1] * n[1] as i32],
                    floor_only: it.floor_only,
                    stage: it.stage,
                    on_pallets: it.pallet,
                    pallet_top: if it.pallet { d[2] * n[2] as i32 } else { 0 },
                    lid_pallets: it.pallet,
                    com_x: d[0] as f32 * n[0] as f32 / 2.0,
                    need: vec![(i as u16, boxes as u16)],
                    build: Build::Grid { item: i as u16, n: [n[0] as u16, n[1] as u16, n[2] as u16], unit: *d },
                };
                if b.weight as f64 <= input.max_weight && seen.insert(key(&b.dim, need_sum(&b.need))) {
                    out.push(b);
                }
            }
        }
    }
    out
}

/// Most boxes along each axis. Pallets stand on one another no higher than the door.
fn maxima(input: &EngineInput, d: &[i32; 3], it: &super::EngineItem) -> [u32; 3] {
    let m = |a: usize| ((input.size[a] / d[a].max(1)) as u32).min(it.count);
    let stacked = if it.pallet { ((input.stack_height() / d[2].max(1)).max(1) as u32).min(m(2)) } else { m(2) };
    [m(0), m(1), stacked]
}

fn count_combos(m: [u32; 3], count: u32) -> usize {
    let mut n = 0;
    for z in 1..=m[2] {
        for y in 1..=m[1].min(count / z) {
            n += m[0].min(count / (z * y)) as usize;
        }
    }
    n
}

fn all_combos(m: [u32; 3], count: u32) -> Vec<[u32; 3]> {
    let mut v = Vec::new();
    for z in 1..=m[2] {
        for y in 1..=m[1].min(count / z) {
            for x in 1..=m[0].min(count / (z * y)) {
                v.push([x, y, z]);
            }
        }
    }
    v
}

/// Steps kept along an axis with `m` positions: the first few, the last few, simple
/// fractions, and a geometric ladder in between. They are put into `v`.
fn steps(m: u32, dense: usize, v: &mut Vec<u32>) {
    v.clear();
    if m as usize <= dense {
        v.extend(1..=m);
        return;
    }
    v.extend([1, m]);
    for k in 2..=(dense as u32) {
        v.push(m / k);
        v.push(m + 1 - k.min(m));
        v.push(k);
        if v.len() > 4 * dense {
            break;
        }
    }
    let mut g = 1.0f64;
    while g < m as f64 {
        v.push(g as u32);
        g *= 1.0 + 1.0 / dense as f64;
    }
    v.retain(|&x| x >= 1 && x <= m);
    v.sort_unstable();
    v.dedup();
    if v.len() > dense {
        let (keep, last) = (dense.max(2), v.len() - 1);
        // Every entry moves towards the front, so none is overwritten before it is read.
        for i in 0..keep {
            v[i] = v[i * last / (keep - 1)];
        }
        v.truncate(keep);
        v.dedup();
    }
}

fn thinned(m: [u32; 3], count: u32, dense: usize) -> Vec<[u32; 3]> {
    let mut v = Vec::new();
    let (mut xs, mut ys, mut zs) = (Vec::new(), Vec::new(), Vec::new());
    steps(m[2], dense, &mut zs);
    for &z in &zs {
        steps(m[1].min(count / z).max(1), dense, &mut ys);
        for &y in &ys {
            if z * y > count {
                continue;
            }
            steps(m[0].min(count / (z * y)).max(1), dense, &mut xs);
            for &x in &xs {
                if x * y * z <= count {
                    v.push([x, y, z]);
                }
            }
        }
    }
    v.sort_unstable();
    v.dedup();
    v
}

/// Length of the list [`thinned`] returns, without building it. An axis with `m` positions
/// keeps `min(m, dense)` of them.
fn count_thinned(m: [u32; 3], count: u32, dense: usize) -> usize {
    let mut n = 0;
    let (mut ys, mut zs) = (Vec::new(), Vec::new());
    steps(m[2], dense, &mut zs);
    for &z in &zs {
        steps(m[1].min(count / z), dense, &mut ys);
        for &y in &ys {
            n += (m[0].min(count / (z * y)) as usize).min(dense);
        }
    }
    n
}

/// Fingerprint of the boxes a block uses. It is a plain sum, so the fingerprint of a pair
/// is the sum of both and a pair can be recognised as a duplicate before it is built.
fn need_sum(need: &[(u16, u16)]) -> u64 {
    need.iter().fold(0, |h, &(i, n)| h.wrapping_add((mix(i as u64 + 1) | 1).wrapping_mul(n as u64)))
}

/// Two blocks of the same size made of the same boxes are the same to the search.
fn key(dim: &[i32; 3], need_sum: u64) -> u64 {
    let size = mix(mix(dim[0] as u64 | (dim[1] as u64) << 32) ^ dim[2] as u64);
    mix(size.wrapping_add(need_sum))
}

/// Whether there are enough boxes for both lists together.
#[inline]
fn enough(a: &[(u16, u16)], b: &[(u16, u16)], items: &[super::EngineItem]) -> bool {
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        if a[i].0 == b[j].0 && a[i].1 as u32 + b[j].1 as u32 > items[a[i].0 as usize].count {
            return false;
        }
        let (x, y) = (a[i].0, b[j].0);
        i += (x <= y) as usize;
        j += (y <= x) as usize;
    }
    true
}

/// Adds up two lists of boxes.
fn merge_need(a: &[(u16, u16)], b: &[(u16, u16)]) -> Vec<(u16, u16)> {
    let mut out = Vec::with_capacity(a.len() + b.len());
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        let (x, y) = (a[i], b[j]);
        out.push(if x.0 == y.0 { (x.0, x.1 + y.1) } else { x.min(y) });
        i += (x.0 <= y.0) as usize;
        j += (y.0 <= x.0) as usize;
    }
    out.extend_from_slice(&a[i..]);
    out.extend_from_slice(&b[j..]);
    out
}

/// Two blocks that would make a tight one side by side.
#[derive(Clone, Copy)]
struct Pair {
    merit: f32,
    a: u32,
    b: u32,
    axis: u8,
}

/// Joins blocks to larger ones, generation by generation, until the list is full.
///
/// When there are more pairs than places the most solid ones win, equally solid ones by
/// lot. Taking them in the order they are found would favour the goods listed first.
fn join(blocks: &mut Vec<Block>, input: &EngineInput, params: &Params) {
    let full = input.support != Support::None;
    let max_blocks = params.max_blocks;
    let scales = [0, 1, 2].map(|axis| Scale::new(blocks, axis, input.size[axis]));
    let mut seen: KeyMap = blocks.iter().enumerate().map(|(i, b)| (key(&b.dim, need_sum(&b.need)), i as u32)).collect();
    let mut rng = params.seed ^ 0x6A09_E667_F3BC_C909;
    let mut found: Vec<Pair> = Vec::new();
    let mut from = 0;
    for generation in 1..=GENERATIONS {
        let end = blocks.len();
        if from == end || end >= max_blocks {
            break;
        }
        found.clear();
        let n = end - from;
        let step = stride(n);
        for axis in 0..3 {
            let partners = Partners::new(blocks, axis, input.size, &scales, params.min_fill);
            // A list too long to look through completely is sampled at even steps.
            let had = found.len();
            for i in 0..n {
                let p = from + (i * step) % n;
                partners.find(blocks, p, |q| {
                    // Pairs inside the newest generation would otherwise be found twice.
                    let (x, y) = (&blocks[p], &blocks[q]);
                    if (q >= from && q < p) || x.stage != y.stage || !enough(&x.need, &y.need, &input.items) {
                        return;
                    }
                    let alike = |k: usize| x.dim[k].max(y.dim[k]) * 10 <= x.dim[k].min(y.dim[k]) * 11;
                    if !alike((axis + 1) % 3) || !alike((axis + 2) % 3) {
                        return;
                    }
                    let mut dim = [0, 1, 2].map(|k| x.dim[k].max(y.dim[k]) as f64);
                    dim[axis] = (x.dim[axis] + y.dim[axis]) as f64;
                    let solid = (x.volume + y.volume) as f64 / (dim[0] * dim[1] * dim[2]);
                    rng = rng.wrapping_mul(0x5851_F42D_4C95_7F2D).wrapping_add(0x1405_7B7E_F767_814F);
                    let lot = (rng >> 40) as f32 / (1u64 << 24) as f32;
                    found.push(Pair { merit: solid as f32 + 1e-4 * lot, a: p as u32, b: q as u32, axis: axis as u8 });
                });
                if found.len() - had > max_blocks {
                    break;
                }
            }
        }
        let room = max_blocks - end;
        let quota = if generation == GENERATIONS { room } else { (room as f64 * SHARE) as usize };
        // Only the head of the list is needed in order. Some of it turns out to be doubles.
        let order = |x: &Pair, y: &Pair| y.merit.total_cmp(&x.merit).then((x.a, x.b, x.axis).cmp(&(y.a, y.b, y.axis)));
        let head = quota * 3;
        if head > 0 && found.len() > head {
            found.select_nth_unstable_by(head - 1, order);
            found.truncate(head);
        }
        found.sort_unstable_by(order);
        for f in &found {
            if blocks.len() - end >= quota {
                break;
            }
            let (a, b, axis) = (f.a as usize, f.b as usize, f.axis as usize);
            // Heavy, sturdy or tall goods may have to come first.
            let swapped = (axis == 2 || full) && a != b;
            let block =
                combine(blocks, a, b, axis, input, full).or_else(|| if swapped { combine(blocks, b, a, axis, input, full) } else { None });
            let Some(block) = block else { continue };
            match seen.entry(key(&block.dim, need_sum(&block.need))) {
                Entry::Vacant(e) => {
                    e.insert(blocks.len() as u32);
                    blocks.push(block);
                }
                // The same boxes in the same room, but more of the top is of use.
                Entry::Occupied(e) => {
                    let old = *e.get() as usize;
                    if old >= end && block.lid[0] >= blocks[old].lid[0] && block.lid[1] >= blocks[old].lid[1] {
                        blocks[old] = block;
                    }
                }
            }
        }
        from = end;
    }
}

/// A step that visits `0..n` evenly when repeated modulo `n`.
fn stride(n: usize) -> usize {
    let gcd = |mut a: usize, mut b: usize| {
        while b > 0 {
            (a, b) = (b, a % b);
        }
        a
    };
    let mut s = ((n as f64 * 0.618) as usize).max(1);
    while gcd(s, n) != 1 {
        s += 1;
    }
    s
}

/// Block `b` behind, beside or on top of block `a`, if goods and limits allow it.
fn combine(blocks: &[Block], a: usize, b: usize, axis: usize, input: &EngineInput, full: bool) -> Option<Block> {
    let (x, y) = (&blocks[a], &blocks[b]);
    let (press, top, lid, lid_pallets);
    // Where the pallets of `y` end up.
    let raised = if axis == 2 && y.pallet_top > 0 { x.dim[2] + y.pallet_top } else { y.pallet_top };
    if axis == 2 {
        if y.floor_only || y.press > x.top * 1.000_01 {
            return None;
        }
        // Pallets on top stand on pallets, all of them no higher than the door.
        let on_lid = x.lid_pallets && y.dim[0] <= x.lid[0] && y.dim[1] <= x.lid[1];
        if y.pallet_top > 0 && (raised > input.stack_height() || (y.on_pallets && !on_lid)) {
            return None;
        }
        if full && (y.dim[0] > x.lid[0] || y.dim[1] > x.lid[1]) {
            return None;
        }
        press = x.press + y.press;
        top = (x.top - y.press).min(y.top).max(0.0);
        lid = y.lid;
        lid_pallets = y.lid_pallets;
    } else {
        press = x.press.max(y.press);
        top = x.top.min(y.top);
        lid = if full { join_lids(x, y, axis)? } else { x.lid };
        lid_pallets = x.lid_pallets && (lid == x.lid || y.lid_pallets);
    }
    let weight = x.weight + y.weight;
    if weight as f64 > input.max_weight {
        return None;
    }
    let far = y.com_x + if axis == 0 { x.dim[0] as f32 } else { 0.0 };
    let com_x = if weight > 0.0 { (x.com_x * x.weight + far * y.weight) / weight } else { 0.0 };
    let mut dim = [0, 1, 2].map(|k| x.dim[k].max(y.dim[k]));
    dim[axis] = x.dim[axis] + y.dim[axis];
    Some(Block {
        dim,
        boxes: x.boxes + y.boxes,
        value: x.value + y.value,
        volume: x.volume + y.volume,
        weight,
        press,
        top,
        lid,
        floor_only: x.floor_only || y.floor_only,
        stage: x.stage,
        on_pallets: x.on_pallets || (axis != 2 && y.on_pallets),
        pallet_top: x.pallet_top.max(raised),
        lid_pallets,
        com_x,
        need: merge_need(&x.need, &y.need),
        build: Build::Join { axis: axis as u8, a: a as u32, b: b as u32 },
    })
}

/// The level area at the low corner when `y` stands beside or behind `x` along the given floor
/// axis. None when `y` is the taller one, because the area would not begin at the low corner.
fn join_lids(x: &Block, y: &Block, axis: usize) -> Option<[i32; 2]> {
    let side = 1 - axis;
    if x.dim[2] < y.dim[2] {
        return None;
    }
    let mut both = x.lid;
    both[axis] = x.dim[axis] + y.lid[axis];
    both[side] = x.lid[side].min(y.lid[side]);
    let area = |l: [i32; 2]| l[0] as i64 * l[1] as i64;
    let level = x.dim[2] == y.dim[2] && x.lid[axis] == x.dim[axis];
    Some(if level && area(both) > area(x.lid) { both } else { x.lid })
}

/// Writes out the grids a block is made of, for a block placed at `pos`.
pub fn grids_of(blocks: &[Block], id: usize, pos: [i32; 3], out: &mut Vec<crate::model::Group>) {
    match blocks[id].build {
        Build::Grid { item, n, unit } => {
            out.push(crate::model::Group { item: item as u32, pos, unit, n: n.map(|v| v as u32) });
        }
        Build::Join { axis, a, b } => {
            grids_of(blocks, a as usize, pos, out);
            let mut p = pos;
            p[axis as usize] += blocks[a as usize].dim[axis as usize];
            grids_of(blocks, b as usize, p, out);
        }
    }
}

/// Writes out the single boxes of a block placed at `pos`.
#[cfg(test)]
pub fn unpack(blocks: &[Block], id: usize, pos: [i32; 3], out: &mut Vec<super::Placement>) {
    match blocks[id].build {
        Build::Grid { item, n, unit } => {
            for x in 0..n[0] as i32 {
                for y in 0..n[1] as i32 {
                    for z in 0..n[2] as i32 {
                        out.push(super::Placement {
                            item: item as u32,
                            pos: [pos[0] + x * unit[0], pos[1] + y * unit[1], pos[2] + z * unit[2]],
                            dim: unit,
                        });
                    }
                }
            }
        }
        Build::Join { axis, a, b } => {
            unpack(blocks, a as usize, pos, out);
            let mut p = pos;
            p[axis as usize] += blocks[a as usize].dim[axis as usize];
            unpack(blocks, b as usize, p, out);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::Placement;
    use super::super::search::supported;
    use super::super::testing::{Rng, odd_load};
    use super::*;
    use crate::engine::{EngineItem, Growth};
    use crate::geom::Cuboid;

    fn small(seed: u64) -> (EngineInput, Vec<Block>) {
        let input = odd_load(seed);
        let blocks = generate(&input, &Params { max_blocks: 1200, ..Params::default() });
        (input, blocks)
    }

    #[test]
    fn a_block_is_what_its_boxes_make_it() {
        let (mut joined, mut stacked) = (0, 0);
        for seed in 0..80 {
            let (input, blocks) = small(seed);
            let full = input.support == Support::Full;
            for (id, b) in blocks.iter().enumerate() {
                let what = || format!("seed {seed} block {id}: {b:?}");
                joined += matches!(b.build, Build::Join { .. }) as usize;
                let mut boxes = Vec::new();
                unpack(&blocks, id, [0; 3], &mut boxes);
                let shapes: Vec<Cuboid> = boxes.iter().map(|p| Cuboid::at(p.pos, p.dim)).collect();
                let item = |p: &Placement| &input.items[p.item as usize];

                assert_eq!([0, 1, 2].map(|a| shapes.iter().map(|c| c.b[a]).max().unwrap()), b.dim, "{}", what());
                assert!(shapes.iter().all(|c| c.a.iter().all(|&v| v >= 0)), "{}", what());
                assert!((0..shapes.len()).all(|i| shapes[..i].iter().all(|o| !o.intersects(&shapes[i]))), "{}", what());
                assert!(!full || shapes.iter().all(|c| supported(c, &shapes)), "{}", what());

                let mut need = vec![0; input.items.len()];
                boxes.iter().for_each(|p| need[p.item as usize] += 1);
                let listed: Vec<(u16, u16)> = need.iter().enumerate().filter(|n| *n.1 > 0).map(|(i, &n)| (i as u16, n)).collect();
                assert_eq!(b.need, listed, "{}", what());
                assert!(b.need.iter().all(|&(i, n)| n as u32 <= input.items[i as usize].count), "{}", what());
                assert_eq!(b.boxes as usize, boxes.len(), "{}", what());

                let solid: i64 = b.dim.iter().map(|&d| d as i64).product();
                assert_eq!(b.volume, boxes.iter().map(|p| p.dim.iter().map(|&d| d as i64).product::<i64>()).sum::<i64>(), "{}", what());
                assert!(b.volume as f64 >= solid as f64 * 0.98, "{}", what());
                if full {
                    // Every point of the lid rests on a box that ends at the height of the block.
                    let lid = Cuboid::at([0, 0, b.dim[2]], [b.lid[0], b.lid[1], 1]);
                    assert!(b.lid[0] <= b.dim[0] && b.lid[1] <= b.dim[1] && supported(&lid, &shapes), "{}", what());
                }
                assert!((b.value - boxes.iter().map(|p| item(p).value).sum::<f64>()).abs() < 1e-6 * b.value.max(1.0), "{}", what());

                let weight: f32 = boxes.iter().map(|p| item(p).weight).sum();
                let moment: f32 = boxes.iter().map(|p| item(p).weight * (p.pos[0] as f32 + p.dim[0] as f32 / 2.0)).sum();
                assert!((b.weight - weight).abs() <= 1e-4 * weight && b.weight as f64 <= input.max_weight, "{}", what());
                assert!((b.com_x * b.weight - moment).abs() <= 1e-3 * moment, "{}", what());

                assert!(boxes.iter().all(|p| item(p).stage == b.stage), "{}", what());
                assert_eq!(b.floor_only, boxes.iter().any(|p| item(p).floor_only), "{}", what());
                assert!(boxes.iter().all(|p| p.pos[2] == 0 || !item(p).floor_only), "{}", what());

                // Pallets stand on the floor or on pallets, and stacks of them below the door.
                let pallets: Vec<&Cuboid> = shapes.iter().zip(&boxes).filter(|s| item(s.1).pallet).map(|s| s.0).collect();
                let high = input.door.map_or(input.size[2], |d| d.min(input.size[2]));
                for c in pallets.iter().filter(|c| c.a[2] > 0) {
                    let under: i64 = pallets.iter().filter(|o| o.b[2] == c.a[2]).map(|o| o.footprint_overlap(c)).sum();
                    assert!(under == c.footprint_overlap(c) && c.b[2] <= high, "{}", what());
                }
                assert_eq!(b.pallet_top, pallets.iter().map(|c| c.b[2]).max().unwrap_or(0), "{}", what());
                assert_eq!(b.on_pallets, pallets.iter().any(|c| c.a[2] == 0), "{}", what());
                if full && b.lid_pallets {
                    let lid = Cuboid::at([0, 0, b.dim[2]], [b.lid[0], b.lid[1], 1]);
                    assert!(supported(&lid, &pallets.iter().map(|&&c| c).collect::<Vec<_>>()), "{}", what());
                }
                stacked += pallets.iter().filter(|c| c.a[2] > 0).count();
            }
        }
        assert!(joined > 5_000, "only {joined} joined blocks, the test looks at nothing");
        assert!(stacked > 1_000, "only {stacked} stacked pallets, the test looks at nothing");
    }

    /// Follows the weight down at the middle of every box. What a box carries there must not
    /// exceed what it can take, and a block must not promise more than its weakest box.
    #[test]
    fn no_box_inside_a_block_is_crushed() {
        let mut fragile = 0;
        for seed in 0..80 {
            let (input, blocks) = small(seed);
            for (id, b) in blocks.iter().enumerate() {
                let mut boxes = Vec::new();
                unpack(&blocks, id, [0; 3], &mut boxes);
                // A point on an edge belongs to the box after it, so only one box counts per height.
                let over = |p: &Placement, at: &Placement| {
                    (0..2).all(|a| (2 * p.pos[a]..2 * (p.pos[a] + p.dim[a])).contains(&(2 * at.pos[a] + at.dim[a])))
                };
                for at in &boxes {
                    let mut pile: Vec<&Placement> = boxes.iter().filter(|p| over(p, at)).collect();
                    pile.sort_by_key(|p| -p.pos[2]);
                    let mut above = 0.0;
                    for p in pile {
                        let it = &input.items[p.item as usize];
                        let foot = p.dim[0] as f32 * p.dim[1] as f32;
                        let (press, allow) = (it.weight / foot, it.top_load / foot);
                        fragile += allow.is_finite() as usize;
                        assert!(above <= allow * 1.001, "seed {seed} block {id} crushes {p:?}: {above} on {allow}");
                        assert!(b.top + above <= allow * 1.001, "seed {seed} block {id} promises {} over {p:?}", b.top);
                        above += press;
                    }
                    assert!(above <= b.press * 1.001, "seed {seed} block {id} weighs down with {above}, says {}", b.press);
                }
            }
        }
        assert!(fragile > 10_000, "only {fragile} fragile boxes, the test looks at nothing");
    }

    /// Whatever is loaded, the search can fall back on single boxes, and it tells spaces in
    /// which nothing fits by them.
    #[test]
    fn every_box_that_fits_is_there_on_its_own_and_nothing_twice() {
        for seed in 0..200 {
            let (input, blocks) = small(seed);
            for (i, it) in input.items.iter().enumerate().filter(|i| i.1.count > 0 && i.1.weight as f64 <= input.max_weight) {
                for d in it.orients.iter().filter(|d| (0..3).all(|a| d[a] <= input.size[a])) {
                    let alone = |b: &&Block| b.dim == *d && b.need == [(i as u16, 1)];
                    assert_eq!(blocks.iter().filter(alone).count(), 1, "seed {seed} item {i} as {d:?}");
                }
            }
            let mut seen = std::collections::HashSet::new();
            assert!(blocks.iter().all(|b| seen.insert((b.dim, b.need.clone()))), "seed {seed}");
        }
    }

    #[test]
    fn thinned_grids_are_counted_without_listing_them() {
        let mut r = Rng(7);
        for _ in 0..2_000 {
            let count = r.pick(&[1, 5, 40, 300, 2_000, 65_535]).min(r.range(1, 65_535) as u32);
            let m = [90, 40, 20].map(|m| (r.range(1, m) as u32).min(count));
            for dense in [2, 3, 7, 24] {
                let list = thinned(m, count, dense);
                assert_eq!(count_thinned(m, count, dense), list.len(), "{m:?} of {count}, {dense} per axis");
                assert!(list.iter().all(|n| n[0] * n[1] * n[2] <= count && (0..3).all(|a| (1..=m[a]).contains(&n[a]))));
            }
            assert_eq!(count_combos(m, count), all_combos(m, count).len());
        }
    }
    /// Hundreds of kinds of small parts, tens of thousands of each: the list stays short and
    /// still has every kind in it.
    #[test]
    fn many_kinds_of_small_boxes_make_a_short_list() {
        let mut r = Rng(3);
        let items = (0..400).map(|_| EngineItem::plain(vec![[0; 3].map(|_| r.range(10, 40))], 60_000)).collect();
        let input = EngineInput {
            door: None,
            size: [13_600, 2_480, 2_700],
            blocked: vec![],
            fixed: vec![],
            items,
            max_weight: f64::INFINITY,
            support: Support::Full,
            level: 0,
            growth: Growth::FrontWall,
            limits: vec![],
            spare_length: 0,
        };
        let blocks = generate(&input, &Params::default());
        assert!(blocks.len() <= Params::default().max_blocks, "{} blocks", blocks.len());
        for i in 0..400 {
            assert!(blocks.iter().any(|b| b.boxes == 1 && b.need == [(i, 1)]), "kind {i} is missing");
        }
    }
}
