//! Awkward little problems for the tests of the engine.

use super::keys::mix;
use super::{EngineInput, EngineItem, Fixed, Growth, Limit, Support};
use crate::geom::Cuboid;

/// The generator SplitMix64.
pub struct Rng(pub u64);

impl Rng {
    pub fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        mix(self.0)
    }

    /// A number from `lo` to `hi`, both included.
    pub fn range(&mut self, lo: i32, hi: i32) -> i32 {
        lo + (self.next() % (hi - lo + 1) as u64) as i32
    }

    pub fn one_in(&mut self, n: i32) -> bool {
        self.range(1, n) == 1
    }

    pub fn pick<T: Copy>(&mut self, of: &[T]) -> T {
        of[self.range(0, of.len() as i32 - 1) as usize]
    }
}

/// A small hold and a few kinds of boxes. Depending on the seed there are wheel arches,
/// goods already in place, unloading stops, fragile and heavy goods, goods that must stand
/// on the floor, goods without value, a tight payload and axle limits. In every other load
/// the boxes come in few sizes, so that many of them end at the same height.
pub fn odd_load(seed: u64) -> EngineInput {
    // Pallets come from numbers of their own, so that everything else stays as it was.
    let mut p = Rng(seed ^ 0x5A11E7);
    let pallets = p.one_in(2);
    let mut r = Rng(mix(seed + 1));
    let step = if r.one_in(2) { 20 } else { 1 };
    let size = [[60, 400], [40, 200], [40, 200]].map(|[least, most]| (r.range(least, most) + step - 1) / step * step);
    let stages = if r.one_in(3) { r.range(2, 4) } else { 1 };
    let items = (0..r.range(1, 12))
        .map(|_| {
            let [l, w, h] = [90, 70, 70].map(|most| (r.range(8, most) + step - 1) / step * step);
            let turns = [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]];
            let mut orients: Vec<[i32; 3]> = Vec::new();
            for t in &turns[..r.pick(&[1, 2, 6])] {
                if !orients.contains(t) {
                    orients.push(*t);
                }
            }
            let weight = if r.one_in(3) { 0.0 } else { r.range(1, 40) as f32 };
            EngineItem {
                orients,
                count: r.range(0, 30) as u32,
                value: if r.one_in(4) { r.range(0, 1000) as f64 } else { (l * w * h) as f64 },
                weight,
                top_load: if r.one_in(2) { f32::INFINITY } else { weight * r.range(0, 6) as f32 },
                floor_only: r.one_in(8),
                stage: r.range(0, stages - 1) as u8,
                pallet: pallets && p.one_in(2),
            }
        })
        .collect();
    let mut blocked: Vec<Cuboid> = Vec::new();
    if r.one_in(3) {
        for _ in 0..r.range(1, 2) {
            let d = size.map(|s| r.range(5, s / 3));
            blocked.push(Cuboid::at([r.range(0, size[0] - d[0]), r.pick(&[0, size[1] - d[1]]), 0], d));
        }
    }
    let mut fixed = Vec::new();
    if r.one_in(3) {
        let d = size.map(|s| r.range(5, s / 2));
        let c = Cuboid::at([0, r.pick(&[0, size[1] - d[1]]), 0], d);
        let cap = if r.one_in(2) { f32::INFINITY } else { 0.01 * r.range(0, 20) as f32 };
        if !blocked.iter().any(|b| b.intersects(&c)) {
            fixed.push(Fixed { c, cap, weight: r.range(0, 200) as f64, stage: 0, pallet: pallets && p.one_in(2) });
        }
    }
    let limits = if r.one_in(4) {
        let half = 1.0 / size[0] as f64;
        vec![
            Limit { base: 0.0, per_kg: 1.0, per_moment: -half, max: 900.0 },
            Limit { base: 0.0, per_kg: 0.0, per_moment: half, max: 700.0 },
        ]
    } else {
        vec![]
    };
    EngineInput {
        // Every other load with pallets has a door lower than the hold.
        door: (pallets && p.one_in(2)).then(|| size[2] - p.range(0, size[2] / 3)),
        size,
        blocked,
        fixed,
        items,
        max_weight: if r.one_in(2) { r.range(100, 4000) as f64 } else { f64::INFINITY },
        support: if r.one_in(2) { Support::Full } else { Support::None },
        level: 0,
        growth: if r.one_in(2) { Growth::FrontWall } else { Growth::Corners },
        limits,
        spare_length: if r.one_in(3) { r.range(0, 50) } else { 0 },
    }
}

/// The rules for pallets by their plain definition: one that stands above the floor has its
/// whole base on pallets and ends below the door. Says which box does not. Where boxes may
/// float, so may pallets.
pub fn pallet_fault(input: &EngineInput, boxes: &[(usize, Cuboid)]) -> Option<String> {
    if input.support == Support::None {
        return None;
    }
    let loaded = boxes.iter().filter(|b| input.items[b.0].pallet).map(|b| b.1);
    let under: Vec<Cuboid> = loaded.chain(input.fixed.iter().filter(|f| f.pallet).map(|f| f.c)).collect();
    let high = input.door.map_or(input.size[2], |d| d.min(input.size[2]));
    let bad = boxes.iter().filter(|b| input.items[b.0].pallet && b.1.a[2] > 0).find(|(_, c)| {
        let on = under.iter().filter(|o| (c.a[2] - input.level..=c.a[2]).contains(&o.b[2]));
        c.b[2] > high || on.map(|o| o.footprint_overlap(c)).sum::<i64>() < c.size(0) as i64 * c.size(1) as i64
    });
    bad.map(|(_, c)| format!("the pallet at {c:?} stands on other goods, or above {high}"))
}
