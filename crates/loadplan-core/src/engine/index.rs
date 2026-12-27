//! The candidate list as sets of bits.
//!
//! The inner loop of the search asks one question millions of times: of all blocks that
//! can still be used, which one scores best in this space? The list holds up to ten
//! thousand blocks, and of these only some dozens fit a typical space.
//!
//! Blocks are numbered by rank, the best basic score first, and everything that can rule
//! a block out is kept as a set with one bit per rank: too long, too wide, too high,
//! needs more boxes than are left, too heavy. Asking then costs a few `and`s over short
//! arrays instead of a walk over thousands of records. What is left comes out in rank
//! order, so the walk can stop as soon as no later block can win.

use super::blocks::Block;
use super::keys::{ascending, number};

/// Sets are handled in runs of eight words because compilers turn loops over them into
/// vector instructions.
pub type Run = [u64; 8];
pub const RUN: usize = 512;

const NONE: Run = [0; 8];

/// Rungs per ladder. More rungs let fewer blocks through that do not fit after all, but
/// take more memory; the sets of one axis should stay inside the second level cache.
const RUNGS: usize = 192;

/// Entries between two rungs of the lists that say who needs what. As many single bits
/// take as long to clear as one whole set takes to `and`.
const STEP: usize = 64;

#[inline]
fn set(s: &mut [Run], i: usize) {
    s[i / RUN][i % RUN / 64] |= 1 << (i % 64);
}

#[inline]
fn clear(s: &mut [Run], i: usize) {
    s[i / RUN][i % RUN / 64] &= !(1 << (i % 64));
}

/// The size and the basic score of a block: all that is read of most candidates.
#[derive(Clone, Copy)]
pub struct Cand {
    pub dim: [i32; 3],
    pub base: f32,
}

/// Nested sets "size at most so much" for growing sizes along one axis.
struct Ladder {
    runs: usize,
    /// Set number `k` holds everything up to some size; set 0 is empty.
    rungs: Vec<Run>,
    /// For every length: the lowest rung that holds all blocks that fit into it, and the
    /// highest rung that holds nothing longer.
    all: Vec<u16>,
    only: Vec<u16>,
}

impl Ladder {
    fn new(sizes: impl Iterator<Item = i32> + Clone, longest: i32, runs: usize) -> Self {
        let longest = longest.max(0) as usize;
        let mut start = vec![0u32; longest + 2];
        let mut n = 0;
        for d in sizes.clone() {
            start[d as usize + 1] += 1;
            n += 1;
        }
        let kinds = start.iter().filter(|&&c| c > 0).count();
        let step = if kinds <= RUNGS { 1 } else { (n as usize).div_ceil(RUNGS) as u32 };
        for d in 1..start.len() {
            start[d] += start[d - 1];
        }
        let mut next = start.clone();
        let mut order = vec![0u32; n as usize];
        for (i, d) in sizes.enumerate() {
            let at = &mut next[d as usize];
            order[*at as usize] = i as u32;
            *at += 1;
        }
        let mut rungs = vec![NONE; runs];
        let mut now = vec![NONE; runs];
        let (mut all, mut only) = (Vec::with_capacity(longest + 1), Vec::with_capacity(longest + 1));
        let (mut rung, mut open) = (0u16, 0u32);
        for d in 0..=longest {
            for &i in &order[start[d] as usize..start[d + 1] as usize] {
                set(&mut now, i as usize);
                open += 1;
            }
            if open >= step || (open > 0 && d == longest) {
                rungs.extend_from_slice(&now);
                rung += 1;
                open = 0;
            }
            all.push(rung + (open > 0) as u16);
            only.push(rung);
        }
        Self { runs, rungs, all, only }
    }

    #[inline]
    fn rung(&self, k: u16) -> &[Run] {
        &self.rungs[k as usize * self.runs..][..self.runs]
    }

    /// Every block no longer than `d`, and perhaps some that are.
    #[inline]
    fn up_to(&self, d: i32) -> &[Run] {
        self.rung(self.all[d as usize])
    }

    /// Only blocks no longer than `d`, but perhaps not all of them.
    #[inline]
    fn surely_up_to(&self, d: i32) -> &[Run] {
        self.rung(if d < 0 { 0 } else { self.only[d as usize] })
    }
}

/// Entries of a list of blocks that is ordered by how much each block asks for. The sets
/// that go with it leave out the greedy end of the list in steps, so that lowering a limit
/// costs the same whether three blocks drop out or three thousand.
struct Tail {
    ranks: Vec<u32>,
    /// Set `k` holds every block except the entries from `k * STEP` on.
    rungs: Vec<Run>,
}

impl Tail {
    fn new(ranks: Vec<u32>, runs: usize) -> Self {
        let sets = ranks.len().div_ceil(STEP);
        let mut rungs = vec![NONE; sets * runs];
        let mut now = vec![[u64::MAX; 8]; runs];
        for k in (0..sets).rev() {
            for &r in &ranks[k * STEP..ranks.len().min((k + 1) * STEP)] {
                clear(&mut now, r as usize);
            }
            rungs[k * runs..][..runs].copy_from_slice(&now);
        }
        Self { ranks, rungs }
    }

    /// Takes the entries `keep..had` out of `bits`, of which the first `from` runs are empty.
    #[inline]
    fn strike(&self, bits: &mut [Run], from: usize, keep: usize, had: usize) {
        let mut till = had;
        if had - keep > STEP {
            let k = keep.div_ceil(STEP);
            let rung = &self.rungs[k * bits.len()..][..bits.len()];
            for (b, r) in bits[from..].iter_mut().zip(&rung[from..]) {
                for i in 0..8 {
                    b[i] &= r[i];
                }
            }
            till = had.min(k * STEP);
        }
        for &r in &self.ranks[keep..till] {
            clear(bits, r as usize);
        }
    }
}

/// The blocks that use one item, those that need the fewest boxes of it first.
struct Users {
    need: Vec<u16>,
    tail: Tail,
    /// Where its single boxes are in the set of single boxes.
    singles: Vec<u32>,
}

/// The blocks that can still be used at some point of the search.
#[derive(Default)]
pub struct Usable {
    /// One bit per block, then one bit per single box.
    bits: Vec<Run>,
    /// Runs before this one are empty.
    from: usize,
    /// How many blocks, counted from the lightest, are light enough.
    light: usize,
}

impl Clone for Usable {
    fn clone(&self) -> Self {
        Self { bits: self.bits.clone(), from: self.from, light: self.light }
    }
    fn clone_from(&mut self, o: &Self) {
        self.bits.clone_from(&o.bits);
        self.from = o.from;
        self.light = o.light;
    }
}

impl Usable {
    /// Moves on to the first run that still has something in it. The large blocks lead the
    /// list and are the first to go.
    #[inline]
    fn settle(&mut self, runs: usize) {
        while self.from < runs && self.bits[self.from] == NONE {
            self.from += 1;
        }
    }
}

/// A space, as far as the candidate list is concerned.
pub struct Ask {
    pub size: [i32; 3],
    /// Highest pressure a block may put on the floor of the space.
    pub press: f32,
    pub on_floor: bool,
    /// Upper bounds of the score, as a fraction of the basic score, for blocks that reach
    /// at most one far side of the space, and for those that reach none.
    pub one: f32,
    pub none: f32,
}

/// Blocks put off until the promising ones have been judged.
pub struct Later {
    run: usize,
    one: Run,
    none: Run,
}

pub struct Index {
    pub cands: Vec<Cand>,
    runs: usize,
    fit: [Ladder; 3],
    /// A block reaches a far side when it leaves no more than this.
    touch: [i32; 3],
    /// Volume of the smallest block in each run.
    least: Vec<i64>,
    users: Vec<Users>,
    /// Weights in ascending order. Missing when everything together is light enough.
    heavy: Option<(Vec<f32>, Tail)>,
    /// Pressures in ascending order, taken every `STEP` entries.
    press: Option<(Vec<f32>, Vec<Run>)>,
    /// Blocks that may stand on other goods. Missing when all may.
    stackable: Option<Vec<Run>>,
    single: [Ladder; 3],
    stages: Vec<Usable>,
    /// Blocks without voids, when there are others.
    solid: Option<Vec<Run>>,
}

/// What [`Index::new`] has to know besides the blocks.
pub struct Terms<'a> {
    pub hold: [i32; 3],
    pub touch: [i32; 3],
    pub counts: &'a [u16],
    /// Payload that is left at the start.
    pub payload: f64,
    /// Weight of all goods together.
    pub weight: f64,
    /// Whether anything in the hold can only take a limited pressure on top.
    pub fragile: bool,
    pub last_stage: u8,
}

impl Index {
    /// `blocks` in rank order with their basic scores.
    pub fn new(blocks: &[&Block], base: &[f32], t: &Terms) -> Self {
        let n = blocks.len();
        let runs = n.div_ceil(RUN);
        let cands: Vec<Cand> = blocks.iter().zip(base).map(|(b, &base)| Cand { dim: b.dim, base }).collect();
        let ladder = |axis: usize| Ladder::new(cands.iter().map(move |c| c.dim[axis]), t.hold[axis], runs);
        let fit = [ladder(0), ladder(1), ladder(2)];

        let singles: Vec<u32> = (0..n as u32).filter(|&r| blocks[r as usize].boxes == 1).collect();
        let extra = singles.len().div_ceil(RUN);
        let sizes = |axis: usize| singles.iter().map(move |&r| blocks[r as usize].dim[axis]);
        let single = [0, 1, 2].map(|a| Ladder::new(sizes(a), t.hold[a], extra));

        let mut lists: Vec<Vec<u64>> = vec![Vec::new(); t.counts.len()];
        for (r, b) in blocks.iter().enumerate() {
            for &(item, need) in &b.need {
                lists[item as usize].push((need as u64) << 32 | r as u64);
            }
        }
        let ranks = |list: &[u64]| list.iter().map(|&k| k as u32).collect::<Vec<u32>>();
        let mut users: Vec<Users> = lists
            .into_iter()
            .map(|mut list| {
                list.sort_unstable();
                Users { need: list.iter().map(|&k| (k >> 32) as u16).collect(), tail: Tail::new(ranks(&list), runs), singles: Vec::new() }
            })
            .collect();
        for (at, &r) in singles.iter().enumerate() {
            users[blocks[r as usize].need[0].0 as usize].singles.push(at as u32);
        }

        let by = |f: fn(&Block) -> f32| {
            let mut v: Vec<u64> = blocks.iter().enumerate().map(|(r, b)| ascending(f(b), r as u32)).collect();
            v.sort_unstable();
            v
        };
        // Some distance is kept because single precision weights do not add up exactly.
        let heavy = (t.weight > 0.999 * t.payload).then(|| {
            let v = by(|b| b.weight);
            (v.iter().map(|&k| number(k)).collect(), Tail::new(ranks(&v), runs))
        });
        let press = t.fragile.then(|| {
            let v = by(|b| b.press);
            let mut now = vec![NONE; runs];
            let mut rungs = now.clone();
            for part in v.chunks(STEP) {
                part.iter().for_each(|&k| set(&mut now, k as u32 as usize));
                rungs.extend_from_slice(&now);
            }
            (v.iter().step_by(STEP).map(|&k| number(k)).collect(), rungs)
        });
        let stackable = blocks.iter().any(|b| b.floor_only).then(|| {
            let mut s = vec![NONE; runs];
            (0..n).filter(|&r| !blocks[r].floor_only).for_each(|r| set(&mut s, r));
            s
        });
        let filled = |b: &Block| b.volume == b.dim.iter().map(|&d| d as i64).product::<i64>();
        let solid = (!blocks.iter().all(|b| filled(b))).then(|| {
            let mut s = vec![NONE; runs];
            (0..n).filter(|&r| filled(blocks[r])).for_each(|r| set(&mut s, r));
            s
        });
        let stages = (0..=t.last_stage)
            .map(|stage| {
                let mut bits = vec![NONE; runs + extra];
                let ready = |b: &Block| b.stage == stage && b.need.iter().all(|&(i, k)| k <= t.counts[i as usize]);
                (0..n).filter(|&r| ready(blocks[r])).for_each(|r| set(&mut bits, r));
                let free = singles.iter().enumerate().filter(|s| ready(blocks[*s.1 as usize]));
                free.for_each(|s| set(&mut bits, runs * RUN + s.0));
                let mut u = Usable { bits, from: 0, light: n };
                u.settle(runs);
                u
            })
            .collect();
        let least = cands.chunks(RUN).map(|c| c.iter().map(|c| c.dim.iter().map(|&d| d as i64).product()).min().unwrap_or(0)).collect();
        Self { cands, runs, fit, touch: t.touch, least, users, heavy, press, stackable, single, stages, solid }
    }

    /// Everything that can be used when a loading stage begins.
    pub fn start(&self, stage: u8) -> &Usable {
        &self.stages[stage as usize]
    }

    /// Leaves only the blocks without voids.
    pub fn restrict(&self, u: &mut Usable) {
        let Some(solid) = &self.solid else { return };
        for (b, s) in u.bits.iter_mut().zip(solid) {
            for i in 0..8 {
                b[i] &= s[i];
            }
        }
        u.settle(self.runs);
    }

    /// Boxes of an item have been used up: `had` were left before, `left` are now.
    #[inline]
    pub fn take(&self, u: &mut Usable, item: usize, had: u16, left: u16) {
        let users = &self.users[item];
        let keep = users.need.partition_point(|&n| n <= left);
        let had = keep + users.need[keep..].partition_point(|&n| n <= had);
        let (blocks, singles) = u.bits.split_at_mut(self.runs);
        users.tail.strike(blocks, u.from, keep, had);
        if left == 0 {
            for &s in &users.singles {
                clear(singles, s as usize);
            }
        }
        u.settle(self.runs);
    }

    /// Only blocks up to `limit` kilograms may still be loaded.
    #[inline]
    pub fn lighten(&self, u: &mut Usable, limit: f32) {
        let Some((weights, tail)) = &self.heavy else { return };
        if u.light == 0 || weights[u.light - 1] <= limit {
            return;
        }
        let keep = weights[..u.light].partition_point(|&w| w <= limit);
        tail.strike(&mut u.bits[..self.runs], u.from, keep, u.light);
        u.light = keep;
        u.settle(self.runs);
    }

    /// True when not even a single box fits. Most spaces turn out to be such leftovers, so
    /// this is worth asking first.
    #[inline]
    pub fn hopeless(&self, u: &Usable, size: [i32; 3]) -> bool {
        let bits = &u.bits[self.runs..];
        let [x, y, z] = [0, 1, 2].map(|a| &self.single[a].up_to(size[a])[..bits.len()]);
        let mut any = 0;
        for k in 0..bits.len() {
            for i in 0..8 {
                any |= bits[k][i] & x[k][i] & y[k][i] & z[k][i];
            }
        }
        any == 0
    }

    /// Hands the usable blocks that may fit a space to `judge`, the most promising ones
    /// first. `judge` returns the score to beat; blocks that cannot reach it are skipped.
    /// Some of the blocks handed over may be too large, or press too hard, after all.
    #[inline]
    pub fn walk(&self, u: &Usable, ask: &Ask, later: &mut Vec<Later>, mut judge: impl FnMut(usize, &Cand) -> f32) {
        let n = self.runs;
        let bits = &u.bits[..n];
        let [x, y, z] = [0, 1, 2].map(|a| &self.fit[a].up_to(ask.size[a])[..n]);
        let [a, b, c] = [0, 1, 2].map(|k| &self.fit[k].surely_up_to(ask.size[k] - self.touch[k] - 1)[..n]);
        let press = match &self.press {
            Some((steps, rungs)) if ask.press.is_finite() => Some(&rungs[steps.partition_point(|&p| p <= ask.press) * n..][..n]),
            _ => None,
        };
        let stackable = if ask.on_floor { None } else { self.stackable.as_ref().map(|s| &s[..n]) };
        let volume = ask.size.iter().map(|&d| d as i64).product::<i64>();
        later.clear();
        let mut bar = 0.0f32;
        'runs: for k in u.from..n {
            if self.least[k] > volume {
                continue;
            }
            let best = self.cands[k * RUN].base;
            if best < bar {
                break;
            }
            let mut fit = NONE;
            let mut any = 0;
            for i in 0..8 {
                fit[i] = bits[k][i] & x[k][i] & y[k][i] & z[k][i];
                any |= fit[i];
            }
            if any == 0 {
                continue;
            }
            for s in [press, stackable].into_iter().flatten() {
                for i in 0..8 {
                    fit[i] &= s[k][i];
                }
            }
            // Blocks that reach two far sides of the space close it best, so they come first
            // and raise the bar for the others.
            let (mut two, mut one, mut none) = (NONE, NONE, NONE);
            let mut others = 0;
            for i in 0..8 {
                let (a, b, c) = (a[k][i], b[k][i], c[k][i]);
                let short_of_two = (a & b) | (c & (a | b));
                let short_of_all = a & b & c;
                two[i] = fit[i] & !short_of_two;
                one[i] = fit[i] & short_of_two & !short_of_all;
                none[i] = fit[i] & short_of_all;
                others |= one[i] | none[i];
            }
            let mut last = false;
            'words: for (i, &word) in two.iter().enumerate() {
                let mut w = word;
                while w != 0 {
                    let r = k * RUN + i * 64 + w.trailing_zeros() as usize;
                    w &= w - 1;
                    let c = &self.cands[r];
                    if c.base < bar {
                        last = true;
                        break 'words;
                    }
                    bar = judge(r, c);
                }
            }
            if others != 0 && best * ask.one >= bar {
                later.push(Later { run: k, one, none });
            }
            if last {
                break 'runs;
            }
        }
        for (none, bound) in [(false, ask.one), (true, ask.none)] {
            'later: for l in later.iter() {
                if self.cands[l.run * RUN].base * bound < bar {
                    break;
                }
                let words = if none { &l.none } else { &l.one };
                for (i, &word) in words.iter().enumerate() {
                    let mut w = word;
                    while w != 0 {
                        let r = l.run * RUN + i * 64 + w.trailing_zeros() as usize;
                        w &= w - 1;
                        let c = &self.cands[r];
                        if c.base * bound < bar {
                            break 'later;
                        }
                        bar = judge(r, c);
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::blocks;
    use super::super::testing::{Rng, odd_load};
    use super::super::{EngineInput, Params};
    use super::*;

    /// The index of a problem with blocks in the order they were generated.
    fn index_of(input: &EngineInput, blocks: &[&Block], stage: u8) -> Index {
        let counts: Vec<u16> = input.items.iter().map(|i| i.count as u16).collect();
        Index::new(
            blocks,
            &vec![1.0; blocks.len()],
            &Terms {
                hold: input.size,
                touch: input.size.map(|s| s / 50),
                counts: &counts,
                payload: input.max_weight,
                weight: input.items.iter().map(|i| i.weight as f64 * i.count as f64).sum(),
                fragile: true,
                last_stage: stage,
            },
        )
    }

    /// With more different sizes than rungs the sets may be wrong, but only the way they say.
    #[test]
    fn a_ladder_errs_only_to_the_side_it_promises() {
        let mut r = Rng(5);
        for (n, longest) in [(0, 50), (1, 50), (900, RUNGS as i32), (900, 2_500), (3_000, 13_600)] {
            let sizes: Vec<i32> = (0..n).map(|_| r.range(1, longest)).collect();
            let ladder = Ladder::new(sizes.iter().copied(), longest, sizes.len().div_ceil(RUN).max(1));
            for d in (0..=longest).step_by((longest as usize / 700).max(1)) {
                let has = |set: &[Run], i: usize| set[i / RUN][i % RUN / 64] >> (i % 64) & 1 == 1;
                let (most, sure) = (ladder.up_to(d), ladder.surely_up_to(d));
                for (i, &size) in sizes.iter().enumerate() {
                    assert!(has(most, i) || size > d, "{size} is missing up to {d}");
                    assert!(!has(sure, i) || size <= d, "{size} is not up to {d}");
                    assert!(longest > RUNGS as i32 || has(most, i) == has(sure, i), "a rung for every size, but not for {size}");
                }
            }
        }
    }

    #[test]
    fn the_sets_hold_exactly_what_can_still_be_used_and_all_that_fits() {
        let mut handed = 0;
        for seed in 0..120 {
            let input = odd_load(seed);
            let list = blocks::generate(&input, &Params { max_blocks: 1500, ..Params::default() });
            let blocks: Vec<&Block> = list.iter().collect();
            let mut r = Rng(seed);
            let stage = r.range(0, input.items.iter().map(|i| i.stage).max().unwrap_or(0) as i32) as u8;
            let index = index_of(&input, &blocks, stage);
            let mut usable = index.start(stage).clone();
            let mut left: Vec<u16> = input.items.iter().map(|i| i.count as u16).collect();
            let mut limit = f32::INFINITY;
            let mut later = Vec::new();
            for _ in 0..12 {
                // Something is loaded: boxes of a few kinds are gone, and payload with them.
                for _ in 0..r.range(1, 3) {
                    let i = r.range(0, input.items.len() as i32 - 1) as usize;
                    let had = left[i];
                    left[i] = r.range(had as i32 / 2, had as i32) as u16;
                    index.take(&mut usable, i, had, left[i]);
                }
                if input.max_weight.is_finite() {
                    limit = limit.min(input.max_weight as f32) * r.pick(&[0.8, 0.95, 1.0]);
                    index.lighten(&mut usable, limit);
                }
                let can = |b: &Block| b.stage == stage && b.weight <= limit && b.need.iter().all(|&(i, n)| n <= left[i as usize]);
                for (k, b) in blocks.iter().enumerate() {
                    let bit = usable.bits[k / RUN][k % RUN / 64] >> (k % 64) & 1 == 1;
                    // Without a tight payload the weights are not looked at.
                    assert_eq!(bit, can(b) || (index.heavy.is_none() && bit), "seed {seed} block {k}");
                    assert!(!can(b) || bit, "seed {seed} block {k}");
                }

                let ask = Ask {
                    size: input.size.map(|s| r.range(1, s)),
                    press: r.pick(&[0.0, 0.01, 0.05, f32::INFINITY]),
                    on_floor: r.one_in(2),
                    one: 1.0,
                    none: 1.0,
                };
                let inside = |b: &Block| (0..3).all(|a| b.dim[a] <= ask.size[a]);
                let mut times = vec![0; blocks.len()];
                index.walk(&usable, &ask, &mut later, |k, c| {
                    assert_eq!(c.dim, blocks[k].dim);
                    times[k] += 1;
                    0.0
                });
                for (k, b) in blocks.iter().enumerate() {
                    let fits = can(b) && inside(b) && b.press <= ask.press && (ask.on_floor || !b.floor_only);
                    assert!(times[k] <= 1 && (times[k] == 1 || !fits), "seed {seed} block {k} of size {:?} in {:?}", b.dim, ask.size);
                    assert!(times[k] == 0 || b.stage == stage);
                    handed += times[k];
                }
                let box_fits =
                    blocks.iter().any(|b| b.boxes == 1 && b.stage == stage && b.need[0].1 <= left[b.need[0].0 as usize] && inside(b));
                assert_eq!(index.hopeless(&usable, ask.size), !box_fits, "seed {seed}");
            }
        }
        assert!(handed > 10_000, "only {handed} candidates, the test looks at nothing");
    }
}
