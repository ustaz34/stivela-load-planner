//! Anytime beam search over blocks.
//!
//! Every partial plan is judged by finishing it greedily and looking at what comes out.
//! A round keeps the `w` best partial plans of each depth; when a round ends the width
//! grows and the search starts over, so more time always buys a wider look. Results of
//! earlier rounds are remembered, so repeated work costs a table lookup.
//!
//! The best finished plans go through a repair with single boxes from time to time, see
//! [`super::polish`].

mod score;
mod stacks;
mod task;
#[cfg(test)]
mod tests;

use self::score::{Pick, Several};
use self::task::{Scratch, State, Task};
use super::keys::{KeySet, Memo, mix};
use super::polish::Polish;
use super::{EngineInput, Params, Placement, Solution, Support};
use crate::geom::{Cuboid, overlap};
use crate::model::Group;

/// Judged plans that are remembered at most.
const MEMO: usize = 2_000_000;

/// Keeps the notes of rounds without voids apart from the others.
const STRICT: u64 = 0x9E37_79B9_7F4A_7C15;

/// Contribution of one placed block to the fingerprint of a plan. The sum does not depend
/// on the order in which blocks were placed.
#[inline]
fn spot(rank: u32, pos: [i32; 3]) -> u64 {
    // `mix` maps zero to zero. Ranks count from one here, or else the first block would
    // leave no trace when it is placed at the origin.
    mix((rank as u64 + 1) ^ mix(pos[0] as u64 | (pos[1] as u64) << 21 | (pos[2] as u64) << 42))
}

/// A partial plan of the current depth.
struct Node {
    st: State,
    hash: u64,
    /// What finishing it greedily leads to, if that is known exactly.
    worth: Option<f64>,
    /// The space its successors fill.
    space: usize,
}

struct Succ {
    parent: u32,
    pick: Pick,
    value: f64,
    hash: u64,
    worth: Option<f64>,
    /// A better ranked successor has the same value.
    again: bool,
}

/// A finished plan waiting for its repair.
struct Draft {
    worth: f64,
    plan: Vec<Group>,
    repaired: bool,
}

/// What happened during a call to [`Solver::step`].
#[derive(Clone, Copy, Debug, Default)]
pub struct StepInfo {
    pub improved: bool,
    /// A shorter complete load was found; see [`Solver::shortest`].
    pub shorter: bool,
    pub finished: bool,
    pub round: u32,
    pub width: u32,
    pub rollouts: u64,
}

/// The search for the best load of one hold.
///
/// It has a plan after the first few rollouts and goes on looking for better ones as long
/// as [`Solver::step`] is called. How the work is divided into calls does not matter: the
/// same number of rollouts always leads to the same plan.
pub struct Solver {
    task: Task,
    root: State,
    best: Vec<Group>,
    best_value: f64,
    best_weight: f64,
    value_limit: f64,
    /// The best load that has everything on board, and how far it reaches.
    short: Vec<Group>,
    short_end: i32,
    /// Its length with the surcharge for blocks.
    short_score: i32,
    // beam
    width: f64,
    round: u32,
    /// Rounds with all blocks and rounds without voids take turns.
    alternate: bool,
    /// This round only uses blocks without voids.
    strict: bool,
    /// The same plan as `root` for rounds without voids, made when the first one begins.
    strict_root: Option<State>,
    level: Vec<Node>,
    parent: usize,
    opened: bool,
    picks: Vec<Pick>,
    next_pick: usize,
    succ: Vec<Succ>,
    seen: KeySet,
    memo: Memo,
    /// The width of the round has left something out.
    cut: bool,
    /// Rollouts when the round began.
    round_start: u64,
    /// The search has seen everything it can see.
    exhausted: bool,
    finished: bool,
    rollouts: u64,
    // repair of finished plans
    polish: Option<Polish>,
    /// The best plans of the search so far, best first, no two of the same worth.
    drafts: Vec<Draft>,
    next_repair: u64,
    // reused memory
    work: State,
    spare: Vec<State>,
    scratch: Scratch,
}

impl Solver {
    /// Prepares the search. This generates the blocks and takes some milliseconds.
    pub fn new(mut input: EngineInput, params: Params) -> Self {
        // Boxes are counted in 16 bits. More of one kind are never loaded.
        for it in &mut input.items {
            it.count = it.count.min(u16::MAX as u32);
        }
        let total: f64 = input.items.iter().map(|i| i.value * i.count as f64).sum();
        let kinds = input.items.iter().filter(|i| i.count > 0).count();
        // The repair knows nothing of goods that stick out or stand a little above others,
        // and on a shortened hold only complete plans count.
        let plain = match input.support {
            Support::None => true,
            support => support == Support::Full && input.level == 0,
        };
        let polish = (params.polish_pool > 0 && plain && input.spare_length == 0).then(|| Polish::new(&input)).flatten();
        let (task, root) = Task::new(input, params);
        let mut s = Self {
            width: 1.0,
            alternate: task.stacks.is_none() && kinds <= params.strict_kinds,
            task,
            root,
            best: Vec::new(),
            best_value: -1.0,
            best_weight: 0.0,
            value_limit: total * (1.0 - 1e-12),
            short: Vec::new(),
            short_end: 0,
            short_score: i32::MAX,
            round: 0,
            strict: false,
            strict_root: None,
            level: Vec::new(),
            parent: 0,
            opened: false,
            picks: Vec::new(),
            next_pick: 0,
            succ: Vec::new(),
            seen: KeySet::default(),
            memo: Memo::new(MEMO),
            cut: false,
            round_start: 0,
            exhausted: false,
            finished: false,
            rollouts: 0,
            polish,
            drafts: Vec::new(),
            next_repair: params.polish_every,
            work: State::default(),
            spare: Vec::new(),
            scratch: Scratch::default(),
        };
        s.start_round();
        s
    }

    /// How many blocks the search chooses from.
    pub fn block_count(&self) -> usize {
        self.task.blocks.len()
    }

    /// How many partial plans have been judged. Use it to compare runs independently of the
    /// speed of the machine.
    pub fn rollouts(&self) -> u64 {
        self.rollouts
    }

    /// Value of the best plan so far.
    pub fn best_value(&self) -> f64 {
        self.best_value.max(0.0)
    }

    /// The best plan so far, unpacked into single boxes.
    pub fn best(&self) -> Solution {
        let boxes = self.best.iter().flat_map(|g| g.pieces().map(|pos| Placement { item: g.item, pos, dim: g.unit }));
        Solution { placements: boxes.collect(), value: self.best_value.max(0.0), weight: self.best_weight }
    }

    /// The best plan so far as stacks of equal boxes.
    pub fn best_groups(&self) -> Vec<Group> {
        self.best.clone()
    }

    /// The shortest plan with everything on board, when the hold has a spare length. Empty
    /// as long as there is none.
    pub fn shortest(&self) -> Vec<Group> {
        self.short.clone()
    }

    /// How far the plan from [`Solver::shortest`] reaches.
    pub fn shortest_length(&self) -> Option<i32> {
        (!self.short.is_empty()).then_some(self.short_end)
    }

    /// Works until `stop` says so, the search space is exhausted, or everything is loaded.
    /// `stop` is asked several thousand times per second and gets the number of rollouts.
    pub fn step(&mut self, mut stop: impl FnMut(u64) -> bool) -> StepInfo {
        let before = self.best_value;
        let reached = self.short_score;
        while !self.finished {
            self.advance();
            if stop(self.rollouts) {
                break;
            }
        }
        StepInfo {
            improved: self.best_value > before,
            shorter: self.short_score < reached,
            finished: self.finished,
            round: self.round,
            width: self.beam(),
            rollouts: self.rollouts,
        }
    }

    fn beam(&self) -> u32 {
        (self.width.round() as u32).max(1)
    }

    /// One unit of work: repair a plan, open a partial one, judge one successor, or close a
    /// depth.
    fn advance(&mut self) {
        if (self.exhausted || self.rollouts >= self.next_repair) && self.repair() {
            self.next_repair = self.rollouts + self.task.params.polish_every;
        } else if self.exhausted {
            self.finished = true;
        } else if self.parent >= self.level.len() {
            self.close_level();
        } else if !self.opened {
            self.open_parent();
        } else if self.next_pick >= self.picks.len() {
            self.parent += 1;
            self.opened = false;
        } else {
            self.judge_next();
        }
    }

    /// Judges the next successor of the open plan.
    fn judge_next(&mut self) {
        let node = &self.level[self.parent];
        let pick = self.picks[self.next_pick];
        let greedy = self.next_pick == 0;
        self.next_pick += 1;
        let pos = self.task.corner(node.st.room.get(node.space), &self.task.pieces[pick.rank as usize].dim);
        let hash = node.hash.wrapping_add(spot(pick.rank, pos));
        if !self.seen.insert(hash) {
            return;
        }
        let (value, worth) = match self.memo.get(hash) {
            Some(v) => (v as f64, None),
            None => {
                self.rollouts += 1;
                let (sp, known) = (node.space, node.worth.filter(|_| greedy));
                let worth = match known {
                    // The plan itself was judged by finishing it greedily, and the first
                    // step of that was this very successor.
                    Some(w) => w,
                    None => self.finish(sp, pick.rank),
                };
                self.memo.insert(hash, worth as f32);
                // As precise as what is remembered, so that equal plans stay equal.
                (worth as f32 as f64, Some(worth))
            }
        };
        self.succ.push(Succ { parent: self.parent as u32, pick, value, hash, worth, again: false });
        // A wide beam has as many successors as its width squared, and few of them go on.
        if self.succ.len() >= 4 * self.beam() as usize + 1000 {
            self.keep_best();
        }
    }

    /// Drops all successors but the best, as many as the beam is wide. Equal values often
    /// belong to plans that come to the same thing, so one of each goes first, or they would
    /// crowd out everything else; the others only fill what is left of the beam. Among equals
    /// those that were found first stay, so it does not matter how often this is done.
    fn keep_best(&mut self) {
        let w = self.beam() as usize;
        self.succ.sort_by(|a, b| b.value.total_cmp(&a.value).then(b.pick.score.total_cmp(&a.pick.score)));
        if self.succ.len() <= w {
            return;
        }
        self.cut = true;
        let mut last = f64::NAN;
        for s in &mut self.succ {
            s.again = std::mem::replace(&mut last, s.value) == s.value;
        }
        self.succ.sort_by_key(|s| s.again);
        self.succ.truncate(w);
    }

    /// Puts a block into the open plan, fills up the rest greedily and returns the value.
    fn finish(&mut self, sp: usize, rank: u32) -> f64 {
        let mut work = std::mem::take(&mut self.work);
        work.clone_from(&self.level[self.parent].st);
        self.task.place(&mut work, sp, rank, &mut self.scratch);
        self.task.complete(&mut work, &mut self.scratch);
        let worth = self.task.worth(&work);
        self.record(&work, worth);
        self.work = work;
        worth
    }

    /// Takes note of a finished plan.
    fn record(&mut self, st: &State, worth: f64) {
        // Of two loads of about the same length the one with fewer blocks is easier to load.
        let length = st.end + 5 * st.ids.len() as i32;
        let spare = self.task.input.spare_length > 0;
        if spare
            && length < self.short_score
            && st.value + st.beyond >= self.value_limit
            && self.task.excess(st.weight, st.moment, st.end) < 1e-3
        {
            self.short_score = length;
            self.short_end = st.end;
            let mut out = std::mem::take(&mut self.short);
            self.task.write_out(st, self.task.input.size[0] + self.task.input.spare_length, &mut out);
            self.short = out;
        }
        let pool = self.task.params.polish_pool;
        if self.polish.is_some() && (self.drafts.len() < pool || worth > self.drafts[pool - 1].worth) {
            let at = self.drafts.partition_point(|d| d.worth > worth);
            if self.drafts.get(at).is_none_or(|d| d.worth != worth) {
                let mut plan = if self.drafts.len() == pool { self.drafts.pop().map(|d| d.plan).unwrap_or_default() } else { Vec::new() };
                self.task.write_out(st, self.task.input.size[0], &mut plan);
                self.drafts.insert(at, Draft { worth, plan, repaired: false });
            }
        }
        if worth > self.best_value {
            self.best_value = worth;
            self.best_weight = st.weight;
            let mut out = std::mem::take(&mut self.best);
            self.task.write_out(st, self.task.input.size[0], &mut out);
            self.best = out;
            if spare {
                let loaded = |g: &Group| self.task.input.items[g.item as usize].weight as f64 * g.count() as f64;
                let beforehand: f64 = self.task.input.fixed.iter().map(|f| f.weight).sum();
                self.best_weight = beforehand + self.best.iter().map(loaded).sum::<f64>();
            }
            // With an axle overloaded the search goes on, for the same goods may lie better.
            self.finished |= worth >= self.value_limit && !spare;
        }
    }

    /// Repairs the best plan that has not been through it. False when there is none.
    fn repair(&mut self) -> bool {
        let Some(polish) = &mut self.polish else { return false };
        let Some(d) = self.drafts.iter_mut().find(|d| !d.repaired) else { return false };
        d.repaired = true;
        let mut plan = d.plan.clone();
        if polish.run(&mut plan) <= 0.0 {
            return true;
        }
        let input = &self.task.input;
        let mut value = 0.0;
        let mut weight: f64 = input.fixed.iter().map(|f| f.weight).sum();
        let mut moment: f64 = input.fixed.iter().map(|f| f.weight * (f.c.a[0] + f.c.b[0]) as f64 / 2.0).sum();
        let mut end = 0;
        for g in &plan {
            let it = &input.items[g.item as usize];
            let n = g.count() as f64;
            value += it.value * n;
            weight += it.weight as f64 * n;
            moment += it.weight as f64 * n * (g.pos[0] as f64 + g.dim()[0] as f64 / 2.0);
            end = end.max(g.pos[0] + g.dim()[0]);
        }
        let worth = self.task.legal_worth(value, weight, moment, end);
        // Sums taken in another order differ in the last digits.
        if worth > self.best_value * (1.0 + 1e-12) {
            self.best_value = worth;
            self.best_weight = weight;
            self.best = plan;
            self.finished |= worth >= self.value_limit;
        }
        true
    }

    /// Finds the space the current plan fills next and the best blocks for it.
    fn open_parent(&mut self) {
        // Every depth gets the same effort: few partial plans have more successors each.
        let w = self.beam() as usize;
        let most = (w * w).div_ceil(self.level.len().max(1));
        self.picks.clear();
        self.next_pick = 0;
        self.opened = true;
        let s = &mut self.scratch;
        let node = &mut self.level[self.parent];
        loop {
            let Some(sp) = node.st.room.next() else {
                // Nothing is decided about goods that go into the spare length.
                self.task.overflow(&mut node.st, s);
                if !self.task.next_stage(&mut node.st, s) {
                    break;
                }
                continue;
            };
            self.task.scan(&node.st, sp, s, &mut Several { most, picks: &mut self.picks });
            if !self.picks.is_empty() {
                node.space = sp;
                self.cut |= self.picks.len() >= most;
                return;
            }
            self.task.give_up(&mut node.st, sp);
        }
        // Nothing fits any more: this partial plan is complete as it stands.
        let st = std::mem::take(&mut node.st);
        let worth = self.task.worth(&st);
        self.record(&st, worth);
        self.level[self.parent].st = st;
    }

    /// Keeps the best successors as the plans of the next depth.
    fn close_level(&mut self) {
        if self.succ.is_empty() {
            self.next_round();
            return;
        }
        self.keep_best();
        let mut next = Vec::with_capacity(self.succ.len());
        for s in &self.succ {
            let parent = &self.level[s.parent as usize];
            let mut st = self.spare.pop().unwrap_or_default();
            st.clone_from(&parent.st);
            self.task.place(&mut st, parent.space, s.pick.rank, &mut self.scratch);
            next.push(Node { st, hash: s.hash, worth: s.worth, space: 0 });
        }
        self.succ.clear();
        self.spare.extend(self.level.drain(..).map(|n| n.st));
        self.level = next;
        self.parent = 0;
        self.opened = false;
        self.seen.clear();
    }

    fn next_round(&mut self) {
        // A round that judged nothing new and was not limited by its width has seen all there
        // is to see.
        let cut = std::mem::take(&mut self.cut);
        if self.rollouts == std::mem::replace(&mut self.round_start, self.rollouts) && !cut {
            if !self.strict {
                self.exhausted = true;
                return;
            }
            // There is nothing left to see without voids; the other rounds still have to go on.
            self.alternate = false;
        }
        self.round += 1;
        let before = self.beam();
        while self.beam() == before {
            self.width *= self.task.params.grow;
        }
        // The first round has used all blocks.
        self.strict = self.alternate && !self.strict;
        self.start_round();
    }

    fn start_round(&mut self) {
        self.spare.extend(self.level.drain(..).map(|n| n.st));
        let st = if self.strict {
            self.strict_root.get_or_insert_with(|| self.task.strict(self.root.clone())).clone()
        } else {
            self.root.clone()
        };
        // The same partial plan is finished differently in the two kinds of rounds, so they
        // must not read each other's notes.
        let hash = if self.strict { STRICT } else { 0 };
        self.level.push(Node { st, hash, worth: None, space: 0 });
        self.parent = 0;
        self.opened = false;
        self.seen.clear();
    }
}

/// Whether the whole base of `c` rests on the floor or on `others`, by the plain
/// definition. The benchmark and the tests check finished plans with it.
pub fn supported(c: &Cuboid, others: &[Cuboid]) -> bool {
    if c.a[2] == 0 {
        return true;
    }
    let need = c.size(0) as i64 * c.size(1) as i64;
    let have: i64 = others
        .iter()
        .filter(|o| o.b[2] == c.a[2])
        .map(|o| overlap(c.a[0], c.b[0], o.a[0], o.b[0]) as i64 * overlap(c.a[1], c.b[1], o.a[1], o.b[1]) as i64)
        .sum();
    have >= need
}
