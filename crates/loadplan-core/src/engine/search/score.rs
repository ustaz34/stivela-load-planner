//! The part of the score that depends on the block alone, and the best picks for a space.

use crate::engine::Params;
use crate::engine::blocks::Block;
use crate::engine::keys::{ascending, number};

/// A block and how well it suits the space in question.
#[derive(Clone, Copy)]
pub struct Pick {
    pub score: f32,
    pub rank: u32,
}

impl Pick {
    /// The order in which picks are preferred: by score, then by rank.
    #[inline(always)]
    pub fn beats(&self, o: &Pick) -> bool {
        self.score > o.score || (self.score == o.score && self.rank < o.rank)
    }
}

/// Collects the best blocks for a space.
pub trait Keep {
    /// How many blocks are kept at most.
    fn most(&self) -> usize;
    /// The weakest pick that is still kept. A new one has to beat it.
    fn worst(&self) -> Pick;
    fn put(&mut self, p: Pick);
}

pub const NOTHING: Pick = Pick { score: 0.0, rank: u32::MAX };

/// Keeps one block.
pub struct Best(pub Pick);

impl Keep for Best {
    #[inline(always)]
    fn most(&self) -> usize {
        1
    }
    #[inline(always)]
    fn worst(&self) -> Pick {
        self.0
    }
    #[inline(always)]
    fn put(&mut self, p: Pick) {
        self.0 = p;
    }
}

/// Keeps the `most` best blocks in order.
pub struct Several<'a> {
    pub most: usize,
    pub picks: &'a mut Vec<Pick>,
}

impl Keep for Several<'_> {
    #[inline(always)]
    fn most(&self) -> usize {
        self.most
    }
    #[inline(always)]
    fn worst(&self) -> Pick {
        if self.picks.len() < self.most { NOTHING } else { self.picks[self.most - 1] }
    }
    #[inline]
    fn put(&mut self, p: Pick) {
        let at = self.picks.partition_point(|o| o.beats(&p));
        self.picks.truncate(self.most - 1);
        self.picks.insert(at, p);
    }
}

/// A block with voids counts for its filled share to this power, which puts it far behind the
/// solid ones.
const SOLID: f64 = 20.0;

/// A power of a number between 0 and 1. Small whole exponents are multiplied out, others are
/// read from a table: both are several times faster than `powf` and never fall when `x` rises,
/// which the search relies on when it bounds a score.
pub struct Power {
    exponent: f32,
    /// Empty for whole exponents.
    table: Vec<f32>,
}

impl Power {
    const STEPS: usize = 512;

    pub fn new(exponent: f32) -> Self {
        let whole = exponent as u32 as f32 == exponent && exponent <= 16.0;
        let at = |i: usize| (i.min(Self::STEPS) as f64 / Self::STEPS as f64).powf(exponent as f64) as f32;
        let table = if whole { Vec::new() } else { (0..=Self::STEPS + 1).map(at).collect() };
        Self { exponent, table }
    }

    #[inline(always)]
    pub fn of(&self, x: f32) -> f32 {
        if self.exponent == 4.0 {
            let s = x * x;
            s * s
        } else if self.exponent == 1.0 {
            x
        } else if self.table.is_empty() {
            (0..self.exponent as u32).fold(1.0, |p, _| p * x)
        } else {
            let at = x * Self::STEPS as f32;
            let i = (at as usize).min(Self::STEPS);
            let (a, b) = (self.table[i], self.table[i + 1]);
            a + (b - a) * (at - i as f32)
        }
    }
}

/// Orders the blocks by their basic score: what they are worth, less a little for every
/// box, because a few large pieces are placed faster and leave smoother walls.
pub fn rank(blocks: &[Block], params: &Params) -> (Vec<u32>, Vec<f32>) {
    let largest = blocks.iter().map(|b| b.value).fold(1e-9, f64::max);
    // Few different numbers of boxes occur, and powers are slow.
    let mut handling: Vec<f64> = Vec::new();
    let mut keys: Vec<u64> = blocks
        .iter()
        .enumerate()
        .map(|(i, b)| {
            let n = b.boxes as usize;
            if handling.len() <= n {
                handling.resize(n + 1, f64::NAN);
            }
            if handling[n].is_nan() {
                handling[n] = (n as f64).powf(-params.gamma as f64);
            }
            let value = b.value / largest;
            let value = if params.delta == 1.0 { value } else { value.powf(params.delta as f64) };
            let room: f64 = b.dim.iter().map(|&d| d as f64).product();
            let solid = if b.volume as f64 == room { 1.0 } else { (b.volume as f64 / room).powf(SOLID) };
            ascending(-(value * handling[n] * solid) as f32, i as u32)
        })
        .collect();
    keys.sort_unstable();
    (keys.iter().map(|&k| k as u32).collect(), keys.iter().map(|&k| -number(k)).collect())
}

#[cfg(test)]
mod tests {
    use super::super::super::testing::Rng;
    use super::*;

    /// The search skips blocks whose upper bound is beaten already. That is only right as
    /// long as more contact or more used room never leads to a lower score.
    #[test]
    fn a_larger_share_never_scores_less() {
        for e in [0.0, 0.5, 1.0, 2.0, 2.27, 2.44, 2.5, 3.0, 4.0, 5.0, 16.0] {
            let power = Power::new(e);
            let scores: Vec<f32> = (0..=20_000).map(|i| power.of(i as f32 / 20_000.0)).collect();
            assert!(scores.is_sorted(), "exponent {e}");
            assert_eq!(scores[20_000], 1.0);
            let far_off =
                |(i, s): (usize, &f32)| (*s as f64 - (i as f64 / 20_000.0).powf(e as f64)).abs() > if e == 0.5 { 0.02 } else { 1e-4 };
            assert!(!scores.iter().enumerate().any(far_off), "exponent {e}");
        }
    }

    #[test]
    fn the_best_picks_are_kept_in_order() {
        let mut r = Rng(1);
        for most in 1..12 {
            // Few different scores, so that the rank has to decide often.
            let offered: Vec<Pick> = (0..r.range(0, 60)).map(|rank| Pick { score: r.range(0, 9) as f32, rank: rank as u32 }).collect();
            let mut picks = Vec::new();
            let mut kept = Several { most, picks: &mut picks };
            for p in &offered {
                if p.beats(&kept.worst()) {
                    kept.put(*p);
                }
            }
            let mut best: Vec<Pick> = offered.into_iter().filter(|p| p.score > 0.0).collect();
            best.sort_by(|a, b| b.score.total_cmp(&a.score).then(a.rank.cmp(&b.rank)));
            best.truncate(most);
            let plain = |v: &[Pick]| v.iter().map(|p| (p.score, p.rank)).collect::<Vec<_>>();
            assert_eq!(plain(&picks), plain(&best));
        }
    }
}
