//! From a list of goods and vehicles to a finished plan.
//!
//! The first plan is made in one go, so there is something to show at once. After that the
//! planner keeps switching between three kinds of work:
//!
//! * a *pass* fills one vehicle after the other from scratch. Each pass puts in more effort
//!   than the one before and gives goods that were hard to place a little more weight.
//! * a *refill* takes one vehicle of the best plan and fills it again, offering it the goods
//!   of the last vehicle as well. What it can take on makes the last vehicle emptier.
//! * *tightening* packs the last vehicle again into a shorter hold, so that the free room
//!   ends up in one piece at the doors.
//!
//! The best plan so far can be read at any time.

pub(crate) mod held;

use crate::balance::{self, in_rooms};
use crate::engine::{EngineInput, EngineItem, Growth, Limit, Params, Solver, Support, excess};
use crate::geom::Cuboid;
use crate::model::{Group, Issue, IssueCode, Item, Kind, LeftReason, Leftover, Load, Loaded, Plan, Severity, Vehicle, VehiclePlan};
use crate::{axle, order, stats, verify};
use held::Held;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// Looking for a plan that loads more, or needs fewer or cheaper vehicles.
    Filling,
    /// Everything is loaded; making the last vehicle more compact.
    Tightening,
    /// Nothing left to improve.
    Done,
}

#[derive(Clone, Copy, Debug)]
pub struct Progress {
    pub improved: bool,
    pub phase: Phase,
    pub passes: u32,
    pub rollouts: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Invalid {
    NoItems,
    NoVehicles,
    /// Index of an item with a size, weight or quantity that makes no sense.
    Item(u32),
    /// Index of a fleet entry with a size, payload or cost that makes no sense, or with axle
    /// data that describes no vehicle, or one that is too heavy when empty.
    Vehicle(u32),
    /// The gap between pieces is larger than any hold.
    Gap,
    /// More kinds of goods, or goods for more stops, than one plan can keep apart.
    TooMany,
    /// Index of a vehicle loaded by hand with more goods than there are, or that is one
    /// vehicle more than there are.
    Loaded(u32),
}

/// The engine numbers kinds of goods with 16 bits and loading stages with 8.
const MOST_KINDS: usize = 1 << 16;
const MOST_STAGES: usize = 1 << 8;

/// Heaviest piece (kg). The engine adds up weights in single precision.
const MOST_WEIGHT: f64 = 1e12;

/// Jobs of one kind in a row that may bring nothing new after every search in them has seen
/// all there is to see. More time does not change what those find, only new weights on the
/// goods and another aim do.
const PATIENCE: u32 = 3;

/// Most rollouts for one search.
const MOST_ROLLOUTS: u64 = 2_000_000;

/// What one group more may save in length (mm) and still be worth the trouble. Each group is
/// another kind of goods the crew has to fetch.
const GROUP_PRICE: f64 = 5.0;

/// The kinds of work, as an index into the accounts the planner keeps about them.
const PASS: usize = 0;
const REFILL: usize = 1;
const TIGHT: usize = 2;

struct Hold {
    /// Inside size plus the gap that the last piece in every direction does not need.
    size: [i32; 3],
    /// Weight of goods that is legal for the vehicle as a whole.
    payload: f64,
    blocked: Vec<Cuboid>,
    /// What the load should keep to, the same with weight to spare, and what it must keep to.
    limits: Vec<Limit>,
    easy: Vec<Limit>,
    hard: Vec<Limit>,
    orients: Vec<Vec<[i32; 3]>>,
    volume: f64,
    /// Clear height of the door.
    door: Option<i32>,
}

/// One vehicle of a plan in the making: its kind and what is in it.
type Part = (usize, Vec<Group>);

struct Trial {
    kind: usize,
    /// Set up when the turn of this vehicle comes. Preparing a search takes a moment, and a
    /// long fleet would hold up the caller.
    solver: Option<Solver>,
    /// What the search has found so far, finished.
    groups: Vec<Group>,
    /// Goods that were in the vehicle before the search began: first those loaded by hand,
    /// `own` groups, then what was added for the loading stages before.
    base: Vec<Group>,
    own: usize,
    /// Loading stages still to come. Around goods that were loaded by hand the stages are
    /// filled one after the other; otherwise the solver sees all of them at once.
    later: Vec<u8>,
}

struct Pass {
    left: Vec<u32>,
    used: Vec<u32>,
    done: Vec<Part>,
    trials: Vec<Trial>,
    at: usize,
    params: Params,
    /// No search in this pass was cut short.
    exhausted: bool,
}

struct Refill {
    parts: Vec<Part>,
    /// The vehicle that is filled again.
    at: usize,
    solver: Solver,
    until: u64,
    /// What a piece of every item is worth to the engine, and all that is in the vehicle now.
    worth: Vec<f64>,
    value: f64,
}

struct Tight {
    /// The vehicles before the last one.
    parts: Vec<Part>,
    kind: usize,
    solver: Solver,
    until: u64,
    gained: bool,
}

enum Job {
    Pass(Pass),
    Refill(Refill),
    Tight(Tight),
}

/// Lower is better, compared field by field.
#[derive(Clone, Copy, Debug, PartialEq, PartialOrd)]
struct Score {
    left: f64,
    cost: f64,
    vehicles: f64,
    /// Length taken in the last vehicle, with a surcharge for every group in the plan.
    tail: f64,
}

/// From the first to the last piece in a vehicle.
fn reach(v: &VehiclePlan) -> i32 {
    v.stats.length - v.groups.iter().map(|g| g.pos[0]).min().unwrap_or(0)
}

pub struct Planner {
    load: Load,
    holds: Vec<Hold>,
    /// The first vehicles of every plan, as far as they were loaded by hand.
    held: Vec<Held>,
    /// Loading stage of every item.
    stages: Vec<u8>,
    /// Pieces that can be loaded at all.
    wanted: Vec<u32>,
    refused: Vec<Leftover>,
    boost: Vec<f64>,
    /// Search settings for every job, or none to change them from job to job.
    params: Option<Params>,
    seed: u64,
    job: Option<Job>,
    /// Jobs started so far.
    jobs: u64,
    /// Rollouts spent on every kind of work.
    spent: [u64; 3],
    /// Jobs in a row of every kind that saw everything and found nothing new.
    stale: [u32; 3],
    /// Rollouts for one vehicle of a pass, for a refill and for tightening.
    pass_budget: u64,
    refill_budget: u64,
    tight_budget: u64,
    refills: usize,
    tights: usize,
    best: Option<(Score, Plan)>,
    passes: u32,
    rollouts: u64,
    phase: Phase,
}

/// Search settings that suit loads as shippers have them, each in its own way. The first
/// ones are the best on their own; the others find something better often enough to take
/// turns with them.
pub fn variant(k: u64) -> Params {
    // Not the settings of the public benchmarks: crews work block by block, so big blocks
    // cost less here, and the room left usable counts in proportion.
    let base = Params { alpha: 2.0, beta: 1.0, gamma: 0.2, delta: 1.3, near: [10.0, 1.0, 1.0], grow: 2.0, seed: k, ..Params::default() };
    match k % 8 {
        0 => base,
        1 => Params { alpha: 4.0, delta: 1.0, near: [1.0; 3], ..base },
        2 => Params { delta: 1.7, near: [4.0, 1.0, 1.0], ..base },
        3 => Params { delta: 1.0, near: [4.0, 1.0, 1.0], ..base },
        4 => Params { alpha: 1.0, near: [4.0, 1.0, 1.0], ..base },
        5 => Params { near: [2.0, 1.0, 0.25], ..base },
        6 => Params { alpha: 4.0, near: [4.0, 1.0, 1.0], ..base },
        _ => Params { alpha: 3.0, gamma: 0.1, delta: 1.0, near: [1.0; 3], ..base },
    }
}

/// Goods for the last stop go in first. Only stops with goods count, so that a long list
/// of stops fits the stages the engine can tell apart. `None` when it still does not.
fn stages(load: &Load) -> Option<Vec<u8>> {
    let last = load.stops.len().max(1) as u32 - 1;
    let stop = |it: &Item| if load.rules.keep_order { it.stop.min(last) } else { 0 };
    let mut used: Vec<u32> = load.items.iter().filter(|it| it.qty > 0).map(stop).collect();
    used.sort_unstable_by(|a, b| b.cmp(a));
    used.dedup();
    let rank = |it: &Item| used.partition_point(|&s| s > stop(it)).min(MOST_STAGES - 1) as u8;
    (used.len() <= MOST_STAGES).then(|| load.items.iter().map(rank).collect())
}

impl Hold {
    fn new(v: &Vehicle, load: &Load) -> Self {
        let gap = load.rules.gap.max(0);
        let size = [v.inner[0] + gap, v.inner[1] + gap, v.inner[2]];
        let (payload, [limits, easy, hard]) = if load.rules.use_axles {
            (axle::payload(v), [axle::limits(v), axle::easy_limits(v), axle::hard_limits(v)].map(|l| in_rooms(l, gap)))
        } else {
            (v.payload, [vec![], vec![], vec![]])
        };
        // One piece alone has to have a place where it is legal. Without this a piece that
        // is too heavy for the axles would be tried in one vehicle after the other.
        let legal = |it: &Item, room: &[i32; 3]| {
            let push = (size[0] - room[0]) as f64;
            it.weight <= payload && excess(&hard, it.weight, it.weight * room[0] as f64 / 2.0, push) <= balance::slack(it.weight)
        };
        let orients = |it: &Item| {
            let ways = it.orientations().into_iter().filter(|o| v.admits(it, o));
            ways.map(|o| [o[0] + gap, o[1] + gap, o[2]]).filter(|room| legal(it, room)).collect()
        };
        // Cut down to the hold, because nobody measures wheel arches from the inside.
        let part = |b: &[i32; 6]| {
            let a = [0, 1, 2].map(|k| b[k].clamp(0, size[k]));
            let end = [0, 1, 2].map(|k| (b[k] as i64 + b[k + 3] as i64).clamp(0, size[k] as i64) as i32);
            (0..3).all(|k| a[k] < end[k]).then(|| Cuboid::new(a, end))
        };
        Self {
            size,
            payload,
            blocked: v.blocked.iter().filter_map(part).collect(),
            orients: load.items.iter().map(orients).collect(),
            volume: v.volume_m3(),
            door: v.door.map(|d| d[1]),
            limits,
            easy,
            hard,
        }
    }
}

impl Planner {
    pub fn new(load: Load, seed: u64) -> Result<Self, Invalid> {
        Self::with_loaded(load, vec![], seed)
    }

    /// A planner that keeps to the given search settings instead of changing them from job
    /// to job.
    pub fn with_params(load: Load, seed: u64, params: Params) -> Result<Self, Invalid> {
        Ok(Self { params: Some(params), ..Self::new(load, seed)? })
    }

    /// A planner that leaves the goods in `loaded` where they are. These vehicles are the
    /// first ones of the plan.
    pub fn with_loaded(load: Load, loaded: Vec<Loaded>, seed: u64) -> Result<Self, Invalid> {
        if load.items.iter().all(|i| i.qty == 0) {
            return Err(Invalid::NoItems);
        }
        if load.fleet.is_empty() {
            return Err(Invalid::NoVehicles);
        }
        if load.items.len() > MOST_KINDS {
            return Err(Invalid::TooMany);
        }
        for (i, it) in load.items.iter().enumerate() {
            let sane = it.size.iter().all(|&d| d > 0 && d < 1_000_000)
                && (0.0..=MOST_WEIGHT).contains(&it.weight)
                && it.qty <= 60_000
                && it.top_load.is_none_or(|t| t.is_finite() && t >= 0.0);
            if !sane {
                return Err(Invalid::Item(i as u32));
            }
        }
        for (i, f) in load.fleet.iter().enumerate() {
            let v = &f.vehicle;
            let sane = v.inner.iter().all(|&d| d > 0 && d < 1_000_000)
                && v.payload.is_finite()
                && v.payload > 0.0
                && f.cost.is_finite()
                && f.cost >= 0.0
                && (!load.rules.use_axles || axle::is_sound(v));
            if !sane {
                return Err(Invalid::Vehicle(i as u32));
            }
        }
        if load.rules.gap >= 1_000_000 {
            return Err(Invalid::Gap);
        }
        let Some(stages) = stages(&load) else { return Err(Invalid::TooMany) };
        let holds: Vec<Hold> = load.fleet.iter().map(|f| Hold::new(&f.vehicle, &load)).collect();
        let held = held::read(&load, loaded)?;
        let mut wanted = Vec::with_capacity(load.items.len());
        let mut refused = Vec::new();
        for (i, it) in load.items.iter().enumerate() {
            if holds.iter().any(|h| !h.orients[i].is_empty()) {
                wanted.push(it.qty);
                continue;
            }
            let by_hand = on_board(&held, i as u32);
            wanted.push(by_hand);
            if it.qty > by_hand {
                let fits = load.fleet.iter().any(|f| it.orientations().iter().any(|o| f.vehicle.admits(it, o)));
                let reason = if fits { LeftReason::TooHeavy } else { LeftReason::TooBig };
                refused.push(Leftover { item: i as u32, qty: it.qty - by_hand, reason });
            }
        }
        let n = load.items.len();
        Ok(Self {
            load,
            holds,
            held,
            stages,
            wanted,
            refused,
            boost: vec![1.0; n],
            params: None,
            seed,
            job: None,
            jobs: 0,
            spent: [0; 3],
            stale: [0; 3],
            pass_budget: 1,
            refill_budget: 100,
            tight_budget: 100,
            refills: 0,
            tights: 0,
            best: None,
            passes: 0,
            rollouts: 0,
            phase: Phase::Filling,
        })
    }

    pub fn load(&self) -> &Load {
        &self.load
    }

    /// The best plan found so far.
    pub fn plan(&self) -> Option<&Plan> {
        self.best.as_ref().map(|b| &b.1)
    }

    /// Comparable quality of the best plan: smaller is better. Lets several workers agree
    /// on a winner.
    pub fn score(&self) -> Option<[f64; 4]> {
        self.best.as_ref().map(|(s, _)| [s.left, s.cost, s.vehicles, s.tail])
    }

    /// What the engine sees when all goods are offered to one vehicle of the given kind, with
    /// the hold cut to `length` millimetres if one is given.
    pub fn engine_input(&self, kind: usize, length: Option<i32>) -> EngineInput {
        self.input(kind, &self.wanted, length)
    }

    /// Works until `stop` returns true or there is nothing left to improve.
    pub fn step(&mut self, mut stop: impl FnMut() -> bool) -> Progress {
        let mut improved = false;
        while self.phase != Phase::Done {
            improved |= self.work(&mut stop);
            if stop() {
                break;
            }
        }
        Progress { improved, phase: self.phase, passes: self.passes, rollouts: self.rollouts }
    }

    fn work(&mut self, stop: &mut impl FnMut() -> bool) -> bool {
        if self.wanted.iter().all(|&q| q == 0) {
            // No vehicle can take any of it.
            self.phase = Phase::Done;
            let empty: Vec<_> = self.held.iter().map(|h| (h.kind, vec![])).collect();
            return self.offer(&empty);
        }
        if self.job.is_none() {
            self.next_job();
        }
        match self.job.take() {
            Some(Job::Pass(p)) => self.fill(p, stop),
            Some(Job::Refill(r)) => self.refill(r, stop),
            Some(Job::Tight(t)) => self.tighten(t, stop),
            None => {
                self.phase = Phase::Done;
                false
            }
        }
    }

    // ------------------------------------------------------------ choosing work

    /// Starts whatever has had the least attention, measured by the share it should get.
    /// Starts nothing when nothing is worth doing.
    fn next_job(&mut self) {
        let Some((score, plan)) = &self.best else {
            return self.start_pass();
        };
        // Vehicles that a refill could relieve the last one with.
        let others = plan.vehicles.len().saturating_sub(self.kept() + 1);
        let shares = match (score.left == 0.0, others > 0, self.at_lower_bound()) {
            // Goods that stay behind matter more than anything else.
            (false, _, _) => [1.0, 0.0, 0.0],
            (true, false, true) => [0.0, 0.0, 1.0],
            (true, false, false) => [1.0, 0.0, 3.0],
            (true, true, false) => [2.0, 1.0, 1.0],
            (true, true, true) => [1.0, 1.0, 1.0],
        };
        let patience = [PATIENCE, PATIENCE * others as u32, PATIENCE];
        let mut order = [PASS, REFILL, TIGHT];
        order.sort_by(|&a, &b| (self.spent[a] as f64 / shares[a]).total_cmp(&(self.spent[b] as f64 / shares[b])));
        for k in order {
            if shares[k] == 0.0 || self.stale[k] >= patience[k] {
                continue;
            }
            match k {
                PASS => self.start_pass(),
                REFILL => self.start_refill(),
                _ => self.start_tightening(),
            }
            if self.job.is_some() {
                return;
            }
        }
    }

    /// Search settings for the next job.
    fn settings(&mut self) -> Params {
        self.jobs += 1;
        self.params.unwrap_or_else(|| variant(self.seed + self.jobs - 1))
    }

    /// Notes how a job went, for the decision whether another one of its kind is any use.
    fn close(&mut self, kind: usize, exhausted: bool, gained: bool) {
        self.stale[kind] = if exhausted && !gained { self.stale[kind] + 1 } else { 0 };
    }

    /// Whether the volume and the weight of the goods rule out a plan with cheaper vehicles, or
    /// with fewer of them for the same money.
    fn at_lower_bound(&self) -> bool {
        let Some((score, plan)) = &self.best else { return false };
        if plan.vehicles.len() <= self.kept() {
            return true;
        }
        let mut steps = 5_000;
        !self.could_do_with(0, self.totals(&self.wanted), (score.cost, score.vehicles), &mut steps)
    }

    /// Whether vehicles of `kind` and the kinds after it have room and payload for goods of
    /// the given volume and weight at a lower price, or at this price with fewer vehicles.
    /// When this takes more than `steps` to find out, the answer is yes.
    fn could_do_with(&self, kind: usize, (vol, kg): (f64, f64), (cost, count): (f64, f64), steps: &mut u32) -> bool {
        if vol <= 1e-9 && kg <= 1e-9 {
            return cost > 1e-9 || (cost >= -1e-9 && count > 0.0);
        }
        let (Some(h), Some(f)) = (self.holds.get(kind), self.load.fleet.get(kind)) else { return false };
        if cost < -1e-9 || *steps == 0 {
            return *steps == 0;
        }
        *steps -= 1;
        let need = ((vol / h.volume).max(kg / h.payload) - 1e-9).ceil() as u32;
        let paid = if f.cost > 0.0 { ((cost + 1e-9) / f.cost) as u32 } else { u32::MAX };
        // With no other kind to make up the rest only the full number will do. Weights that
        // make no sense ask for billions of vehicles, which must not be tried one by one: with
        // other kinds behind, every try costs a step.
        let fewest = if kind + 1 == self.holds.len() { need } else { 0 };
        (fewest..=need.min(paid).min(f.count.unwrap_or(u32::MAX))).rev().any(|n| {
            let n = n as f64;
            self.could_do_with(kind + 1, (vol - n * h.volume, kg - n * h.payload), (cost - n * f.cost, count - n), steps)
        })
    }

    fn totals(&self, qty: &[u32]) -> (f64, f64) {
        self.load.items.iter().zip(qty).fold((0.0, 0.0), |(v, w), (it, &q)| (v + it.volume_m3() * q as f64, w + it.weight * q as f64))
    }

    // ------------------------------------------------------------ engine input

    fn input(&self, kind: usize, qty: &[u32], length: Option<i32>) -> EngineInput {
        let h = &self.holds[kind];
        let (vol, weight) = self.totals(qty);
        // Value follows whichever runs out first, room or payload.
        let (rv, rw) = (vol / h.volume, weight / h.payload);
        let share = rv.powi(3) / (rv.powi(3) + rw.powi(3)).max(1e-12);
        let mut size = h.size;
        let mut spare = 0;
        if let Some(l) = length {
            spare = size[0] - l;
            size[0] = l;
        }
        let items = self
            .load
            .items
            .iter()
            .enumerate()
            .map(|(i, it)| {
                let own = share * it.volume_m3() / h.volume + (1.0 - share) * it.weight / h.payload;
                EngineItem {
                    orients: h.orients[i].clone(),
                    count: if h.orients[i].is_empty() { 0 } else { qty[i] },
                    value: own.max(1e-12) * self.boost[i],
                    weight: it.weight as f32,
                    top_load: it.top_load.map_or(f32::INFINITY, |t| t as f32),
                    floor_only: it.floor_only,
                    stage: self.stages[i],
                    pallet: it.kind == Kind::Pallet,
                }
            })
            .collect();
        EngineInput {
            size,
            door: h.door,
            blocked: h.blocked.clone(),
            fixed: vec![],
            items,
            max_weight: h.payload,
            support: Support::of(&self.load.rules),
            level: self.load.level(),
            growth: Growth::FrontWall,
            limits: h.limits.clone(),
            spare_length: spare,
        }
    }

    // ------------------------------------------------------------ filling

    fn available(&self, kind: usize, used: &[u32]) -> bool {
        self.load.fleet[kind].count.is_none_or(|c| used[kind] < c)
    }

    /// Input for one loading stage of a vehicle that has goods in it already.
    fn input_around(&self, kind: usize, qty: &[u32], there: &[Group], s: u8) -> EngineInput {
        let mut input = self.input(kind, qty, None);
        let hold = Cuboid::new([0; 3], input.size);
        let fixed = held::settle(&self.load, &[], there, |i| self.stages[i as usize]);
        // What stands outside takes no room in the hold. But the vehicle has to carry it, and
        // nothing inside may end up holding it.
        input.max_weight -= fixed.iter().filter(|f| !f.c.intersects(&hold)).map(|f| f.weight).sum::<f64>();
        let closed = held::closed(&fixed, input.size, s, input.level);
        input.blocked.extend(closed.iter().filter_map(|c| c.intersection(&hold)));
        let mut fixed = held::inside(fixed, input.size);
        for f in &mut fixed {
            // Goods that leave earlier carry nothing that stays on board longer.
            if f.stage > s {
                f.cap = 0.0;
            }
        }
        input.fixed = fixed;
        for (it, &stage) in input.items.iter_mut().zip(&self.stages) {
            if stage != s {
                it.count = 0;
            }
            it.stage = 0;
        }
        input
    }

    /// Loading stages that something is left for, first to last.
    fn stages_of(&self, kind: usize, left: &[u32]) -> Vec<u8> {
        let open = |&i: &usize| left[i] > 0 && !self.holds[kind].orients[i].is_empty();
        let mut stages: Vec<u8> = (0..left.len()).filter(open).map(|i| self.stages[i]).collect();
        stages.sort_unstable();
        stages.dedup();
        stages
    }

    /// Goes on with the next loading stage of a vehicle that was started by hand. False when
    /// there is none.
    fn next_stage(&self, t: &mut Trial, left: &[u32], params: Params) -> bool {
        if t.later.is_empty() {
            return false;
        }
        t.base.extend(t.solver.iter().flat_map(|s| s.best_groups()));
        let mut left = left.to_vec();
        t.base[t.own..].iter().for_each(|g| left[g.item as usize] -= g.count());
        let open = self.stages_of(t.kind, &left);
        while !t.later.is_empty() {
            let s = t.later.remove(0);
            if open.contains(&s) {
                t.solver = Some(Solver::new(self.input_around(t.kind, &left, &t.base, s), params));
                return true;
            }
        }
        false
    }

    fn start_pass(&mut self) {
        self.phase = Phase::Filling;
        self.passes += 1;
        self.pass_budget = match self.passes {
            1 => 1,
            2 => 60,
            _ => (self.pass_budget * 2).min(200_000),
        };
        let mut left = self.wanted.clone();
        self.held.iter().flat_map(|h| &h.groups).for_each(|g| left[g.item as usize] -= g.count());
        let mut p =
            Pass { left, used: vec![0; self.holds.len()], done: vec![], trials: vec![], at: 0, params: self.settings(), exhausted: true };
        self.open_vehicle(&mut p);
        self.job = Some(Job::Pass(p));
    }

    fn open_vehicle(&self, p: &mut Pass) {
        p.trials.clear();
        p.at = 0;
        while let Some(h) = self.held.get(p.done.len()) {
            let stages = self.stages_of(h.kind, &p.left);
            if let Some(&s) = stages.first() {
                // Around goods in place the stages are loaded one by one. An empty vehicle
                // is like any other.
                let (input, later) = if h.groups.is_empty() {
                    (self.input(h.kind, &p.left, None), vec![])
                } else {
                    (self.input_around(h.kind, &p.left, &h.groups, s), stages[1..].to_vec())
                };
                let solver = Some(Solver::new(input, p.params));
                p.trials.push(Trial { kind: h.kind, solver, groups: vec![], base: h.groups.clone(), own: h.groups.len(), later });
                return;
            }
            p.used[h.kind] += 1;
            p.done.push((h.kind, order::sequence(h.groups.clone(), |i| self.stages[i as usize])));
        }
        for kind in 0..self.holds.len() {
            if self.available(kind, &p.used) && self.holds[kind].orients.iter().zip(&p.left).any(|(o, &q)| q > 0 && !o.is_empty()) {
                let solver = None;
                p.trials.push(Trial { kind, solver, groups: vec![], base: vec![], own: 0, later: vec![] });
            }
        }
    }

    /// True when the current vehicle is the last one there is.
    fn is_last(&self, p: &Pass) -> bool {
        p.trials.len() == 1 && {
            let mut used = p.used.clone();
            used[p.trials[0].kind] += 1;
            !(0..self.holds.len()).any(|k| self.available(k, &used))
        }
    }

    fn fill(&mut self, mut p: Pass, stop: &mut impl FnMut() -> bool) -> bool {
        if p.trials.is_empty() {
            return self.finish_pass(p);
        }
        // With no other vehicle to fall back on there is nothing to hurry for, as long as goods
        // stay behind.
        let single = p.done.is_empty() && self.held.len() <= 1 && p.trials[0].later.is_empty();
        let complete = self.best.as_ref().is_some_and(|b| b.0.left == 0.0);
        let endless = single && !complete && self.is_last(&p);
        let budget = if endless { u64::MAX } else { self.pass_budget };
        let t = &mut p.trials[p.at];
        // What is left does not change while the vehicles are tried on it.
        let solver = t.solver.get_or_insert_with(|| Solver::new(self.input(t.kind, &p.left, None), p.params));
        let before = solver.rollouts();
        let info = solver.step(|r| r >= budget || stop());
        let rollouts = solver.rollouts();
        let work = rollouts - before;
        self.rollouts += work;
        self.spent[PASS] += work;
        let over = info.finished || rollouts >= budget;
        if over || (endless && info.improved) {
            t.groups = self.found(t);
        }
        if !over {
            let improved = endless && info.improved && {
                // An empty vehicle is of no use, unless somebody has asked for it.
                let part = (!t.groups.is_empty() || !self.held.is_empty()).then(|| (t.kind, t.groups.clone()));
                self.offer(&Vec::from_iter(part))
            };
            self.job = Some(Job::Pass(p));
            return improved;
        }
        p.exhausted &= info.finished;
        if self.next_stage(t, &p.left, p.params) {
            self.job = Some(Job::Pass(p));
            return false;
        }
        p.at += 1;
        if p.at < p.trials.len() {
            self.job = Some(Job::Pass(p));
            return false;
        }
        // Every kind of vehicle has been tried on what is left: pick one.
        let k = self.pick(&p);
        let t = p.trials.swap_remove(k);
        let by_hand = self.held.get(p.done.len());
        if t.groups.is_empty() && by_hand.is_none() {
            return self.finish_pass(p);
        }
        // `left` never counted what was loaded by hand.
        by_hand.into_iter().flat_map(|h| &h.groups).for_each(|g| p.left[g.item as usize] += g.count());
        // The same again as long as there are goods and vehicles for it. That saves the search
        // for each of them, and equal vehicles are easier on the crew.
        let load = self.pieces(&t.groups);
        let goods = load.iter().zip(&p.left).filter(|n| *n.0 > 0).map(|(n, left)| left / n).min();
        let free = self.load.fleet[t.kind].count.map_or(u32::MAX, |c| c - p.used[t.kind]);
        let times = if by_hand.is_some() { 1 } else { goods.unwrap_or(1).min(free) };
        for (left, n) in p.left.iter_mut().zip(&load) {
            *left -= n * times;
        }
        p.used[t.kind] += times;
        p.done.extend((0..times).map(|_| (t.kind, t.groups.clone())));
        if (p.left.iter().all(|&q| q == 0) && p.done.len() >= self.held.len()) || self.is_hopeless(&p) {
            return self.finish_pass(p);
        }
        self.open_vehicle(&mut p);
        self.job = Some(Job::Pass(p));
        false
    }

    /// Whether a pass that is not at its end needs more vehicles than the best plan.
    fn is_hopeless(&self, p: &Pass) -> bool {
        let Some((s, _)) = &self.best else { return false };
        let cost = |kind: usize| self.load.fleet[kind].cost;
        let next = match self.held.get(p.done.len()) {
            Some(h) => cost(h.kind),
            None => (0..self.holds.len()).filter(|&k| self.available(k, &p.used)).map(cost).fold(f64::INFINITY, f64::min),
        };
        let all = p.done.iter().map(|d| cost(d.0)).sum::<f64>() + next;
        s.left == 0.0 && (all > s.cost + 1e-9 || (all >= s.cost - 1e-9 && p.done.len() as f64 + 1.0 > s.vehicles))
    }

    /// Chooses among the vehicles tried for the same goods.
    fn pick(&self, p: &Pass) -> usize {
        if p.trials.len() == 1 {
            return 0;
        }
        let left: u32 = p.left.iter().sum();
        let loaded: Vec<(u32, f64)> = p
            .trials
            .iter()
            .map(|t| {
                let n = t.groups.iter().map(|g| g.count()).sum::<u32>();
                let vol = t.groups.iter().map(|g| self.load.items[g.item as usize].volume_m3() * g.count() as f64).sum();
                (n, vol)
            })
            .collect();
        let cost = |i: usize| self.load.fleet[p.trials[i].kind].cost;
        let volume = |i: usize| self.holds[p.trials[i].kind].volume;
        // One vehicle for all the rest: the cheapest, then the smallest.
        let whole = (0..p.trials.len())
            .filter(|&i| loaded[i].0 == left)
            .min_by(|&a, &b| cost(a).total_cmp(&cost(b)).then(volume(a).total_cmp(&volume(b))));
        if let Some(i) = whole {
            return i;
        }
        let by_price = !self.passes.is_multiple_of(3) && (0..p.trials.len()).all(|i| cost(i) > 0.0);
        (0..p.trials.len())
            .max_by(|&a, &b| {
                let f = |i: usize| if by_price { loaded[i].1 / cost(i) } else { loaded[i].1 };
                f(a).total_cmp(&f(b))
            })
            .unwrap()
    }

    fn finish_pass(&mut self, p: Pass) -> bool {
        // Goods that ended up in a poorly filled last vehicle are awkward: next time they
        // count for more and are placed while there is still choice.
        if p.done.len() > 1 {
            let (kind, groups) = p.done.last().unwrap();
            let vol: f64 = groups.iter().map(|g| self.load.items[g.item as usize].volume_m3() * g.count() as f64).sum();
            let empty = 1.0 - (vol / self.holds[*kind].volume).min(1.0);
            for g in groups {
                let i = g.item as usize;
                let part = g.count() as f64 / self.wanted[i].max(1) as f64;
                self.boost[i] *= 1.0 + 0.25 * empty * part;
            }
        }
        for (i, &q) in p.left.iter().enumerate() {
            if q > 0 {
                self.boost[i] *= 1.0 + 0.25 * q as f64 / self.wanted[i].max(1) as f64;
            }
        }
        let top = self.boost.iter().cloned().fold(1.0, f64::max);
        if top > 4.0 {
            self.boost.iter_mut().for_each(|b| *b = 1.0 + (*b - 1.0) * 3.0 / (top - 1.0));
        }
        let improved = self.offer(&p.done);
        self.close(PASS, p.exhausted, improved);
        // As good as the best plan up to the last vehicle, with less to go in there: what is
        // missing is the effort the best plan has had.
        if !improved && p.left.iter().all(|&q| q == 0) && self.is_lighter(&p.done) {
            let mut parts = p.done;
            let (kind, groups) = parts.pop().unwrap();
            let qty = self.pieces(&groups);
            self.start_tight(parts, kind, qty);
        }
        improved
    }

    fn pieces(&self, groups: &[Group]) -> Vec<u32> {
        let mut qty = vec![0; self.wanted.len()];
        for g in groups {
            qty[g.item as usize] += g.count();
        }
        qty
    }

    /// Whether a plan costs what the best plan costs and leaves less for its last vehicle.
    fn is_lighter(&self, parts: &[Part]) -> bool {
        let Some((score, plan)) = &self.best else { return false };
        let cost: f64 = parts.iter().map(|p| self.load.fleet[p.0].cost).sum();
        let (Some(last), Some(best)) = (parts.last(), plan.vehicles.last()) else { return false };
        cost <= score.cost + 1e-9
            && parts.len() == plan.vehicles.len()
            && parts.len() > self.kept().max(1)
            && last.0 == best.fleet as usize
            && self.totals(&self.pieces(&last.1)).0 < 0.995 * self.totals(&self.pieces(&best.groups)).0
    }

    /// How many vehicles, from the first, hold goods that were loaded by hand or stand before
    /// one that does. A vehicle that was only opened by hand is like any other.
    fn kept(&self) -> usize {
        self.held.iter().rposition(|h| !h.groups.is_empty()).map_or(0, |i| i + 1)
    }

    fn best_parts(&self) -> Vec<Part> {
        self.best.iter().flat_map(|b| &b.1.vehicles).map(|v| (v.fleet as usize, v.groups.clone())).collect()
    }

    // ------------------------------------------------------------ refilling

    /// Offers the goods of the last vehicle to one of the others.
    fn start_refill(&mut self) {
        let parts = self.best_parts();
        // What was loaded by hand stays as it is.
        let from = self.kept();
        let others = parts.len().saturating_sub(from + 1);
        if others == 0 || self.refill_budget > MOST_ROLLOUTS {
            return;
        }
        let at = from + self.refills % others;
        self.refills += 1;
        let (own, last) = (self.pieces(&parts[at].1), self.pieces(&parts[parts.len() - 1].1));
        let qty: Vec<u32> = own.iter().zip(&last).map(|(a, b)| a + b).collect();
        let input = self.input(parts[at].0, &qty, None);
        let worth: Vec<f64> = input.items.iter().map(|it| it.value).collect();
        let value = own.iter().zip(&worth).map(|(&n, w)| n as f64 * w).sum();
        let solver = Solver::new(input, self.settings());
        self.phase = Phase::Filling;
        self.job = Some(Job::Refill(Refill { parts, at, solver, until: self.refill_budget, worth, value }));
    }

    fn refill(&mut self, mut r: Refill, stop: &mut impl FnMut() -> bool) -> bool {
        let before = r.solver.rollouts();
        let until = r.until;
        let info = r.solver.step(|n| n >= until || stop());
        let work = r.solver.rollouts() - before;
        self.rollouts += work;
        self.spent[REFILL] += work;
        if !info.finished && r.solver.rollouts() < until {
            self.job = Some(Job::Refill(r));
            return false;
        }
        let groups = self.finish(r.parts[r.at].0, &[], r.solver.best_groups());
        let value: f64 = groups.iter().map(|g| r.worth[g.item as usize] * g.count() as f64).sum();
        let gained = value > r.value * (1.0 + 1e-9);
        self.close(REFILL, info.finished, gained);
        if !gained {
            self.refill_budget = (self.refill_budget as f64 * 1.3) as u64;
            return false;
        }
        let mut parts = r.parts;
        let (kind, last) = parts.pop().unwrap();
        let mut qty = self.pieces(&last);
        for (n, old) in qty.iter_mut().zip(self.pieces(&parts[r.at].1)) {
            *n += old;
        }
        for (n, new) in qty.iter_mut().zip(self.pieces(&groups)) {
            *n -= new;
        }
        parts[r.at].1 = groups;
        if qty.iter().all(|&n| n == 0) {
            // A vehicle that was opened by hand stays, even with nothing left to go in it.
            if parts.len() < self.held.len() {
                parts.push((kind, vec![]));
            }
            return self.offer(&parts);
        }
        self.start_tight(parts, kind, qty);
        false
    }

    // ------------------------------------------------------------ tightening

    fn start_tightening(&mut self) {
        let mut parts = self.best_parts();
        if parts.len() <= self.kept() || self.tight_budget > MOST_ROLLOUTS {
            return;
        }
        let Some((kind, groups)) = parts.pop() else { return };
        let qty = self.pieces(&groups);
        self.start_tight(parts, kind, qty);
    }

    /// Packs `qty` into the last vehicle, behind `parts`, shorter than the best plan has it.
    /// Starts nothing if that is impossible.
    fn start_tight(&mut self, parts: Vec<Part>, kind: usize, qty: Vec<u32>) {
        let Some(last) = self.best.as_ref().and_then(|b| b.1.vehicles.last()) else { return };
        let h = &self.holds[kind];
        let reach = reach(last) + self.load.rules.gap.max(0);
        let items = || qty.iter().enumerate().filter(|q| *q.1 > 0);
        if items().any(|(i, _)| h.orients[i].is_empty()) {
            return;
        }
        let volume: f64 = items().map(|(i, &q)| h.orients[i][0].iter().map(|&d| d as f64).product::<f64>() * q as f64).sum();
        let longest = items().map(|(i, _)| h.orients[i].iter().map(|o| o[0]).min().unwrap_or(0)).max().unwrap_or(0);
        let least = ((volume / (h.size[1] as f64 * h.size[2] as f64)).ceil() as i32).max(longest);
        if reach <= least {
            return;
        }
        // How much shorter to aim. A bold aim packs the front better, a modest one minds the
        // goods at the end.
        let step = [0.03, 0.06, 0.12][self.tights % 3];
        self.tights += 1;
        let target = (reach - ((reach as f64 * step) as i32).max(1)).max(least);
        let input = self.input(kind, &qty, Some(target));
        let solver = Solver::new(input, self.settings());
        self.phase = Phase::Tightening;
        self.job = Some(Job::Tight(Tight { parts, kind, solver, until: self.tight_budget, gained: false }));
    }

    fn tighten(&mut self, mut t: Tight, stop: &mut impl FnMut() -> bool) -> bool {
        let before = t.solver.rollouts();
        let until = t.until;
        let info = t.solver.step(|r| r >= until || stop());
        let work = t.solver.rollouts() - before;
        self.rollouts += work;
        self.spent[TIGHT] += work;
        let mut improved = false;
        if info.shorter {
            t.parts.push((t.kind, self.finish(t.kind, &[], t.solver.shortest())));
            improved = self.offer(&t.parts);
            t.parts.pop();
            t.gained |= improved;
        }
        if !info.finished && t.solver.rollouts() < until {
            self.job = Some(Job::Tight(t));
            return improved;
        }
        self.close(TIGHT, info.finished, t.gained);
        if !t.gained {
            self.tight_budget = (self.tight_budget as f64 * 1.2) as u64;
        }
        improved
    }

    // ------------------------------------------------------------ results

    /// Starts from a plan that exists already: one that was saved, came with a link, or got
    /// a few more pieces. It stays as it is until the search finds a better one. Plans that
    /// do not suit the load are refused.
    pub fn know(&mut self, plan: &Plan) -> bool {
        let mut left = self.wanted.clone();
        let mut used = vec![0; self.holds.len()];
        let suits = plan.vehicles.iter().enumerate().all(|(i, v)| {
            let kind = v.fleet as usize;
            if kind >= self.holds.len() || !self.available(kind, &used) || !held::take(&mut left, &v.groups) {
                return false;
            }
            used[kind] += 1;
            let is_sound = |issues: Vec<Issue>| !issues.iter().any(|i| self.forbids(i));
            match self.held.get(i) {
                Some(h) => {
                    let keeps = h.kind == kind && held::includes(&v.groups, &h.groups);
                    keeps && is_sound(verify::check_added(&self.load, v, &h.groups))
                }
                None => !v.groups.is_empty() && is_sound(verify::check(&self.load, v)),
            }
        });
        if !suits || plan.vehicles.len() < self.held.len() {
            return false;
        }
        let parts: Vec<_> = plan.vehicles.iter().map(|v| (v.fleet as usize, v.groups.clone())).collect();
        self.offer(&parts)
    }

    /// Whether a plan with this issue is out of the question. Who switches the axle limits off
    /// gets plans that are over them. A person may put a pallet where the search never would;
    /// a plan that did so without a person is not taken over.
    fn forbids(&self, i: &Issue) -> bool {
        let on_axles = matches!(i.code, IssueCode::Axle | IssueCode::AxleLight | IssueCode::LengthBalance);
        let pallets = matches!(i.code, IssueCode::PalletBase | IssueCode::StackDoor);
        pallets || (i.severity == Severity::Error && (self.load.rules.use_axles || !on_axles))
    }

    /// What a trial has found, as a finished load.
    fn found(&self, t: &Trial) -> Vec<Group> {
        let (by_hand, added) = t.base.split_at(t.own);
        let found = t.solver.as_ref().map_or_else(Vec::new, |s| s.best_groups());
        self.finish(t.kind, by_hand, [added, &found].concat())
    }

    /// Makes a load out of what the engine found: balanced, legal for the axles, and in an
    /// order in which it can be loaded. Goods that make this impossible are left out. Those
    /// loaded `by_hand` stay where they are, so there is nothing to level around them.
    fn finish(&self, kind: usize, by_hand: &[Group], groups: Vec<Group>) -> Vec<Group> {
        let h = &self.holds[kind];
        let weight = |i: u32| self.load.items[i as usize].weight;
        let volume = |i: u32| self.load.items[i as usize].volume_m3();
        let stage = |i: u32| self.stages[i as usize];
        let set = balance::Setting {
            hold: h.size,
            blocked: &h.blocked,
            limits: &h.limits,
            easy: &h.easy,
            hard: &h.hard,
            weight: &weight,
            volume: &volume,
            stage: &stage,
            level: self.load.level(),
        };
        let count = |groups: &[Group]| groups.iter().map(|g| g.count()).sum::<u32>();
        let mut groups = order::merge(groups);
        loop {
            let before = count(&groups);
            let legal = if by_hand.is_empty() { balance::lighten(groups, &set) } else { balance::relieve(by_hand, groups, &set) };
            let all = order::arrange_around(by_hand.to_vec(), legal, stage);
            // Whatever was left out may have been a counterweight.
            if count(&all) == before + count(by_hand) {
                return all;
            }
            groups = held::without(&all, by_hand);
        }
    }

    /// Keeps a finished plan if it beats the best one.
    fn offer(&mut self, parts: &[Part]) -> bool {
        let gap = self.load.rules.gap.max(0);
        let mut left = self.wanted.clone();
        let mut vehicles = Vec::with_capacity(parts.len());
        for (kind, groups) in parts {
            for g in groups {
                left[g.item as usize] -= g.count();
            }
            let stats = stats::of(&self.load.items, &self.load.fleet[*kind].vehicle, groups, gap);
            vehicles.push(VehiclePlan { fleet: *kind as u32, groups: groups.clone(), stats });
        }
        let missing: f64 = left.iter().enumerate().map(|(i, &q)| q as f64 * self.load.items[i].volume_m3()).sum();
        let groups: usize = vehicles.iter().map(|v: &VehiclePlan| v.groups.len()).sum();
        let tail = vehicles.last().map_or(0, reach) as f64 + GROUP_PRICE * groups as f64;
        let score = Score {
            left: missing,
            cost: parts.iter().map(|p| self.load.fleet[p.0].cost).sum(),
            vehicles: parts.len() as f64,
            tail: if missing > 0.0 { 0.0 } else { tail },
        };
        if self.best.as_ref().is_some_and(|b| score >= b.0) {
            return false;
        }
        let mut rest = self.refused.clone();
        for (i, &q) in left.iter().enumerate() {
            if q > 0 {
                rest.push(Leftover { item: i as u32, qty: q, reason: LeftReason::NoRoom });
            }
        }
        rest.sort_by_key(|l| l.item);
        for v in &mut vehicles {
            v.stats.issues = verify::check(&self.load, v);
        }
        self.best = Some((score, Plan { vehicles, left: rest }));
        true
    }

    pub fn seed(&self) -> u64 {
        self.seed
    }
}

/// Pieces of an item in the vehicles loaded by hand.
fn on_board(held: &[Held], item: u32) -> u32 {
    held.iter().flat_map(|h| &h.groups).filter(|g| g.item == item).map(|g| g.count()).sum()
}
