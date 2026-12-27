//! Loose goods on pallets.
//!
//! Pallets are built before the vehicle is planned: first as many full ones of a single
//! kind as the quantity allows, then mixed ones for what is left over, stop by stop. The
//! result is a new [`Load`] in which every distinct pallet is one item, so that the
//! planner loads pallets like any other goods. [`Palletized::unpack`] turns a group of
//! pallets in a finished plan back into the goods that stand on them.
//!
//! People reach a pallet from all sides and from above. So the only order that matters is
//! from the bottom up, and that is how every build lists its goods.

use crate::advise::{Carton, Room, capacity_in};
use crate::engine::{EngineInput, EngineItem, Growth, Params, Solver, Support};
use crate::model::*;
use crate::order;
use crate::planner::held::settle;
use crate::planner::{self, Invalid, Phase, Planner};
use serde::{Deserialize, Serialize};

/// An empty pallet.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PalletType {
    pub name: String,
    /// Outer length and width, and the height of the pallet itself.
    pub size: [i32; 3],
    /// Own weight.
    pub weight: f64,
    /// Heaviest load the pallet is rated for (safe working load).
    pub rated: f64,
    /// Heaviest load on the lowest pallet of a stack, the goods on that pallet included.
    /// `None` when nobody says.
    #[serde(default)]
    pub stacked: Option<f64>,
}

impl PalletType {
    /// Pallets in common use, with the figures their makers publish (EPAL and CHEP, read in
    /// December 2026). The American GMA pallet has many makers; its figures come from a
    /// published strength analysis of one design. Wood weighs more when it is wet.
    pub fn common() -> Vec<PalletType> {
        [
            ("EPAL 1", [1200, 800, 144], 25.0, 1500.0, Some(5500.0)),
            ("EPAL 2", [1200, 1000, 162], 35.0, 1250.0, Some(4250.0)),
            ("EPAL 3", [1200, 1000, 144], 30.0, 1500.0, Some(4500.0)),
            ("EPAL 6", [800, 600, 144], 9.5, 750.0, Some(1500.0)),
            ("EPAL 7", [800, 600, 163], 9.5, 500.0, Some(1500.0)),
            ("CHEP 1200x1000", [1200, 1000, 162], 28.0, 1500.0, Some(6000.0)),
            ("CHEP 1200x800", [1200, 800, 144], 25.0, 1000.0, Some(4000.0)),
            ("CHEP 800x600", [800, 600, 166], 13.0, 400.0, Some(1600.0)),
            ("CHEP 48x40", [1219, 1016, 142], 29.0, 1270.0, Some(4535.0)),
            ("GMA 48x40", [1219, 1016, 121], 25.0, 797.0, None),
        ]
        .map(|(name, size, weight, rated, stacked)| PalletType { name: name.into(), size, weight, rated, stacked })
        .into()
    }
}

/// How the pallets are to be built.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PalletRules {
    pub pallet: PalletType,
    /// Highest total height, the pallet included.
    pub height: i32,
    /// How far goods may stick out on every side. Small ones stick out less: three quarters
    /// of the length and of the width of every piece stay on the deck.
    #[serde(default)]
    pub overhang: i32,
    /// Room kept beside every piece on the pallet.
    #[serde(default)]
    pub gap: i32,
    /// Share of its top load that a piece keeps on a pallet. Cartons that stick out or
    /// bridge the space between two deck boards carry less than on a flat floor.
    #[serde(default = "whole")]
    pub strength: f64,
    /// Most that may be put on top of a finished pallet. `None` means that pallets are not
    /// stacked at all. A pallet whose goods carry less, or whose top is not level, gets a
    /// lower limit of its own.
    #[serde(default)]
    pub stack: Option<f64>,
    /// Items to put on pallets, as indices into `Load::items`. `None` takes all goods that
    /// are not on a pallet yet.
    #[serde(default)]
    pub items: Option<Vec<u32>>,
}

fn whole() -> f64 {
    1.0
}

/// Why no pallet can be built at all.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Unusable {
    /// Size, weight or rated load of the pallet make no sense.
    Pallet,
    /// No room is left between the deck and the highest total height.
    Height,
    /// Overhang, gap, strength or the load on top make no sense.
    Rules,
    /// The goods make no sense. The planner would refuse them for the same reason.
    Goods(Invalid),
}

impl PalletRules {
    pub fn new(pallet: PalletType, height: i32) -> Self {
        Self { pallet, height, overhang: 0, gap: 0, strength: 1.0, stack: None, items: None }
    }

    fn check(&self) -> Result<(), Unusable> {
        let [l, w, h] = self.pallet.size;
        let number = |v: f64| v.is_finite() && v >= 0.0;
        let sane = [l, w].iter().all(|d| (1..100_000).contains(d))
            && (0..100_000).contains(&h)
            && number(self.pallet.weight)
            && number(self.pallet.rated)
            && self.pallet.rated > 0.0
            && self.pallet.stacked.is_none_or(number);
        if !sane {
            return Err(Unusable::Pallet);
        }
        let narrow = l.min(w);
        let sane = (0..=narrow).contains(&self.overhang)
            && (0..=narrow).contains(&self.gap)
            && (0.0..=1.0).contains(&self.strength)
            && self.stack.is_none_or(number);
        if !sane {
            return Err(Unusable::Rules);
        }
        if self.height <= h || self.height > 100_000 {
            return Err(Unusable::Height);
        }
        Ok(())
    }

    /// The room above the deck when goods stick out this far along the pallet and across it.
    fn room(&self, over: [i32; 2]) -> Room {
        let [l, w, h] = self.pallet.size;
        Room { gap: self.gap, ..Room::new([l + 2 * over[0], w + 2 * over[1], self.height - h], self.pallet.rated) }
    }

    /// The goods to put on pallets, as indices into the items of the load.
    fn asked(&self, load: &Load) -> Result<Vec<u32>, Unusable> {
        let list = match &self.items {
            Some(list) => {
                let mut list = list.clone();
                list.sort_unstable();
                list.dedup();
                list
            }
            None => (0..load.items.len() as u32).filter(|&i| load.items[i as usize].kind != Kind::Pallet).collect(),
        };
        match list.iter().find(|&&i| i as usize >= load.items.len()) {
            Some(&i) => Err(Unusable::Goods(Invalid::Item(i))),
            None => Ok(list.into_iter().filter(|&i| load.items[i as usize].qty > 0).collect()),
        }
    }
}

/// One way a pallet is built.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Build {
    /// The goods, from the bottom up. Item numbers are those of the original load.
    /// Positions are measured inside `size`, so the first layer starts at the height of
    /// the deck. As everywhere, the room of a piece includes the gap beside it.
    pub groups: Vec<Group>,
    /// That gap: [`PalletRules::gap`], which may differ from the one in the vehicle.
    pub gap: i32,
    /// Outer size of the finished pallet, with everything that sticks out.
    pub size: [i32; 3],
    /// Corner of the pallet itself inside `size`.
    pub deck: [i32; 2],
    /// Weight of the finished pallet.
    pub gross: f64,
    /// Most that may be put on top of the finished pallet. More than nothing only if enough
    /// of its top is level for another pallet. The planner takes it for level everywhere: a
    /// small carton that travels loose may end up above a hole, which the checker finds in
    /// the goods of [`Palletized::unpack`].
    pub top_load: f64,
    /// Pallets built like this.
    pub count: u32,
    /// Index into `Load::stops`.
    pub stop: u32,
}

impl Build {
    /// Pieces on one pallet.
    pub fn pieces(&self) -> u32 {
        count(&self.groups)
    }

    /// Kinds of goods on the pallet with the pieces of each, most pieces first.
    pub fn contents(&self) -> Vec<(u32, u32)> {
        let mut v: Vec<(u32, u32)> = Vec::new();
        for g in &self.groups {
            match v.iter_mut().find(|e| e.0 == g.item) {
                Some(e) => e.1 += g.count(),
                None => v.push((g.item, g.count())),
            }
        }
        v.sort_by_key(|&(i, n)| (std::cmp::Reverse(n), i));
        v
    }

    /// The goods as groups of a plan whose rules ask for `gap`, on the pallet as it was built
    /// or after a quarter turn.
    fn placed(&self, gap: i32, turned: bool) -> Vec<Group> {
        let mut out = Vec::new();
        for g in &self.groups {
            if self.gap == gap {
                out.push(*g);
                continue;
            }
            // Pieces of a group stand as far apart as their room says. With another gap every
            // column is a group of its own.
            let unit = [g.unit[0] - self.gap + gap, g.unit[1] - self.gap + gap, g.unit[2]];
            for (i, j) in (0..g.n[0] as i32).flat_map(|i| (0..g.n[1] as i32).map(move |j| (i, j))) {
                let pos = [g.pos[0] + i * g.unit[0], g.pos[1] + j * g.unit[1], g.pos[2]];
                out.push(Group { item: g.item, pos, unit, n: [1, 1, g.n[2]] });
            }
        }
        if turned {
            // The room beside the last piece is not part of the pallet.
            out.iter_mut().for_each(|g| *g = quarter_turn(g, self.size[0] + gap));
        }
        out
    }
}

/// Where an item of the new load comes from.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Origin {
    /// A finished pallet, as an index into [`Palletized::builds`].
    Build(u32),
    /// Goods that travel as they are, as an index into the items of the original load.
    Item(u32),
}

/// Goods on pallets, ready to be planned.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Palletized {
    /// The different pallets, stop by stop: full ones of a single kind, then mixed ones.
    pub builds: Vec<Build>,
    /// Goods that were to go on a pallet and fit on none. They are in `load` as they were.
    pub left: Vec<Leftover>,
    /// The load to plan: finished pallets, then the goods that are not on one.
    pub load: Load,
    /// Origin of every item of `load`.
    pub origin: Vec<Origin>,
}

impl Palletized {
    pub fn pallets(&self) -> u32 {
        self.builds.iter().map(|b| b.count).sum()
    }

    /// The goods behind groups of a plan made for `load`: item numbers of the original load,
    /// positions in the vehicle, and the gap of `load` in the room of every piece, so that the
    /// result reads like any other plan. Goods that are not on a pallet come back unchanged.
    /// What a carton carries depends on the gap around it, so judge that on the pallet and not
    /// here if the two gaps differ.
    pub fn unpack(&self, groups: &[Group]) -> Vec<Group> {
        let gap = self.load.rules.gap.max(0);
        let mut out = Vec::new();
        for g in groups {
            match self.origin[g.item as usize] {
                Origin::Item(item) => out.push(Group { item, ..*g }),
                Origin::Build(b) => {
                    let build = &self.builds[b as usize];
                    let goods = build.placed(gap, g.unit[0] - gap != build.size[0]);
                    for at in g.pieces() {
                        out.extend(goods.iter().map(|k| Group { pos: [at[0] + k.pos[0], at[1] + k.pos[1], at[2] + k.pos[2]], ..*k }));
                    }
                }
            }
        }
        out
    }
}

/// A group in a room of length `len` after the room was turned by 90 degrees.
fn quarter_turn(g: &Group, len: i32) -> Group {
    Group {
        item: g.item,
        pos: [g.pos[1], len - g.pos[0] - g.dim()[0], g.pos[2]],
        unit: [g.unit[1], g.unit[0], g.unit[2]],
        n: [g.n[1], g.n[0], g.n[2]],
    }
}

/// Puts goods of a load on pallets. Whatever fits no pallet, and goods that nobody asked
/// for, travel as they are.
///
/// `budget` is the number of tries of the packing engine for every mixed pallet. Two thousand
/// take about a tenth of a second for an ordinary load, and need one mixed pallet in seventy
/// less than a hundred do.
pub fn palletize(load: &Load, rules: &PalletRules, budget: u64) -> Result<Palletized, Unusable> {
    rules.check()?;
    let asked = rules.asked(load)?;
    let last = load.stops.len().max(1) as u32 - 1;
    let stop = |i: u32| load.items[i as usize].stop.min(last);
    // The load with every piece as strong as it is on a pallet.
    let mut weak = load.clone();
    for it in &mut weak.items {
        it.top_load = it.top_load.map(|t| t * rules.strength);
    }
    let some = asked.iter().map(|&i| weak.items[i as usize].clone()).collect();
    match Planner::new(as_load(&rules.room([0; 2]), some), 0) {
        Err(Invalid::Item(k)) => return Err(Unusable::Goods(Invalid::Item(asked[k as usize]))),
        Err(e) if e != Invalid::NoItems => return Err(Unusable::Goods(e)),
        _ => {}
    }

    let mut builds: Vec<Build> = Vec::new();
    let mut left: Vec<Leftover> = Vec::new();
    let mut rest: Vec<(u32, u32)> = Vec::new();
    for &i in &asked {
        let it = &weak.items[i as usize];
        let deck = Deck::new(rules, [it]);
        if let Some(reason) = deck.refuses(it) {
            left.push(Leftover { item: i, qty: it.qty, reason });
            continue;
        }
        let mut full = deck.full(it);
        full.iter_mut().for_each(|g| g.item = i);
        let times = it.qty.checked_div(count(&full)).unwrap_or(0);
        if times > 0 {
            builds.push(finish(&weak, rules, full.clone(), times, stop(i)));
        }
        let more = it.qty - times * count(&full);
        if more > 0 {
            rest.push((i, more));
        }
    }
    // Goods for different stops never share a pallet.
    rest.sort_by_key(|&(i, _)| (stop(i), i));
    for goods in rest.chunk_by(|a, b| stop(a.0) == stop(b.0)) {
        let mut todo = goods.to_vec();
        while !todo.is_empty() {
            let mut deck = Deck::new(rules, todo.iter().map(|g| &weak.items[g.0 as usize]));
            // Next to small goods nothing sticks out far. What fits on the deck only if it
            // sticks out gets pallets without them, or without anything else.
            let stays = |g: &(u32, u32)| deck.refuses(&weak.items[g.0 as usize]).is_none();
            let (mut now, mut later) = todo.into_iter().partition::<Vec<_>, _>(stays);
            if now.is_empty() {
                now.push(later.remove(0));
                deck = Deck::new(rules, [&weak.items[now[0].0 as usize]]);
            }
            let (pallets, over) = deck.mixed(&weak, &now, budget);
            left.extend(over);
            for groups in pallets {
                let b = finish(&weak, rules, groups, 1, stop(goods[0].0));
                match builds.iter_mut().find(|o| o.stop == b.stop && o.groups == b.groups) {
                    Some(o) => o.count += 1,
                    None => builds.push(b),
                }
            }
            todo = later;
        }
    }
    builds.sort_by_key(|b| b.stop);
    left.sort_by_key(|l| l.item);

    let mut out = Palletized { builds, left, load: Load { items: vec![], ..load.clone() }, origin: vec![] };
    let mut number = 0;
    for (k, b) in out.builds.iter().enumerate() {
        out.load.items.push(as_item(load, rules, b, &mut number));
        out.origin.push(Origin::Build(k as u32));
    }
    for (i, it) in load.items.iter().enumerate() {
        let i = i as u32;
        let qty = match out.left.iter().filter(|l| l.item == i).map(|l| l.qty).sum() {
            0 if asked.binary_search(&i).is_ok() => continue,
            0 => it.qty,
            n => n,
        };
        out.load.items.push(Item { qty, ..it.clone() });
        out.origin.push(Origin::Item(i));
    }
    Ok(out)
}

fn count(groups: &[Group]) -> u32 {
    groups.iter().map(|g| g.count()).sum()
}

fn top(groups: &[Group]) -> i32 {
    groups.iter().map(|g| g.pos[2] + g.dim()[2]).max().unwrap_or(0)
}

/// Goods for a fleet of the room above the deck.
fn as_load(room: &Room, items: Vec<Item>) -> Load {
    let vehicle = Vehicle {
        id: String::new(),
        name: String::new(),
        kind: VehicleKind::Rigid,
        inner: room.size,
        door: None,
        payload: room.payload,
        tare: 0.0,
        blocked: vec![],
        axles: Axles::None,
        body: Body::default(),
    };
    Load {
        name: String::new(),
        items,
        stops: vec![],
        fleet: vec![FleetEntry { vehicle, count: None, cost: 1.0 }],
        rules: Rules { gap: room.gap, ..Rules::default() },
    }
}

fn fits(it: &Item, room: &Room) -> impl Iterator<Item = [i32; 3]> {
    let size = room.size;
    it.orientations().into_iter().filter(move |o| (0..3).all(|k| o[k] <= size[k]))
}

/// How the engine searches. A pallet is small: four times as many blocks to choose from take
/// twice the time and save no pallet.
fn settings() -> Params {
    Params { max_blocks: 1_000, ..planner::variant(0) }
}

/// Tries of the engine for every height at which the goods of a pallet may still fit. Ten
/// times as many make the pallets a few millimetres lower.
const LOWERING: u64 = 100;

/// The room above the deck of a pallet.
struct Deck {
    room: Room,
}

impl Deck {
    /// Room for these goods. A piece whose middle is not above the deck falls off, so no
    /// piece may stick out by more than a quarter of its own length or width.
    fn new<'a>(rules: &PalletRules, goods: impl IntoIterator<Item = &'a Item>) -> Self {
        let widest = rules.room([rules.overhang; 2]);
        let mut over = [rules.overhang; 2];
        for o in goods.into_iter().flat_map(|it| fits(it, &widest)) {
            over = [over[0].min(o[0] / 4), over[1].min(o[1] / 4)];
        }
        Self { room: rules.room(over) }
    }

    /// Why not even one piece goes on a pallet.
    fn refuses(&self, it: &Item) -> Option<LeftReason> {
        if fits(it, &self.room).next().is_none() {
            Some(LeftReason::TooBig)
        } else if it.weight > self.room.payload {
            Some(LeftReason::TooHeavy)
        } else {
            None
        }
    }

    /// Most pieces of one kind on one pallet, in a regular pattern. The engine hardly ever
    /// finds room for one piece more, and then only in a build that nobody wants to repeat.
    fn full(&self, it: &Item) -> Vec<Group> {
        capacity_in(&self.room, &Carton::from(it)).layout
    }

    /// Lets the engine load `goods` into the lowest `height` of the room, as far as they fit.
    fn pack(&self, goods: &[Item], qty: &[u32], height: i32) -> Vec<Group> {
        let gap = self.room.gap;
        let size = [self.room.size[0] + gap, self.room.size[1] + gap, height];
        let items: Vec<EngineItem> = goods
            .iter()
            .zip(qty)
            .map(|(it, &qty)| {
                let mut orients = it.orientations();
                orients.iter_mut().for_each(|o| (o[0], o[1]) = (o[0] + gap, o[1] + gap));
                orients.retain(|o| (0..3).all(|k| o[k] <= size[k]));
                EngineItem {
                    count: if orients.is_empty() { 0 } else { qty },
                    orients,
                    value: it.volume_m3(),
                    weight: it.weight as f32,
                    top_load: it.top_load.map_or(f32::INFINITY, |t| t as f32),
                    floor_only: it.floor_only,
                    stage: 0,
                    pallet: it.kind == Kind::Pallet,
                }
            })
            .collect();
        if items.iter().all(|i| i.count == 0) {
            return vec![];
        }
        let input = EngineInput {
            size,
            door: None,
            blocked: vec![],
            fixed: vec![],
            items,
            max_weight: self.room.payload,
            support: Support::Full,
            level: 0,
            growth: Growth::Corners,
            limits: vec![],
            spare_length: 0,
        };
        let mut solver = Solver::new(input, settings());
        solver.step(|r| r >= LOWERING);
        solver.best_groups()
    }

    /// As few pallets as possible for goods of one stop, and what found no place.
    fn mixed(&self, load: &Load, goods: &[(u32, u32)], budget: u64) -> (Vec<Vec<Group>>, Vec<Leftover>) {
        let items: Vec<Item> = goods.iter().map(|&(i, qty)| Item { qty, ..load.items[i as usize].clone() }).collect();
        let volume: f64 = items.iter().map(|it| it.volume_m3() * it.qty as f64).sum();
        let weight: f64 = items.iter().map(|it| it.weight * it.qty as f64).sum();
        // No plan can do with fewer pallets than volume and weight ask for.
        let room = self.room.size.iter().map(|&d| d as f64 / 1e3).product::<f64>();
        let need = (volume / room).max(weight / self.room.payload);
        let least = (need - 1e-9).ceil();
        let mut p = Planner::with_params(as_load(&self.room, items.clone()), 0, settings()).expect("checked before");
        let mut tries = 0u64;
        loop {
            // The planner asks more than once on its way out, so the answer has to stay yes.
            let pause = tries + 8;
            let phase = p.step(|| {
                tries += 1;
                tries >= pause
            });
            let done = p.plan().is_some_and(|b| {
                let n = b.vehicles.len() as u64;
                n as f64 <= least || tries >= budget.saturating_mul(n)
            });
            if done || phase.phase == Phase::Done {
                break;
            }
        }
        let plan = p.plan().cloned().unwrap_or_default();
        let real = |i: u32| goods[i as usize].0;
        let pallets = plan.vehicles.into_iter().map(|v| {
            let mut groups = self.lowered(&items, v.groups);
            groups.iter_mut().for_each(|g| g.item = real(g.item));
            groups
        });
        (pallets.collect(), plan.left.iter().map(|l| Leftover { item: real(l.item), ..*l }).collect())
    }

    /// The same goods in fewer layers, if they do not need the whole height. A low pallet is
    /// steadier than a tower at one end of the deck.
    fn lowered(&self, items: &[Item], groups: Vec<Group>) -> Vec<Group> {
        let mut qty = vec![0; items.len()];
        for g in &groups {
            qty[g.item as usize] += g.count();
        }
        let on_board = || items.iter().zip(&qty).filter(|(_, q)| **q > 0);
        let volume: f64 = on_board().map(|(it, &q)| it.size.iter().map(|&d| d as f64).product::<f64>() * q as f64).sum();
        let flat = |it: &Item| it.orientations().iter().map(|o| o[2]).min().unwrap_or(0);
        let floor = self.room.size[0] as f64 * self.room.size[1] as f64;
        let mut low = on_board().map(|(it, _)| flat(it)).max().unwrap_or(0).max((volume / floor).ceil() as i32);
        let mut best = groups;
        // Six halvings come within a few centimetres.
        for _ in 0..6 {
            if low >= top(&best) {
                break;
            }
            let height = low + (top(&best) - low) / 2;
            let g = self.pack(items, &qty, height);
            if count(&g) == count(&best) {
                best = g;
            } else {
                low = height + 1;
            }
        }
        best
    }
}

/// Least share of every quarter of a pallet's top that has to be level before another
/// pallet may stand on it. A hole the size of one carton in a corner is too much.
const LEVEL: f64 = 2.0 / 3.0;

/// Puts the goods in the middle of the deck and works out what the pallet weighs, how large
/// it is and what it can carry. `weak` holds the goods as strong as they are on a pallet.
fn finish(weak: &Load, rules: &PalletRules, groups: Vec<Group>, count: u32, stop: u32) -> Build {
    let [len, wide, high] = rules.pallet.size;
    let mut groups = order::merge(groups);
    groups.sort_by_key(|g| (g.pos[2], g.pos[0], g.pos[1]));
    let mut deck = [0; 2];
    let mut size = [0, 0, high + top(&groups)];
    for (k, own) in [len, wide].into_iter().enumerate() {
        let from = groups.iter().map(|g| g.pos[k]).min().unwrap_or(0);
        let to = groups.iter().map(|g| g.pos[k] + g.dim()[k] - rules.gap).max().unwrap_or(0);
        size[k] = own.max(to - from);
        deck[k] = (size[k] - own) / 2;
        let shift = (size[k] - (to - from)) / 2 - from;
        groups.iter_mut().for_each(|g| g.pos[k] += shift);
    }
    groups.iter_mut().for_each(|g| g.pos[2] += high);
    let goods: f64 = groups.iter().map(|g| weak.items[g.item as usize].weight * g.count() as f64).sum();
    let limit = rules.stack.unwrap_or(0.0).min(rules.pallet.stacked.map_or(f64::INFINITY, |s| (s - goods).max(0.0)));
    // Whole tenths of a kilogram, rounded down, but not for the last digit of a sum.
    let top_load = (limit.min(carries(weak, rules, &groups, size, deck)) * 10.0 + 1e-3).floor() / 10.0;
    Build { groups, gap: rules.gap, size, deck, gross: rules.pallet.weight + goods, top_load, count, stop }
}

/// What the goods on a pallet can carry on top of them, spread evenly by another pallet of
/// the same kind.
fn carries(weak: &Load, rules: &PalletRules, groups: &[Group], size: [i32; 3], deck: [i32; 2]) -> f64 {
    let weakest =
        settle(weak, &[], groups, |_| 0).iter().filter(|f| f.c.b[2] == size[2]).map(|f| f.cap as f64).fold(f64::INFINITY, f64::min);
    // The level part of every quarter of the deck.
    let half = [rules.pallet.size[0] as f64 / 2.0, rules.pallet.size[1] as f64 / 2.0];
    let mut level = [0.0; 4];
    for g in groups.iter().filter(|g| g.pos[2] + g.dim()[2] == size[2]) {
        for at in g.pieces().filter(|at| at[2] + g.unit[2] == size[2]) {
            for (q, area) in level.iter_mut().enumerate() {
                let shared = |k: usize| {
                    let from = deck[k] as f64 + if q >> k & 1 == 1 { half[k] } else { 0.0 };
                    let end = (at[k] + g.unit[k] - rules.gap) as f64;
                    (end.min(from + half[k]) - (at[k] as f64).max(from)).max(0.0)
                };
                *area += shared(0) * shared(1);
            }
        }
    }
    let share = level.into_iter().fold(f64::INFINITY, f64::min) / (half[0] * half[1]);
    if share < LEVEL { 0.0 } else { weakest * share * 4.0 * half[0] * half[1] }
}

/// Kinds of goods in the name of a mixed pallet. A longer name is cut off everywhere anyway.
const NAMED: usize = 3;

/// A finished pallet as goods for the planner. `number` counts the pallets and skips those
/// the load has already.
fn as_item(load: &Load, rules: &PalletRules, b: &Build, number: &mut u32) -> Item {
    let id = loop {
        *number += 1;
        let id = format!("P{number}");
        if load.items.iter().all(|it| it.id != id) {
            break id;
        }
    };
    let contents = b.contents();
    let goods = |i: u32| &load.items[i as usize];
    let title = |it: &Item| if it.name.trim().is_empty() { it.size.map(|d| d.to_string()).join(" × ") } else { it.name.clone() };
    let mut names: Vec<String> = contents.iter().take(NAMED).map(|&(i, n)| format!("{n} × {}", title(goods(i)))).collect();
    if contents.len() > NAMED {
        names.push("…".into());
    }
    // Goods that have to lie along the vehicle keep their pallet from being turned.
    let fixed = contents.iter().any(|&(i, _)| goods(i).turn == Turn::Fixed);
    let floor = contents.iter().any(|&(i, _)| goods(i).floor_only);
    Item {
        name: format!("{id}: {}", names.join(" + ")),
        id,
        size: b.size,
        weight: b.gross,
        qty: b.count,
        turn: if fixed { Turn::Fixed } else { Turn::Upright },
        top_load: Some(b.top_load),
        floor_only: floor || rules.stack.is_none(),
        stop: b.stop,
        kind: Kind::Pallet,
    }
}
