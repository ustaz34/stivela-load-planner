//! What still fits into a vehicle that has been planned.
//!
//! Nothing that is planned moves. New goods stand on the floor or on what is there, carry
//! and are carried within the limits, and neither stand in the way of goods that leave
//! earlier nor hide behind goods that leave later.

use super::lighten::{Burden, lighten};
use super::{Carton, Room, capacity_in};
use crate::engine::{EngineInput, EngineItem, Fixed, Growth, Solver, Support};
use crate::geom::Cuboid;
use crate::model::{Group, Kind, Load, Severity, VehiclePlan};
use crate::planner::{self, held};
use crate::{order, stats, verify};
use serde::{Deserialize, Serialize};

/// More pieces of one kind, and where they go.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Extra {
    /// Index into `Load::items`.
    pub item: u32,
    pub qty: u32,
    pub groups: Vec<Group>,
}

/// How many more pieces of each kind the vehicle takes, one kind at a time. The ordered
/// quantity plays no part. Kinds that do not fit at all are left out.
///
/// `budget` is the number of tries of the packing engine per kind. A hundred are enough:
/// ten times as many hardly find another piece. Use [`Vacancy`] to spread the kinds over
/// several workers.
pub fn fill_up(load: &Load, plan: &VehiclePlan, budget: u64) -> Vec<Extra> {
    let v = Vacancy::new(load, plan);
    (0..load.items.len() as u32).map(|i| v.of_kind(i, budget)).filter(|e| e.qty > 0).collect()
}

/// The largest volume of goods, of any kinds, that still fits.
pub fn fill_up_mixed(load: &Load, plan: &VehiclePlan, budget: u64) -> Vec<Extra> {
    Vacancy::new(load, plan).mixed(&fill_up(load, plan, budget), budget)
}

/// The plan with the extra goods on board, in loading order. Every piece stays on board,
/// even where people have arranged goods in a way that has no such order.
pub fn with_extras(load: &Load, plan: &VehiclePlan, extras: &[Extra]) -> VehiclePlan {
    let mut groups = plan.groups.clone();
    groups.extend(extras.iter().flat_map(|e| &e.groups));
    let groups = order::sequence(groups, |i| stage(load, i));
    let vehicle = &load.fleet[plan.fleet as usize].vehicle;
    let stats = stats::of(&load.items, vehicle, &groups, load.rules.gap.max(0));
    VehiclePlan { fleet: plan.fleet, groups, stats }
}

/// Loading stage of an item: what is unloaded last is loaded first.
fn stage(load: &Load, item: u32) -> u8 {
    let last = if load.rules.keep_order { load.stops.len().max(1) as u32 - 1 } else { 0 };
    (last - load.items[item as usize].stop.min(last)).min(250) as u8
}

/// The free room of a planned vehicle.
pub struct Vacancy<'a> {
    load: &'a Load,
    plan: VehiclePlan,
    room: Room,
    placed: Vec<Fixed>,
}

impl<'a> Vacancy<'a> {
    pub fn new(load: &'a Load, plan: &VehiclePlan) -> Self {
        let room = Room::of(&load.fleet[plan.fleet as usize].vehicle, &load.rules).strict();
        let mut v = Self { load, plan: plan.clone(), room, placed: Vec::new() };
        // Whatever sticks out of the hold is no matter for the goods inside.
        v.placed = held::inside(v.settled(&[], &order::merge(plan.groups.clone())), v.room.hold());
        v
    }

    /// Most pieces of one kind that fit in addition.
    pub fn of_kind(&self, item: u32, budget: u64) -> Extra {
        let mut best = self.search(&self.placed, &[item], budget, false);
        let back = self.behind(item);
        if !back.is_empty() {
            let placed = [&self.placed[..], &self.settled(&self.placed, &back)].concat();
            let both = [self.search(&placed, &[item], budget, false), back].concat();
            if count(&both) > count(&best) {
                best = both;
            }
        }
        if best.is_empty() {
            best = self.one_by_one(item, budget);
        }
        Extra { item, qty: count(&best), groups: order::merge(best) }
    }

    /// Single pieces on the corners of what is there, each put before the checker. The engine
    /// spreads the weight of a piece over its base and asks the goods below for that much
    /// strength on every square centimetre; a small carton on a large one fails there though
    /// the large one carries the kilograms. So nobody hears "not one more" without this.
    fn one_by_one(&self, item: u32, budget: u64) -> Vec<Group> {
        let mut load = self.load.clone();
        let mut plan = self.plan.clone();
        let faults = |load: &Load, plan: &VehiclePlan| {
            let mut v: Vec<_> = verify::check(load, plan).iter().map(|i| (i.severity, i.code)).collect();
            v.dedup();
            v
        };
        let known = faults(&load, &plan);
        if known.iter().any(|f| f.0 == Severity::Error) {
            return vec![];
        }
        let hold = self.room.hold();
        let closed = self.closed(&self.placed, stage(self.load, item));
        let ways = self.room.ways(&Carton::from(&self.load.items[item as usize]));
        let share = self.load.rules.support.clamp(0.5, 1.0);
        let mut levels: Vec<i32> = self.plan.groups.iter().map(|g| g.pos[2] + g.dim()[2]).chain([0]).collect();
        levels.sort_unstable();
        levels.dedup();
        let mut added: Vec<Group> = Vec::new();
        let mut taken: Vec<Cuboid> = self.placed.iter().map(|p| p.c).chain(closed).collect();
        let mut tries = budget;
        for z in levels {
            let below: Vec<Cuboid> = self.placed.iter().map(|p| p.c).filter(|c| z > 0 && c.b[2] == z).collect();
            // Every edge of a piece that ends here, along and across.
            let edges = |a: usize| {
                let mut v = vec![0];
                for g in self.plan.groups.iter().filter(|g| z == 0 || g.pos[2] + g.dim()[2] == z) {
                    v.extend((0..=g.n[a] as i32).map(|k| g.pos[a] + k * g.unit[a]));
                }
                v.sort_unstable();
                v.dedup();
                v
            };
            let (xs, ys) = (edges(0), edges(1));
            for (&x, &y) in xs.iter().flat_map(|x| ys.iter().map(move |y| (x, y))) {
                for &unit in &ways {
                    let c = Cuboid::at([x, y, z], unit);
                    let base = unit[0] as f64 * unit[1] as f64;
                    let rests = || below.iter().map(|b| b.footprint_overlap(&c)).sum::<i64>() as f64;
                    // A pallet goes on pallets only, and no higher than the door.
                    let stacked = z > 0 && self.load.items[item as usize].kind == Kind::Pallet;
                    let bad_stack = || {
                        let others = self.placed.iter().filter(|p| !p.pallet && p.c.b[2] == z);
                        rests() < base
                            || others.map(|p| p.c.footprint_overlap(&c)).any(|a| a > 0)
                            || self.room.door.is_some_and(|d| c.b[2] > d[1])
                    };
                    if (0..3).any(|a| c.b[a] > hold[a])
                        || taken.iter().any(|t| t.intersects(&c))
                        || (z > 0 && rests() < share * base)
                        || (stacked && bad_stack())
                    {
                        continue;
                    }
                    if tries == 0 {
                        return added;
                    }
                    tries -= 1;
                    let piece = Group { item, pos: [x, y, z], unit, n: [1; 3] };
                    load.items[item as usize].qty += 1;
                    let more = with_extras(&load, &plan, &[Extra { item, qty: 1, groups: vec![piece] }]);
                    if faults(&load, &more).iter().all(|f| known.contains(f)) {
                        plan = more;
                        added.push(piece);
                        taken.push(c);
                        break;
                    }
                    load.items[item as usize].qty -= 1;
                }
            }
        }
        added
    }

    /// Goods of any kind with the largest total volume. `kinds` are answers of
    /// [`Vacancy::of_kind`]; the best of them serves as a starting point.
    pub fn mixed(&self, kinds: &[Extra], budget: u64) -> Vec<Extra> {
        let nothing = Vec::new();
        let start = kinds.iter().map(|e| &e.groups).max_by(|a, b| self.volume(a).total_cmp(&self.volume(b))).unwrap_or(&nothing);
        let mut best = start.clone();
        for thrifty in [false, true] {
            // Saving weight only helps when it runs out.
            if thrifty && self.weight(&best) < 0.8 * self.spare_payload(&self.placed) {
                break;
            }
            for base in [&nothing, start] {
                for stages in self.stages() {
                    let mut placed = [&self.placed[..], &self.settled(&self.placed, base)].concat();
                    let mut groups = base.clone();
                    for items in stages {
                        let more = self.search(&placed, &items, budget, thrifty);
                        placed.extend(self.settled(&placed, &more));
                        groups.extend(more);
                    }
                    if self.volume(&groups) > self.volume(&best) {
                        best = groups;
                    }
                }
            }
        }
        best.sort_by_key(|g| g.item);
        best.chunk_by(|a, b| a.item == b.item)
            .map(|part| Extra { item: part[0].item, qty: count(part), groups: order::merge(part.to_vec()) })
            .collect()
    }

    /// The kinds of goods by loading stage: from the front wall to the doors, and the other
    /// way round. Whichever goes first gets the pick of the room.
    fn stages(&self) -> Vec<Vec<Vec<u32>>> {
        let mut items: Vec<u32> = (0..self.load.items.len() as u32).collect();
        items.sort_by_key(|&i| stage(self.load, i));
        let forward: Vec<Vec<u32>> = items.chunk_by(|&a, &b| stage(self.load, a) == stage(self.load, b)).map(<[u32]>::to_vec).collect();
        let backward = forward.iter().rev().cloned().collect();
        if forward.len() > 1 { vec![forward, backward] } else { vec![forward] }
    }

    fn volume(&self, groups: &[Group]) -> f64 {
        groups.iter().map(|g| self.load.items[g.item as usize].volume_m3() * g.count() as f64).sum()
    }

    fn weight(&self, groups: &[Group]) -> f64 {
        groups.iter().map(|g| self.load.items[g.item as usize].weight * g.count() as f64).sum()
    }

    fn spare_payload(&self, placed: &[Fixed]) -> f64 {
        self.room.payload - placed.iter().map(|p| p.weight).sum::<f64>()
    }

    /// New groups in their place, with what they can still carry.
    fn settled(&self, below: &[Fixed], groups: &[Group]) -> Vec<Fixed> {
        held::settle(self.load, below, groups, |i| stage(self.load, i))
    }

    /// Parts of the hold that goods of stage `s` must keep clear of.
    fn closed(&self, placed: &[Fixed], s: u8) -> Vec<Cuboid> {
        let mut v = self.room.blocked.clone();
        v.extend(held::closed(placed, self.room.hold(), s, self.load.level()));
        v
    }

    fn burden(&self, placed: &[Fixed]) -> Burden<'_> {
        let r = &self.room;
        let middle = |p: &Fixed| (p.c.a[0] + p.c.b[0] - r.gap) as f64 / 2.0;
        let fixed = placed.iter().fold([0.0; 2], |[w, m], p| [w + p.weight, m + p.weight * middle(p)]);
        Burden { payload: r.payload, limits: &r.limits, fixed, length: r.size[0], height: r.size[2], gap: r.gap }
    }

    /// Goods with a legal weight and axle loads, giving up as little volume as possible.
    fn legal(&self, placed: &[Fixed], groups: Vec<Group>) -> Vec<Group> {
        let items = &self.load.items;
        lighten(&groups, &self.burden(placed), &|i| items[i as usize].weight, &|i| items[i as usize].volume_m3())
    }

    /// Lets the engine fill the free room with goods of one stage. With `thrifty`, goods
    /// that would use up the payload before the room count for less.
    fn search(&self, placed: &[Fixed], items: &[u32], budget: u64, thrifty: bool) -> Vec<Group> {
        let hold = self.room.hold();
        let free = hold.iter().map(|&d| d as f64).product::<f64>() - placed.iter().map(|p| p.c.volume() as f64).sum::<f64>();
        let left = self.spare_payload(placed);
        let Some(&first) = items.first() else { return vec![] };
        if budget == 0 || left <= 0.0 {
            return vec![];
        }
        let s = stage(self.load, first);
        let engine_items: Vec<EngineItem> = items
            .iter()
            .map(|&i| {
                let it = &self.load.items[i as usize];
                let mut orients = self.room.ways(&Carton::from(it));
                orients.retain(|o| (0..3).all(|a| o[a] <= hold[a]));
                // Shares of the free room and of the spare payload that one piece takes.
                let own = it.volume_m3() * 1e9;
                let (room, load) = (own / free.max(1.0), it.weight / left);
                let most = if orients.is_empty() { 0.0 } else { (1.0 + 1e-9) / room.max(load).max(1e-9) };
                EngineItem {
                    count: most.min(60_000.0) as u32,
                    orients,
                    value: if thrifty && load > room { own * room / load } else { own },
                    weight: it.weight as f32,
                    top_load: it.top_load.map_or(f32::INFINITY, |t| t as f32),
                    floor_only: it.floor_only,
                    stage: 0,
                    pallet: it.kind == Kind::Pallet,
                }
            })
            .collect();
        if engine_items.iter().all(|i| i.count == 0) {
            return vec![];
        }
        let fixed = placed
            .iter()
            // Goods that leave earlier carry nothing that stays on board longer.
            .map(|p| Fixed { cap: if p.stage > s { 0.0 } else { p.cap }, ..*p })
            .collect();
        let input = EngineInput {
            size: hold,
            door: self.room.door.map(|d| d[1]),
            blocked: self.closed(placed, s),
            fixed,
            items: engine_items,
            max_weight: self.room.payload,
            support: Support::of(&self.load.rules),
            level: self.load.level(),
            growth: Growth::FrontWall,
            limits: self.room.limits.clone(),
            spare_length: 0,
        };
        let mut solver = Solver::new(input, planner::variant(0));
        // The engine may overload an axle a little in exchange for more goods, and taking
        // them off again can cost more than that. So earlier answers get a chance as well.
        let mut best = Vec::new();
        for until in [budget / 8, budget / 4, budget / 2, budget] {
            let info = solver.step(|r| r >= until);
            let mut groups = solver.best_groups();
            for g in &mut groups {
                g.item = items[g.item as usize];
            }
            let groups = self.legal(placed, groups);
            if self.volume(&groups) > self.volume(&best) {
                best = groups;
            }
            if info.finished {
                break;
            }
        }
        best
    }

    /// Fills the open floor between the load and the doors with a pattern. The engine
    /// builds such a block box by box; the pattern search knows a very good one at once.
    fn behind(&self, item: u32) -> Vec<Group> {
        let hold = self.room.hold();
        let from = self.placed.iter().map(|p| p.c.b[0]).max().unwrap_or(0);
        if from >= self.room.size[0] {
            return vec![];
        }
        let mut blocked = self.closed(&self.placed, stage(self.load, item));
        blocked.retain(|c| c.intersects(&Cuboid::new([from, 0, 0], hold)));
        for c in &mut blocked {
            c.a[0] = c.a[0].max(from) - from;
            c.b[0] -= from;
        }
        let size = [self.room.size[0] - from, self.room.size[1], self.room.size[2]];
        let room = Room { size, blocked, payload: f64::INFINITY, limits: vec![], aim: vec![], ..self.room.clone() };
        let mut groups = capacity_in(&room, &Carton::from(&self.load.items[item as usize])).layout;
        for g in &mut groups {
            g.item = item;
            g.pos[0] += from;
        }
        self.legal(&self.placed, groups)
    }
}

fn count(groups: &[Group]) -> u32 {
    groups.iter().map(|g| g.count()).sum()
}

#[cfg(test)]
mod tests {
    use super::super::check::{self, cases, check, item, loads, van};
    use super::*;
    use crate::engine::excess;
    use crate::model::{FleetEntry, IssueCode, Rules, Stop, Turn};
    use crate::planner::Planner;
    use proptest::prelude::*;

    fn planned(load: &Load, rolls: u32) -> Option<VehiclePlan> {
        let mut p = Planner::new(load.clone(), 1).ok()?;
        let mut n = 0;
        p.step(|| {
            n += 1;
            n > rolls
        });
        p.plan()?.vehicles.first().cloned()
    }

    fn load(items: Vec<crate::model::Item>, inner: [i32; 3], payload: f64) -> Load {
        let fleet = vec![FleetEntry { vehicle: van(inner, payload), count: Some(1), cost: 0.0 }];
        Load { name: String::new(), items, stops: vec![], fleet, rules: Rules { use_axles: false, ..Rules::default() } }
    }

    fn legal(load: &Load, room: &Room, groups: &[Group]) -> Result<(), String> {
        check(room, &load.items, &|i| stage(load, i), groups)
    }

    fn all(extras: &[Extra]) -> Vec<Group> {
        extras.iter().flat_map(|e| e.groups.clone()).collect()
    }

    #[test]
    fn an_empty_vehicle_takes_what_the_advisor_says() {
        let l = load(vec![item([400, 300, 250], 5.0), item([600, 400, 400], 9.0)], [4_200, 2_100, 2_200], 9_000.0);
        let empty = VehiclePlan::default();
        let room = Room::of(&l.fleet[0].vehicle, &l.rules).strict();
        for e in fill_up(&l, &empty, 100) {
            assert_eq!(e.qty, capacity_in(&room, &Carton::from(&l.items[e.item as usize])).count);
            legal(&l, &room, &e.groups).unwrap();
        }
    }

    #[test]
    fn a_small_carton_goes_on_a_large_one_that_carries_its_kilograms() {
        // 83 of 86 kg on the lowest carton, although 5 kg press harder on their small base
        // than the 8 kg that are left do on the large one.
        let mut big = item([600, 400, 300], 13.0);
        big.top_load = Some(86.0);
        big.turn = Turn::Fixed;
        let l = load(vec![big, item([400, 300, 300], 5.0)], [600, 800, 2_600], 9_000.0);
        let plan = with_extras(
            &l,
            &VehiclePlan::default(),
            &[Extra { item: 0, qty: 14, groups: vec![Group { item: 0, pos: [0; 3], unit: [600, 400, 300], n: [1, 2, 7] }] }],
        );
        let mut l = l;
        l.items[0].qty = 14;
        let more = Vacancy::new(&l, &plan).of_kind(1, 300);
        assert_eq!(more.qty, 2, "one on each pile, a second one would be too heavy");
        l.items[1].qty = 2;
        assert!(verify::check(&l, &with_extras(&l, &plan, &[more])).iter().all(|i| i.severity != Severity::Error));
    }

    #[test]
    fn a_half_full_vehicle_is_filled_to_the_doors() {
        // One wall of cartons is planned; ten more like it have room behind it.
        let mut l = load(vec![item([400, 500, 500], 5.0)], [4_400, 2_000, 2_000], 9_000.0);
        l.items[0].turn = Turn::Fixed;
        let plan = with_extras(
            &l,
            &VehiclePlan::default(),
            &[Extra { item: 0, qty: 16, groups: vec![Group { item: 0, pos: [0; 3], unit: [400, 500, 500], n: [1, 4, 4] }] }],
        );
        assert_eq!((plan.stats.pieces, plan.stats.length), (16, 400));
        let more = fill_up(&l, &plan, 50);
        assert_eq!(more.len(), 1);
        assert_eq!(more[0].qty, 160);
        let full = with_extras(&l, &plan, &more);
        assert_eq!((full.stats.pieces, full.stats.length), (176, 4_400));
        assert_eq!(fill_up(&l, &full, 50), vec![]);
        assert_eq!(fill_up_mixed(&l, &full, 50), vec![]);
    }

    #[test]
    fn goods_for_the_last_stop_never_stand_in_front_of_the_first() {
        // Two stops; the goods of the first one already stand at the doors.
        let far = crate::model::Item { stop: 1, ..item([500, 500, 500], 0.0) };
        let near = crate::model::Item { stop: 0, ..item([500, 500, 500], 0.0) };
        let mut l = load(vec![far, near], [3_000, 1_000, 1_000], 9_000.0);
        l.stops = vec![Stop { name: "1".into() }, Stop { name: "2".into() }];
        let at = |item: u32, x: i32, n: [u32; 3]| Group { item, pos: [x, 0, 0], unit: [500; 3], n };
        let plan = with_extras(&l, &VehiclePlan::default(), &[Extra { item: 1, qty: 2, groups: vec![at(1, 1_000, [1, 2, 1])] }]);
        let more = fill_up(&l, &plan, 200);
        let qty = |i: u32| more.iter().find(|e| e.item == i).map_or(0, |e| e.qty);
        // The last stop may use the room between the front wall and the planned goods, and
        // nothing on top of them or behind them.
        assert_eq!(qty(0), 2 * 2 * 2);
        assert_eq!(qty(1), 24 - 2);
        let room = Room::of(&l.fleet[0].vehicle, &l.rules);
        for e in &more {
            legal(&l, &room, &[&plan.groups[..], &e.groups].concat()).unwrap();
        }
        let mixed = fill_up_mixed(&l, &plan, 200);
        assert_eq!(check::count(&all(&mixed)), 22);
        legal(&l, &room, &[&plan.groups[..], &all(&mixed)].concat()).unwrap();
    }

    #[test]
    fn a_block_that_sticks_out_takes_only_the_room_inside() {
        // Moved by hand: half a metre through the side wall, and one beside the vehicle.
        let l = load(vec![item([500, 500, 500], 5.0)], [2_000, 1_000, 1_000], 9_000.0);
        let at = |pos: [i32; 3], n: [u32; 3]| Group { item: 0, pos, unit: [500; 3], n };
        for groups in [vec![at([0, 0, 0], [1, 3, 1])], vec![at([0, -500, 0], [1, 3, 1]), at([0, 5_000, 0], [1, 1, 1])]] {
            let more = fill_up(&l, &VehiclePlan { groups, ..VehiclePlan::default() }, 100);
            assert_eq!(more.iter().map(|e| e.qty).collect::<Vec<_>>(), [4 * 2 * 2 - 2]);
        }
    }

    #[test]
    fn a_gap_gives_no_carton_more_to_carry() {
        // Ten pieces of 5.43 kg are 54.3 kg, eleven are 59.7: a column is eleven high, not twelve.
        let weak = crate::model::Item { top_load: Some(57.9), turn: Turn::Fixed, ..item([200, 426, 180], 5.43) };
        let mut l = load(vec![weak], [205, 431, 2_880], 9_000.0);
        l.rules.gap = 5;
        assert_eq!(fill_up(&l, &VehiclePlan::default(), 100)[0].qty, 11);
    }

    #[test]
    fn a_weak_carton_stays_uncovered() {
        let weak = crate::model::Item { top_load: Some(0.0), ..item([1_000, 1_000, 500], 10.0) };
        let l = load(vec![weak, item([500, 500, 500], 10.0)], [2_000, 1_000, 2_000], 9_000.0);
        let one = Group { item: 0, pos: [0; 3], unit: [1_000, 1_000, 500], n: [1, 1, 1] };
        let plan = with_extras(&l, &VehiclePlan::default(), &[Extra { item: 0, qty: 1, groups: vec![one] }]);
        let more = fill_up(&l, &plan, 100);
        assert_eq!(more.iter().map(|e| e.qty).collect::<Vec<_>>(), [1, 2 * 2 * 4]);
    }

    /// The base of a piece grows by its gap, and so does the base of what stands on it. That
    /// makes nothing stronger.
    #[test]
    fn a_gap_makes_no_carton_stronger() {
        let extras = |weight: f64| {
            let low = crate::model::Item { top_load: Some(100.0), ..item([400, 300, 200], 10.0) };
            let mut l = load(vec![low, item([400, 300, 200], weight)], [400, 300, 400], 9_000.0);
            l.rules.gap = 20;
            let one = Group { item: 0, pos: [0; 3], unit: [420, 320, 200], n: [1, 1, 1] };
            let plan = with_extras(&l, &VehiclePlan::default(), &[Extra { item: 0, qty: 1, groups: vec![one] }]);
            fill_up(&l, &plan, 50).iter().filter(|e| e.item == 1).map(|e| e.qty).sum::<u32>()
        };
        assert_eq!((extras(100.0), extras(104.0)), (1, 0));
    }

    /// What the program itself would complain about. Where the weight ends up is left out:
    /// more heavy goods on one side are reported after they are taken, and they do fit.
    fn findings(load: &Load, plan: &VehiclePlan) -> Vec<crate::model::IssueCode> {
        use crate::model::{IssueCode, Severity};
        let balance = |c| matches!(c, IssueCode::SideBalance | IssueCode::LengthBalance);
        crate::verify::check(load, plan).into_iter().filter(|i| i.severity > Severity::Note && !balance(i.code)).map(|i| i.code).collect()
    }

    proptest! {
        #![proptest_config(cases(60))]

        /// A suggestion that is shown brings no new finding of the program's own check.
        #[test]
        fn suggestions_pass_the_check(mut l in loads()) {
            // With the rule switched off the planner overloads axles just as well.
            l.rules.use_axles = true;
            let Some(plan) = planned(&l, 25) else { return Ok(()) };
            let before = findings(&l, &plan);
            for e in fill_up(&l, &plan, 40) {
                let mut more = l.clone();
                more.items[e.item as usize].qty += e.qty;
                let full = with_extras(&more, &plan, std::slice::from_ref(&e));
                prop_assert_eq!(full.stats.pieces, plan.stats.pieces + e.qty);
                for code in findings(&more, &full) {
                    prop_assert!(before.contains(&code), "{:?} after {:?}, before {:?}", code, e, before);
                }
            }
        }

        /// Whatever was planned, the extra goods keep every rule and leave the plan as it is.
        #[test]
        fn extra_goods_are_legal(l in loads()) {
            let Some(plan) = planned(&l, 25) else { return Ok(()) };
            let room = Room::of(&l.fleet[plan.fleet as usize].vehicle, &l.rules).strict();
            let free = Room { limits: vec![], ..room.clone() };
            // Extra goods cannot mend a plan that breaks a rule already.
            prop_assume!(legal(&l, &free, &plan.groups).is_ok());
            // The planner may leave an axle slightly overloaded. Then the extra goods must not
            // make it worse.
            let over = |plan: &VehiclePlan| excess(&room.limits, plan.stats.weight, plan.stats.weight * plan.stats.cog[0], 0.0);
            let most = over(&plan);
            let singles = fill_up(&l, &plan, 40);
            let mixed = Vacancy::new(&l, &plan).mixed(&singles, 40);
            let volume = |e: &[Extra]| e.iter().map(|e| l.items[e.item as usize].volume_m3() * e.qty as f64).sum::<f64>();
            // The checker of finished plans has to agree. Extra goods are more than was ordered,
            // and it names axles even to those who do not want to hear about them.
            let mut plenty = l.clone();
            plenty.items.iter_mut().for_each(|it| it.qty = u32::MAX);
            let errors = |plan: &VehiclePlan| {
                let all = verify::check(&plenty, plan).into_iter().filter(|i| i.severity == Severity::Error);
                all.map(|i| i.code).filter(|c| l.rules.use_axles || *c != IssueCode::Axle).collect::<Vec<_>>()
            };
            let known = errors(&plan);
            let mut answers: Vec<Vec<Extra>> = singles.iter().map(|e| vec![e.clone()]).collect();
            for one in &answers {
                prop_assert!(volume(&mixed) >= volume(one) - 1e-9);
            }
            answers.push(mixed);
            for extras in &answers {
                prop_assert!(extras.iter().all(|e| e.qty > 0 && e.qty == check::count(&e.groups) && e.groups.iter().all(|g| g.item == e.item)));
                let full = with_extras(&l, &plan, extras);
                prop_assert_eq!(full.stats.pieces, plan.stats.pieces + extras.iter().map(|e| e.qty).sum::<u32>());
                let ok = legal(&l, &free, &full.groups);
                prop_assert!(ok.is_ok(), "{:?}", ok);
                prop_assert!(over(&full) <= most + 1e-6, "axles {} after {}", over(&full), most);
                let new: Vec<_> = errors(&full).into_iter().filter(|c| !known.contains(c)).collect();
                prop_assert!(new.is_empty(), "the checker finds {:?}", new);
            }
        }
    }
}
