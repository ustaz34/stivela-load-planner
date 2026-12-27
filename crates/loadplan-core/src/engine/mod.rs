//! The packing engine.
//!
//! One vehicle at a time: place as much value as possible inside a box shaped hold.
//! The method is an anytime beam search over *blocks* (tight arrangements of boxes)
//! on *maximal free spaces*, where every partial plan is judged by completing it
//! greedily. Call [`Solver::step`] repeatedly; the best plan found so far is always
//! available through [`Solver::best`].

pub mod blocks;
mod contact;
mod index;
mod keys;
mod pairs;
mod polish;
pub mod reach;
pub mod search;
mod slab;
mod space;
#[cfg(test)]
mod testing;
#[cfg(test)]
mod tests;

pub use search::{Solver, StepInfo};

use crate::geom::Cuboid;
use crate::model::Rules;

/// One kind of box the engine may place.
#[derive(Clone, Debug)]
pub struct EngineItem {
    /// Allowed orientations as (length, width, height) along the hold axes.
    pub orients: Vec<[i32; 3]>,
    /// How many there are. No more than 65 535 of one kind are loaded.
    pub count: u32,
    /// What one box is worth to the objective. Volume when the goal is to fill.
    pub value: f64,
    /// Weight of one box in kilograms.
    pub weight: f32,
    /// Heaviest load this box can carry on its top face, in kilograms.
    pub top_load: f32,
    /// Must stand on the floor of the hold.
    pub floor_only: bool,
    /// Loading stage. Stage 0 is loaded first and therefore unloaded last. Goods of a
    /// later stage never block, or carry on top, goods of an earlier one.
    pub stage: u8,
    /// Goods on a pallet, handled by forklift. Where boxes have to be supported, a pallet
    /// stands on the floor or wholly on pallets, and pallets that stand on one another are no
    /// higher than [`EngineInput::door`].
    pub pallet: bool,
}

impl EngineItem {
    /// A plain box whose value is its volume.
    pub fn plain(orients: Vec<[i32; 3]>, count: u32) -> Self {
        let d = orients[0];
        let value = d[0] as f64 * d[1] as f64 * d[2] as f64;
        Self { orients, count, value, weight: 0.0, top_load: f32::INFINITY, floor_only: false, stage: 0, pallet: false }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Support {
    /// Boxes may float. Only used to compare with academic results.
    None,
    /// The whole base of every box rests on the floor or on other boxes.
    Full,
    /// At least this fraction of the base of every box rests on the floor or on other boxes,
    /// and so does its centre.
    Ratio(f32),
}

impl Support {
    /// What the rules of a load ask for.
    pub fn of(rules: &Rules) -> Self {
        // Written so that a value that is no number asks for everything.
        if rules.support < 1.0 { Self::Ratio(rules.support as f32) } else { Self::Full }
    }
}

/// Which corners of the hold the load grows from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Growth {
    /// From all eight corners. Best fill, but leaves the gap in the middle.
    Corners,
    /// From the front wall towards the doors, as a person would load it.
    FrontWall,
}

/// A limit that is linear in the loaded weight `W` (kg) and its lengthwise moment
/// `M = sum(weight * x)` (kg mm): `base + per_kg * W + per_moment * M <= max`.
/// Axle loads and centre of gravity limits all have this shape.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Limit {
    pub base: f64,
    pub per_kg: f64,
    pub per_moment: f64,
    pub max: f64,
}

impl Limit {
    #[inline]
    pub fn at(&self, w: f64, m: f64) -> f64 {
        self.base + self.per_kg * w + self.per_moment * m
    }
}

/// How far the limits are missed, as a fraction, if the whole load may still be moved
/// lengthwise by up to `room`. Zero means a legal position exists.
pub fn excess(limits: &[Limit], w: f64, m: f64, room: f64) -> f64 {
    if limits.is_empty() || w <= 0.0 {
        return 0.0;
    }
    let (mut lo, mut hi) = (0.0f64, room.max(0.0));
    for l in limits {
        let k = l.per_moment * w;
        let gap = l.max - l.at(w, m);
        if k == 0.0 {
            continue;
        }
        if k > 0.0 { hi = hi.min(gap / k) } else { lo = lo.max(gap / k) }
    }
    let shift = if lo <= hi { lo } else { (lo + hi) / 2.0 }.clamp(0.0, room.max(0.0));
    limits.iter().map(|l| (l.at(w, m + shift * w) - l.max) / l.max.abs().max(1.0)).fold(0.0, f64::max)
}

/// Goods that are already in the hold and stay where they are.
#[derive(Clone, Copy, Debug)]
pub struct Fixed {
    pub c: Cuboid,
    /// Pressure that may still be put on top (kg per square unit).
    pub cap: f32,
    pub weight: f64,
    pub stage: u8,
    /// A pallet may stand on it.
    pub pallet: bool,
}

#[derive(Clone, Debug)]
pub struct EngineInput {
    pub size: [i32; 3],
    /// Clear height of the door, if the hold has one: a pallet that is put on another comes
    /// in with it on the forks, so its top is no higher than this.
    pub door: Option<i32>,
    /// Parts of the hold that are not available, such as wheel arches. Nothing stands on them.
    pub blocked: Vec<Cuboid>,
    /// Goods placed beforehand. Others may stand on them.
    pub fixed: Vec<Fixed>,
    pub items: Vec<EngineItem>,
    pub max_weight: f64,
    pub support: Support,
    /// Tops whose heights differ by no more than this form one surface, and goods on it stand
    /// at the height of the highest top under them. Zero without a support rule.
    pub level: i32,
    pub growth: Growth,
    /// Axle and centre of gravity limits. Empty when they do not matter.
    pub limits: Vec<Limit>,
    /// Free length behind the hold that a load may still be pushed into. Non-zero when the
    /// hold was shortened on purpose to look for a more compact plan.
    pub spare_length: i32,
}

impl EngineInput {
    /// Highest top of a pallet that stands on another.
    fn stack_height(&self) -> i32 {
        self.door.map_or(self.size[2], |d| d.min(self.size[2]))
    }

    /// Whether there is anything the rules for pallets apply to.
    fn has_pallets(&self) -> bool {
        self.items.iter().any(|i| i.pallet && i.count > 0)
    }

    /// The part of something fixed that lies in the hold, which is `length` long. One that was
    /// shortened to look for a more compact plan may end in the middle of a wheel arch.
    fn inside(&self, c: &Cuboid, length: i32) -> Option<Cuboid> {
        let end = [length, self.size[1], self.size[2]];
        let part = Cuboid::new(c.a.map(|x| x.max(0)), [0, 1, 2].map(|k| c.b[k].min(end[k])));
        (0..3).all(|k| part.size(k) > 0).then_some(part)
    }
}

/// Tuning knobs. The defaults are the result of the measurements in `bench/`.
#[derive(Clone, Copy, Debug)]
pub struct Params {
    /// Exponent of the contact term.
    pub alpha: f32,
    /// Exponent of the usable space term.
    pub beta: f32,
    /// Exponent of the penalty on the number of boxes in a block.
    pub gamma: f32,
    /// Exponent of the block value itself.
    pub delta: f32,
    /// Gap that still counts as contact, as a fraction of the hold dimension.
    pub touch: f32,
    /// Least fraction of a block that must be filled with boxes.
    pub min_fill: f64,
    /// With at most this many kinds of goods, every other round goes without the blocks that
    /// hold voids. With few kinds the two ways find quite different plans, and the better of
    /// both is kept; with many kinds the rounds are better spent on the full list.
    pub strict_kinds: usize,
    /// Longest list of blocks.
    pub max_blocks: usize,
    /// Beam width multiplier between rounds. The first round is one plan wide.
    pub grow: f64,
    /// Weight of the distance from the front wall, the side walls and the floor when the next
    /// space to fill is chosen.
    pub near: [f32; 3],
    /// Finished plans kept for repair with single boxes, the best first. Zero turns the
    /// repair off.
    pub polish_pool: usize,
    /// Judged plans between two repairs.
    pub polish_every: u64,
    pub seed: u64,
}

impl Default for Params {
    fn default() -> Self {
        Self {
            alpha: 2.44,
            beta: 2.27,
            gamma: 0.39,
            delta: 1.0,
            touch: 0.01,
            min_fill: 0.98,
            strict_kinds: 15,
            max_blocks: 10_000,
            grow: std::f64::consts::SQRT_2,
            near: [1.0; 3],
            polish_pool: 32,
            polish_every: 5_000,
            seed: 1,
        }
    }
}

impl Params {
    /// Settings for filling a hold with every box fully supported. Rows are finished low down
    /// before anything is stacked: a level surface is worth more than a corner higher up.
    pub fn supported() -> Self {
        Self { near: [1.0, 1.0, 4.0], ..Self::default() }
    }
}

/// One box of the final plan.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Placement {
    pub item: u32,
    pub pos: [i32; 3],
    pub dim: [i32; 3],
}

#[derive(Clone, Debug, Default)]
pub struct Solution {
    pub placements: Vec<Placement>,
    pub value: f64,
    pub weight: f64,
}

impl Solution {
    pub fn volume(&self) -> i64 {
        self.placements.iter().map(|p| p.dim.iter().map(|&d| d as i64).product::<i64>()).sum()
    }
}
