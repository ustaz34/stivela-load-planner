//! Independent check of a finished plan.
//!
//! Nothing here is shared with the packing engine, on purpose: a mistake over there must
//! not be able to hide behind the same mistake over here. The check trusts the order, the
//! vehicle and the position of every single piece, and nothing else.
//!
//! Terms
//! * The *body* of a piece is the piece itself. Its *room* is the body plus [`Rules::gap`](crate::model::Rules::gap)
//!   behind its length and beside its width, which is how the planner hands out space.
//! * A piece *rests* on another when it begins at the height where the other one ends, or
//!   up to [`Load::level`] above it, and their rooms share ground. Counting rooms instead
//!   of bodies keeps the gaps inside a layer from looking like missing support.
//! * A piece stands *in front of* another when it is between that one and the doors.
//!
//! What cannot be done, breaks goods or is against the law is an error. What a careful
//! loader would avoid is a warning. Notes only inform.

use crate::model::{
    AxleGroup, AxleLoad, Axles, Group, Issue, IssueCode, Item, Kind, LeftReason, Load, Plan, Severity, Stats, Turn, Vehicle, VehicleKind,
    VehiclePlan,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

/// Relative tolerance on weights. The engine adds them up in single precision, and nobody
/// weighs a truck to the last gram.
const WEIGHT_SLACK: f64 = 1e-5;
/// Relative tolerance on what a piece carries: ten grams on a hundred kilograms.
const CRUSH_SLACK: f64 = 1e-4;

/// Lightest load with a balance (kg). Where the centre of gravity of less than a gram lies
/// is of no interest to anyone.
const LIGHTEST: f64 = 1e-3;

/// Share of the inside width the centre of gravity may be off the middle.
const SIDE_SHARE: f64 = 0.05;
/// The same along a container, on a chassis or not. Beyond the first a crane or a chassis has
/// to be told (CTU Code), beyond the second the container is not safe to lift.
const LENGTH_SHARE: [f64; 2] = [0.05, 0.10];

/// Least share of the laden weight on the steering axle, below which the front wheels lose
/// their grip: single vehicles, tractors with a semi-trailer. European law names no
/// figure; these are rules of thumb.
const LEAST_STEERED: [f64; 2] = [0.20, 0.11];

/// Most pieces a vehicle plan may have. A larger one is refused as a whole, because half a
/// check would look like a clean one.
const MOST_PIECES: u64 = 500_000;
/// Most touching or overlapping pairs looked at. Real loads stay far below; a file with
/// everything in one spot does not, and is wrong long before this many.
const MOST_PAIRS: usize = 2_000_000;
/// Coordinates are cut off here (268 km), so that sums of them always fit an `i32`.
const FAR: i64 = 1 << 28;

// ------------------------------------------------------------------ one vehicle

/// Everything that is wrong with one loaded vehicle, worst first.
///
/// [`Issue::groups`] names the group at fault first and then the groups involved, for
/// instance the one that cannot be unloaded followed by those that stand in its way.
/// `value` and `limit` depend on the code:
///
/// | code | value | limit |
/// |---|---|---|
/// | `Outside`, `Overlap`, `Blocked` | mm too far | 0 |
/// | `Overlap` as a warning | mm between two pieces | the gap asked for |
/// | `TooMany` | pieces planned | pieces ordered |
/// | `Orientation` | 0 | 0 |
/// | `Door` | mm needed | mm there are |
/// | `Support` | smallest supported fraction | fraction asked for |
/// | `Crushed` | most kg on top of one piece | kg it carries |
/// | `Floor` | mm above the floor | 0 |
/// | `PalletBase` | largest share of a base on goods that are no pallet | 0 |
/// | `StackDoor` | mm from the floor to the top of the stack | mm of the door |
/// | `StopOrder`, `LoadOrder` | pieces that cannot move | 0 |
/// | `Weight`, `Axle`, `AxleLight` | kg | kg |
/// | `SideBalance`, `LengthBalance` | mm off the middle | mm |
pub fn check(load: &Load, plan: &VehiclePlan) -> Vec<Issue> {
    check_after(load, plan, &[])
}

/// The same with `before[item]` pieces already on other vehicles.
fn check_after(load: &Load, plan: &VehiclePlan, before: &[u64]) -> Vec<Issue> {
    let everything = || (0..plan.groups.len() as u32).collect::<Vec<_>>();
    let Some(entry) = load.fleet.get(plan.fleet as usize) else {
        // No such vehicle, so there is no hold the goods could be inside of.
        return vec![issue(IssueCode::Outside, Severity::Error, everything(), 0.0, 0.0)];
    };
    let v = &entry.vehicle;
    let total = plan.groups.iter().map(count).fold(0, u64::saturating_add);
    if total > MOST_PIECES {
        return vec![issue(IssueCode::TooMany, Severity::Error, everything(), total as f64, MOST_PIECES as f64)];
    }
    let mut out = Vec::new();
    too_many(load, plan, before, &mut out);
    let limits = Limits::of(load);
    let goods: Vec<Goods> = plan.groups.iter().map(|g| Goods::of(load, g, limits.gap)).collect();
    let pieces = expand(&plan.groups, &goods);
    if !pieces.is_empty() {
        alone(v, &pieces, &goods, limits, &mut out);
        let pile = Pile::build(&pieces, &goods, limits);
        pile.clashes(&mut out);
        pile.support(&mut out);
        pile.pallets(v.door.map(|d| d[1]), &mut out);
        pile.crushed(&mut out);
        order(load.rules.keep_order, &pieces, &pile, &mut out);
        let m = Mass::of(&pieces, &goods);
        weight(v, &m, &mut out);
        balance(v, &m, &mut out);
    }
    worst_first(&mut out);
    out
}

fn worst_first(issues: &mut [Issue]) {
    issues.sort_by(|a, b| b.severity.cmp(&a.severity).then(a.code.cmp(&b.code)).then_with(|| a.groups.cmp(&b.groups)));
}

/// What is wrong with a vehicle that was started by hand, apart from what is wrong with the
/// goods in `by_hand` alone. These were put there by a person, who has been told and may
/// have had a reason.
///
/// Everything is looked at piece by piece. An issue is left out when it is only about pieces
/// in `by_hand` and no worse than without the other goods.
pub fn check_added(load: &Load, plan: &VehiclePlan, by_hand: &[Group]) -> Vec<Issue> {
    if plan.groups.iter().chain(by_hand).map(count).fold(0, u64::saturating_add) > MOST_PIECES {
        return check(load, plan);
    }
    let place = |p: &Group| (p.item, p.pos, p.unit);
    let mut unmet: HashMap<_, u32> = HashMap::new();
    by_hand.iter().flat_map(singles).for_each(|p| *unmet.entry(place(&p)).or_default() += 1);
    // For every piece on board the group it belongs to, and its number among those loaded
    // by hand if it is one of them.
    let (mut all, mut of, mut own, mut alone) = (vec![], vec![], vec![], vec![]);
    for (p, group) in plan.groups.iter().zip(0u32..).flat_map(|(g, i)| singles(g).map(move |p| (p, i))) {
        let mine = unmet.get_mut(&place(&p)).filter(|n| **n > 0);
        own.push(mine.map(|n| {
            *n -= 1;
            alone.push(p);
            alone.len() as u32 - 1
        }));
        all.push(p);
        of.push(group);
    }
    let judge = |groups| check(load, &VehiclePlan { fleet: plan.fleet, groups, stats: Stats::default() });
    let mut known: HashMap<_, Vec<Issue>> = HashMap::new();
    for k in judge(alone) {
        known.entry((k.code, k.axle, k.groups.first().copied())).or_default().push(k);
    }
    let is_known = |i: &Issue| {
        // What weighs nothing may lie on goods that carry too much. In all other cases an
        // issue that names a piece of the planner is a new one.
        let named = if i.code == IssueCode::Crushed { &i.groups[..1] } else { &i.groups };
        let Some(named) = named.iter().map(|&p| own[p as usize]).collect::<Option<Vec<u32>>>() else { return false };
        let same = known.get(&(i.code, i.axle, named.first().copied()));
        same.is_some_and(|all| all.iter().any(|k| !is_worse(i, k) && named.iter().all(|p| k.groups.contains(p))))
    };
    let mut out = judge(all);
    out.retain(|i| !is_known(i));
    for i in &mut out {
        let mut groups: Vec<u32> = Vec::new();
        for p in &i.groups {
            let group = of[*p as usize];
            if !groups.contains(&group) {
                groups.push(group);
            }
        }
        i.groups = groups;
    }
    worst_first(&mut out);
    out.dedup_by(|b, a| {
        let same = (a.code, a.severity, a.axle, &a.groups) == (b.code, b.severity, b.axle, &b.groups);
        if same && matches!(a.code, IssueCode::StopOrder | IssueCode::LoadOrder) {
            a.value += b.value;
        } else if same && is_worse(b, a) {
            a.value = b.value;
        }
        same
    });
    out
}

/// Kilograms on top of the piece of every group that carries the most, by the measure of
/// [`check`]. Nothing for groups that are too large to be looked at.
pub fn on_top(load: &Load, groups: &[Group]) -> Vec<f64> {
    let mut worst = vec![0.0f64; groups.len()];
    if (1..=MOST_PIECES).contains(&groups.iter().map(count).fold(0, u64::saturating_add)) {
        let limits = Limits::of(load);
        let goods: Vec<Goods> = groups.iter().map(|g| Goods::of(load, g, limits.gap)).collect();
        let pieces = expand(groups, &goods);
        let pile = Pile::build(&pieces, &goods, limits);
        for (s, kg) in pile.slabs.iter().zip(pile.burden()) {
            let w = &mut worst[s.group as usize];
            *w = w.max(kg);
        }
    }
    worst
}

/// Whether `a` is a worse case of the same thing than `b`.
fn is_worse(a: &Issue, b: &Issue) -> bool {
    let slack = b.value.abs() * WEIGHT_SLACK;
    match a.code {
        IssueCode::Support | IssueCode::AxleLight => a.value < b.value - slack,
        _ => a.value > b.value + slack,
    }
}

/// The pieces of a group as groups of their own, in an order in which they can be loaded.
fn singles(g: &Group) -> impl Iterator<Item = Group> + use<> {
    let g = *g;
    let at = move |k: usize, i: u32| near(g.pos[k] as i64 + i as i64 * g.unit[k] as i64);
    let row = move |x: u32, y: u32| (0..g.n[2]).map(move |z| Group { pos: [at(0, x), at(1, y), at(2, z)], n: [1; 3], ..g });
    (0..g.n[0]).flat_map(move |x| (0..g.n[1]).flat_map(move |y| row(x, y)))
}

fn issue(code: IssueCode, severity: Severity, groups: Vec<u32>, value: f64, limit: f64) -> Issue {
    Issue { code, severity, groups, value, limit, axle: None }
}

/// The tolerances the user can move, in one place because the engine has to respect the
/// same ones.
#[derive(Clone, Copy)]
struct Limits {
    gap: i32,
    /// Fraction of its base that every piece has to rest on.
    support: f64,
    /// Difference in height that still counts as level.
    level: i32,
}

impl Limits {
    fn of(load: &Load) -> Self {
        let r = &load.rules;
        Self {
            gap: r.gap.clamp(0, 1_000_000),
            // Written so that a value that is no number asks for everything.
            support: if r.support < 1.0 { r.support.max(0.0) } else { 1.0 },
            level: load.level(),
        }
    }
}

// ------------------------------------------------------------------ from groups to pieces

/// What the checks need to know about the pieces of one group.
struct Goods {
    body: [i32; 3],
    may_lie: bool,
    may_turn: bool,
    floor_only: bool,
    /// Goods on a pallet, moved by forklift.
    pallet: bool,
    stop: u32,
    weight: f64,
    top_load: f64,
}

impl Goods {
    fn of(load: &Load, g: &Group, gap: i32) -> Self {
        // A piece without a length, width or height is not the piece that was ordered.
        let whole = g.unit.iter().all(|&u| u > 0);
        let unit = g.unit.map(|u| near(u as i64).max(1));
        let Some(it) = load.items.get(g.item as usize) else {
            // Nobody ordered this. It is reported as too many and still takes up room.
            let (may_lie, may_turn, floor_only, pallet) = (true, true, false, false);
            return Self { body: unit, may_lie, may_turn, floor_only, pallet, stop: 0, weight: 0.0, top_load: f64::INFINITY };
        };
        let (body, may_lie) = lie(it, unit, gap);
        Self {
            body,
            may_lie: may_lie && whole,
            may_turn: it.turn != Turn::Fixed,
            floor_only: it.floor_only,
            pallet: it.kind == Kind::Pallet,
            stop: it.stop.min(load.stops.len().max(1) as u32 - 1),
            weight: it.weight,
            top_load: it.top_load.unwrap_or(f64::INFINITY),
        }
    }
}

/// How a piece lies in a group whose pieces take up `unit` each, and whether it may.
fn lie(it: &Item, unit: [i32; 3], gap: i32) -> ([i32; 3], bool) {
    let sorted = |mut d: [i32; 3]| {
        d.sort_unstable();
        d
    };
    let own = sorted(it.size);
    let bare = [(unit[0] - gap).max(1), (unit[1] - gap).max(1), unit[2]];
    let body = if sorted(bare) == own {
        bare
    } else if sorted(unit) == own {
        // Planned without the gap that is asked for now. That shows up as pieces standing
        // too close, not as pieces of the wrong size.
        unit
    } else {
        return (bare, false);
    };
    let allowed = match it.turn {
        Turn::Any => true,
        Turn::Upright => body[2] == it.size[2],
        Turn::Fixed => body == it.size,
    };
    (body, allowed)
}

/// Number of pieces in a group. Plans may come from outside, so the product may be absurd.
fn count(g: &Group) -> u64 {
    g.n.iter().fold(1, |a, &n| a.saturating_mul(n as u64))
}

fn near(v: i64) -> i32 {
    v.clamp(-FAR, FAR) as i32
}

struct Piece {
    a: [i32; 3],
    b: [i32; 3],
    /// Doubles as the place in the loading order.
    group: u32,
    stop: u32,
}

/// Single pieces, group by group.
fn expand(groups: &[Group], goods: &[Goods]) -> Vec<Piece> {
    let mut out = Vec::with_capacity(groups.iter().map(count).sum::<u64>() as usize);
    for (group, (g, k)) in groups.iter().zip(goods).enumerate() {
        // Where the `i`-th piece along an axis begins and ends.
        let span = |axis: usize, i: u32| {
            let a = g.pos[axis] as i64 + i as i64 * g.unit[axis] as i64;
            (near(a), near(a + k.body[axis] as i64))
        };
        for x in 0..g.n[0] {
            let (x0, x1) = span(0, x);
            for y in 0..g.n[1] {
                let (y0, y1) = span(1, y);
                for z in 0..g.n[2] {
                    let (z0, z1) = span(2, z);
                    out.push(Piece { a: [x0, y0, z0], b: [x1, y1, z1], group: group as u32, stop: k.stop });
                }
            }
        }
    }
    out
}

// ------------------------------------------------------------------ piece by piece

fn too_many(load: &Load, plan: &VehiclePlan, before: &[u64], out: &mut Vec<Issue>) {
    let mut by_item: Vec<(u32, u32)> = plan.groups.iter().zip(0..).map(|(g, i)| (g.item, i)).collect();
    by_item.sort_unstable();
    for same in by_item.chunk_by(|a, b| a.0 == b.0) {
        let item = same[0].0 as usize;
        let here = same.iter().map(|k| count(&plan.groups[k.1 as usize])).fold(0, u64::saturating_add);
        let planned = here.saturating_add(before.get(item).copied().unwrap_or(0));
        let ordered = load.items.get(item).map_or(0, |it| it.qty as u64);
        if here > 0 && planned > ordered {
            let groups = same.iter().map(|k| k.1).collect();
            out.push(issue(IssueCode::TooMany, Severity::Error, groups, planned as f64, ordered as f64));
        }
    }
}

/// How far two boxes reach into each other: the shortest push that parts them. Zero when
/// they touch, negative when there is air between them.
fn depth(p: (&[i32; 3], &[i32; 3]), q: (&[i32; 3], &[i32; 3])) -> i32 {
    (0..3).map(|k| (p.1[k] - q.0[k]).min(q.1[k] - p.0[k])).min().unwrap_or(0)
}

/// Checks for which the other goods do not matter.
fn alone(v: &Vehicle, pieces: &[Piece], goods: &[Goods], limits: Limits, out: &mut Vec<Issue>) {
    let inner = v.inner.map(|d| near(d as i64));
    let blocked: Vec<([i32; 3], [i32; 3])> = v
        .blocked
        .iter()
        .map(|b| ([0, 1, 2].map(|k| near(b[k] as i64)), [0, 1, 2].map(|k| near(b[k] as i64 + b[k + 3] as i64))))
        .filter(|(a, b)| (0..3).all(|k| a[k] < b[k]))
        .collect();
    for same in pieces.chunk_by(|a, b| a.group == b.group) {
        let group = same[0].group;
        let k = &goods[group as usize];
        let mut fault = |code, value: i32, limit: i32| {
            out.push(issue(code, Severity::Error, vec![group], value as f64, limit as f64));
        };
        if !k.may_lie {
            fault(IssueCode::Orientation, 0, 0);
        }
        if let Some((needed, there)) = door(v, k.body, k.may_turn) {
            fault(IssueCode::Door, needed, there);
        }
        let beyond = |p: &Piece| (0..3).map(|a| (-p.a[a]).max(p.b[a] - inner[a])).max().unwrap_or(0);
        let worst = same.iter().map(beyond).max().unwrap_or(0);
        if worst > 0 {
            fault(IssueCode::Outside, worst, 0);
        }
        let dent = |p: &Piece| blocked.iter().map(|b| depth((&p.a, &p.b), (&b.0, &b.1))).max().unwrap_or(0);
        let worst = same.iter().map(dent).max().unwrap_or(0);
        if worst > 0 {
            fault(IssueCode::Blocked, worst, 0);
        }
        let highest = same.iter().map(|p| p.a[2]).max().unwrap_or(0);
        if k.floor_only && highest > limits.level {
            fault(IssueCode::Floor, highest, 0);
        }
    }
}

/// The measure that keeps a piece from getting to its place through the doors, and how
/// much room there is for it.
///
/// A piece is carried in upright, as it will stand. If it is too wide for the opening that
/// way it may go in end first, but then it has to be turned inside, and turning a piece
/// takes a hold as wide as its diagonal.
fn door(v: &Vehicle, [along, across, up]: [i32; 3], may_turn: bool) -> Option<(i32, i32)> {
    let [wide, high] = v.door?;
    if up > high {
        return Some((up, high));
    }
    if across <= wide {
        return None;
    }
    if along > wide || !may_turn {
        return Some((if may_turn { along.min(across) } else { across }, wide));
    }
    let diagonal = (along as f64).hypot(across as f64);
    (diagonal > v.inner[1] as f64).then_some((diagonal.ceil() as i32, v.inner[1]))
}

// ------------------------------------------------------------------ flat geometry

/// Rectangle on the floor or on the plane of the doors.
#[derive(Clone, Copy, PartialEq)]
struct Rect {
    a: [i32; 2],
    b: [i32; 2],
}

impl Rect {
    fn cut(self, o: Rect) -> Rect {
        Rect { a: [self.a[0].max(o.a[0]), self.a[1].max(o.a[1])], b: [self.b[0].min(o.b[0]), self.b[1].min(o.b[1])] }
    }

    fn is_empty(self) -> bool {
        self.a[0] >= self.b[0] || self.a[1] >= self.b[1]
    }

    fn area(self) -> i64 {
        if self.is_empty() { 0 } else { (self.b[0] - self.a[0]) as i64 * (self.b[1] - self.a[1]) as i64 }
    }

    fn covers(self, o: Rect) -> bool {
        self.a[0] <= o.a[0] && self.a[1] <= o.a[1] && self.b[0] >= o.b[0] && self.b[1] >= o.b[1]
    }

    fn holds(self, p: [i32; 2]) -> bool {
        self.a[0] <= p[0] && p[0] < self.b[0] && self.a[1] <= p[1] && p[1] < self.b[1]
    }
}

/// A piece seen along one axis: its outline, and where it begins and ends along the axis.
#[derive(Clone, Copy)]
struct Slab {
    face: Rect,
    lo: i32,
    hi: i32,
    id: u32,
    group: u32,
    stop: u32,
}

/// All pieces seen along `axis`, in the order in which they begin.
fn slabs(pieces: &[Piece], axis: usize, gap: i32) -> Vec<Slab> {
    let (u, v) = if axis == 2 { (0, 1) } else { (1, 2) };
    // Start and number in one word: sorting these is much faster than moving slabs about.
    let mut order: Vec<u64> = pieces.iter().zip(0u64..).map(|(p, id)| ((p.a[axis] as i64 + FAR) as u64) << 32 | id).collect();
    order.sort_unstable();
    let slab = |key: u64| {
        let id = key as u32;
        let p = &pieces[id as usize];
        let face = Rect { a: [p.a[u], p.a[v]], b: [p.b[u] + gap, p.b[v] + gap] };
        Slab { face, lo: p.a[axis], hi: p.b[axis], id, group: p.group, stop: p.stop }
    };
    order.into_iter().map(slab).collect()
}

/// Lists for every cell of a coarse grid the slabs that reach into it, in the order given.
/// Only slabs in the same cell can have anything to do with each other.
struct Grid {
    from: [i32; 2],
    step: [i32; 2],
    wide: i32,
    start: Vec<u32>,
    list: Vec<u32>,
}

impl Grid {
    fn over(slabs: &[Slab]) -> Self {
        let mut lo = [i32::MAX; 2];
        let mut hi = [i32::MIN; 2];
        let mut sum = [0i64; 2];
        for s in slabs {
            for k in 0..2 {
                lo[k] = lo[k].min(s.face.a[k]);
                hi[k] = hi[k].max(s.face.b[k]);
                sum[k] += (s.face.b[k] - s.face.a[k]) as i64;
            }
        }
        // Cells as large as the average piece. In a regular stack every piece then falls
        // into a cell of its own; otherwise it meets four.
        let n = slabs.len() as i64;
        let mut step = sum.map(|s| (s / n).max(1));
        let cells = |step: [i64; 2]| [0, 1].map(|k| (hi[k] - lo[k]) as i64 / step[k] + 1);
        while cells(step)[0] * cells(step)[1] > 4 * n + 16 {
            // A long sliver makes both double until one is too wide for a coordinate.
            step = step.map(|s| (s * 2).min(i32::MAX as i64));
        }
        let [wide, high] = cells(step).map(|c| c as i32);
        let step = step.map(|s| s as i32);
        // First and last cell of a slab along each axis.
        let mut reach: Vec<[i32; 4]> = Vec::with_capacity(slabs.len());
        let mut start = vec![0u32; (wide * high) as usize + 1];
        for s in slabs {
            let (a, b) = (s.face.a, s.face.b);
            let r = [
                (a[0] - lo[0]) / step[0],
                ((b[0] - 1).max(a[0]) - lo[0]) / step[0],
                (a[1] - lo[1]) / step[1],
                ((b[1] - 1).max(a[1]) - lo[1]) / step[1],
            ];
            for y in r[2]..=r[3] {
                for x in r[0]..=r[1] {
                    start[(y * wide + x) as usize + 1] += 1;
                }
            }
            reach.push(r);
        }
        for i in 1..start.len() {
            start[i] += start[i - 1];
        }
        let mut next = start.clone();
        let mut list = vec![0; start[start.len() - 1] as usize];
        for (r, i) in reach.iter().zip(0..) {
            for y in r[2]..=r[3] {
                for x in r[0]..=r[1] {
                    let at = &mut next[(y * wide + x) as usize];
                    list[*at as usize] = i;
                    *at += 1;
                }
            }
        }
        Self { from: lo, step, wide, start, list }
    }

    /// The part of the plane a cell stands for. Two slabs that share several cells are looked
    /// at in the one that holds the lowest corner of what they share, and so only once.
    fn window(&self, cell: usize) -> Rect {
        let (x, y) = (cell as i32 % self.wide, cell as i32 / self.wide);
        let a = [self.from[0] + x * self.step[0], self.from[1] + y * self.step[1]];
        Rect { a, b: [a[0].saturating_add(self.step[0]), a[1].saturating_add(self.step[1])] }
    }

    fn cells(&self) -> impl Iterator<Item = (usize, &[u32])> {
        self.start.windows(2).map(|w| &self.list[w[0] as usize..w[1] as usize]).enumerate()
    }
}

/// Positions of equal keys: those with key `k` are `list[start[k]..start[k + 1]]`.
struct Index {
    start: Vec<u32>,
    list: Vec<u32>,
}

impl Index {
    fn new(keys: usize, of: impl Iterator<Item = u32> + Clone) -> Self {
        let mut start = vec![0u32; keys + 1];
        let mut total = 0;
        for k in of.clone() {
            start[k as usize + 1] += 1;
            total += 1;
        }
        for i in 1..start.len() {
            start[i] += start[i - 1];
        }
        let mut next = start.clone();
        let mut list = vec![0; total];
        for (k, i) in of.zip(0..) {
            list[next[k as usize] as usize] = i;
            next[k as usize] += 1;
        }
        Self { start, list }
    }

    fn get(&self, key: usize) -> &[u32] {
        &self.list[self.start[key] as usize..self.start[key + 1] as usize]
    }
}

// ------------------------------------------------------------------ what stands on what

/// One slab resting on another, as indices into [`Pile::slabs`].
#[derive(Clone, Copy)]
struct Contact {
    below: u32,
    above: u32,
}

/// The load seen from above.
struct Pile<'a> {
    goods: &'a [Goods],
    limits: Limits,
    /// Rooms on the floor plan, lowest first.
    slabs: Vec<Slab>,
    contacts: Vec<Contact>,
    /// Ground each slab shares with those it rests on.
    rests: Vec<i64>,
    /// Two groups whose rooms overlap, and how deep the bodies reach into each other.
    close: Vec<(u32, u32, i32)>,
}

impl<'a> Pile<'a> {
    fn build(pieces: &[Piece], goods: &'a [Goods], limits: Limits) -> Self {
        let slabs = slabs(pieces, 2, limits.gap);
        let grid = Grid::over(&slabs);
        let mut pile = Self { goods, limits, rests: vec![0; slabs.len()], slabs, contacts: vec![], close: vec![] };
        let mut pairs = 0;
        // Slabs of the current cell that the ones still to come could touch.
        let mut open: Vec<u32> = Vec::new();
        for (cell, list) in grid.cells() {
            let window = grid.window(cell);
            open.clear();
            for &q in list {
                let above = pile.slabs[q as usize];
                let mut k = 0;
                while k < open.len() {
                    let p = open[k];
                    let below = &pile.slabs[p as usize];
                    if below.hi < above.lo - limits.level {
                        open.swap_remove(k);
                        continue;
                    }
                    k += 1;
                    let shared = below.face.cut(above.face);
                    if shared.is_empty() || !window.holds(shared.a) {
                        continue;
                    }
                    pairs += 1;
                    if below.hi > above.lo {
                        let (p, q) = (&pieces[below.id as usize], &pieces[above.id as usize]);
                        let d = depth((&p.a, &p.b), (&q.a, &q.b));
                        let (g, h) = (p.group.min(q.group), p.group.max(q.group));
                        match pile.close.last_mut() {
                            Some(last) if (last.0, last.1) == (g, h) => last.2 = last.2.max(d),
                            _ => pile.close.push((g, h, d)),
                        }
                    } else {
                        pile.rests[q as usize] += shared.area();
                        pile.contacts.push(Contact { below: p, above: q });
                    }
                }
                if pairs > MOST_PAIRS {
                    return pile;
                }
                open.push(q);
            }
        }
        pile
    }

    /// True when no two bodies share room, so that "in front of" has a clear meaning.
    fn is_disjoint(&self) -> bool {
        self.close.iter().all(|c| c.2 <= 0)
    }

    fn clashes(&self, out: &mut Vec<Issue>) {
        let mut close = self.close.clone();
        close.sort_unstable();
        for same in close.chunk_by(|a, b| (a.0, a.1) == (b.0, b.1)) {
            let (g, h, d) = same[same.len() - 1];
            let groups = if g == h { vec![g] } else { vec![g, h] };
            out.push(if d > 0 {
                issue(IssueCode::Overlap, Severity::Error, groups, d as f64, 0.0)
            } else {
                issue(IssueCode::Overlap, Severity::Warning, groups, -d as f64, self.limits.gap as f64)
            });
        }
    }

    fn support(&self, out: &mut Vec<Issue>) {
        let mut worst: Vec<Option<(f64, bool)>> = vec![None; self.goods.len()];
        let mut pads: Option<Index> = None;
        for (i, s) in self.slabs.iter().enumerate() {
            if s.lo <= self.limits.level {
                continue;
            }
            let fraction = (self.rests[i] as f64 / s.face.area().max(1) as f64).min(1.0);
            // With more than half of its base on something a piece cannot fall: any line
            // through the middle has less than that on one side.
            let falls = fraction <= 0.5 && {
                let pads = pads.get_or_insert_with(|| Index::new(self.slabs.len(), self.contacts.iter().map(|c| c.above)));
                !self.is_balanced(s, pads.get(i))
            };
            if falls || fraction + 1e-9 < self.limits.support {
                let w = worst[s.group as usize].get_or_insert((1.0, false));
                *w = (w.0.min(fraction), w.1 || falls);
            }
        }
        for (w, group) in worst.into_iter().zip(0..) {
            if let Some((fraction, falls)) = w {
                let severity = if falls { Severity::Error } else { Severity::Warning };
                out.push(issue(IssueCode::Support, severity, vec![group], fraction, self.limits.support));
            }
        }
    }

    /// A forklift sets a pallet down on the floor or on pallets, and it carries no pallet
    /// above its door that rides on another. Who does otherwise by hand may know a way, so
    /// these are warnings.
    fn pallets(&self, door: Option<i32>, out: &mut Vec<Issue>) {
        if self.goods.iter().all(|g| !g.pallet) {
            return;
        }
        let gap = self.limits.gap;
        let body = |s: &Slab| Rect { a: s.face.a, b: [s.face.b[0] - gap, s.face.b[1] - gap] };
        // For every slab, how much of its base is on other goods, and whether a pallet is
        // under it.
        let mut other = vec![0i64; self.slabs.len()];
        let mut on_pallet = vec![false; self.slabs.len()];
        let (mut goods_under, mut pallets_under) = (Vec::new(), Vec::new());
        for c in &self.contacts {
            let (below, above) = (&self.slabs[c.below as usize], &self.slabs[c.above as usize]);
            if above.lo <= self.limits.level || !self.goods[above.group as usize].pallet {
                continue;
            }
            let shared = body(below).cut(body(above)).area();
            if shared == 0 {
                continue;
            }
            if self.goods[below.group as usize].pallet {
                on_pallet[c.above as usize] = true;
                pallets_under.push((above.group, below.group));
            } else {
                other[c.above as usize] += shared;
                goods_under.push((above.group, below.group));
            }
        }
        let mut share = vec![0.0f64; self.goods.len()];
        let mut top = vec![0; self.goods.len()];
        for (i, s) in self.slabs.iter().enumerate() {
            let w = &mut share[s.group as usize];
            *w = w.max((other[i] as f64 / body(s).area().max(1) as f64).min(1.0));
            if on_pallet[i] && door.is_some_and(|d| s.hi > d) {
                top[s.group as usize] = top[s.group as usize].max(s.hi);
            }
        }
        for (under, is_high) in [(&mut goods_under, false), (&mut pallets_under, true)] {
            under.sort_unstable();
            under.dedup();
            for same in under.chunk_by(|a, b| a.0 == b.0) {
                let group = same[0].0;
                let g = group as usize;
                if !is_high && share[g] > 0.0 {
                    out.push(issue(IssueCode::PalletBase, Severity::Warning, culprits(same), share[g], 0.0));
                } else if let Some(d) = door.filter(|_| is_high && top[g] > 0) {
                    out.push(issue(IssueCode::StackDoor, Severity::Warning, culprits(same), top[g] as f64, d as f64));
                }
            }
        }
    }

    /// Whether the middle of a piece lies within the outline of what it rests on.
    fn is_balanced(&self, s: &Slab, pads: &[u32]) -> bool {
        // Twice the distance from the middle, to stay in whole numbers.
        let middle = [0, 1].map(|k| (s.face.a[k] + s.face.b[k]) as i64);
        let mut corners: Vec<[i64; 2]> = Vec::with_capacity(4 * pads.len());
        for &c in pads {
            let r = self.slabs[self.contacts[c as usize].below as usize].face.cut(s.face);
            for x in [r.a[0], r.b[0]] {
                for y in [r.a[1], r.b[1]] {
                    corners.push([2 * x as i64 - middle[0], 2 * y as i64 - middle[1]]);
                }
            }
        }
        // It falls when all corners lie to one side of a line through the middle. If there
        // is such a line, one runs through a corner.
        let all_left_of = |k: &[i64; 2]| corners.iter().all(|c| k[0] * c[1] - k[1] * c[0] >= 0);
        !corners.is_empty() && !corners.iter().any(|k| *k != [0, 0] && all_left_of(k))
    }

    fn crushed(&self, out: &mut Vec<Issue>) {
        if self.goods.iter().all(|g| g.top_load == f64::INFINITY) {
            return;
        }
        let on_top = self.burden();
        let limit = |group: u32| self.goods[group as usize].top_load;
        let over = |i: u32| on_top[i as usize] > limit(self.slabs[i as usize].group) * (1.0 + CRUSH_SLACK) + 1e-9;
        let mut worst = vec![0.0f64; self.goods.len()];
        for (s, &kg) in self.slabs.iter().zip(&on_top) {
            let w = &mut worst[s.group as usize];
            *w = w.max(kg);
        }
        let mut by: Vec<(u32, u32)> = self
            .contacts
            .iter()
            .filter(|c| over(c.below))
            .map(|c| (self.slabs[c.below as usize].group, self.slabs[c.above as usize].group))
            .collect();
        by.sort_unstable();
        by.dedup();
        for same in by.chunk_by(|a, b| a.0 == b.0) {
            let group = same[0].0;
            out.push(issue(IssueCode::Crushed, Severity::Error, culprits(same), worst[group as usize], limit(group)));
        }
    }

    /// Kilograms on top of every slab.
    ///
    /// Weight goes straight down, and every piece spreads its own evenly over its base. This
    /// is the pressure model of the engine, added up over the top of each piece. A piece
    /// that hangs over cannot pass on what lies above its loose part, so it gathers all it
    /// carries and spreads that over the part it rests on; no weight gets lost on the way
    /// to the floor.
    fn burden(&self) -> Vec<f64> {
        let n = self.slabs.len();
        let standing = Index::new(n, self.contacts.iter().map(|c| c.below));
        let mut on_top = vec![0.0; n];
        // What a slab adds to each square millimetre under it, and whether the weight above
        // passes through it unchanged.
        let mut press = vec![0.0; n];
        let mut solid = vec![false; n];
        let mut todo = Todo::new(!self.close.is_empty());
        for i in (0..n).rev() {
            let s = &self.slabs[i];
            todo.push(i as u32, s.face, 1.0);
            let mut kg = 0.0;
            while let Some((p, part, times)) = todo.pop() {
                for &c in standing.get(p as usize) {
                    let q = self.contacts[c as usize].above as usize;
                    let shared = self.slabs[q].face.cut(part);
                    if shared.is_empty() {
                        continue;
                    }
                    kg += times * press[q] * shared.area() as f64;
                    if solid[q] {
                        if shared == self.slabs[q].face {
                            kg += times * on_top[q];
                        } else {
                            todo.push(q as u32, shared, times);
                        }
                    }
                }
            }
            on_top[i] = kg;
            let own = self.goods[s.group as usize].weight;
            let base = s.face.area();
            let ground = if s.lo <= self.limits.level { base } else { self.rests[i].min(base) };
            solid[i] = ground == base;
            if ground > 0 {
                press[i] = if solid[i] { own } else { own + kg } / ground as f64;
            }
        }
        on_top
    }
}

/// Parts of slabs whose weight from above is still to be added up, each with the number of
/// ways that lead to it.
///
/// Slabs that keep clear of each other rest on separate parts of what is below, and there is
/// about one way to every part. Where rooms overlap the ways can double with every layer,
/// so equal parts are then collected, lowest slab first, and followed up once.
enum Todo {
    Plain(Vec<(u32, Rect)>),
    Joined(BTreeMap<(u32, [i32; 2], [i32; 2]), f64>),
}

impl Todo {
    fn new(overlapping: bool) -> Self {
        if overlapping { Self::Joined(BTreeMap::new()) } else { Self::Plain(vec![]) }
    }

    fn push(&mut self, slab: u32, part: Rect, times: f64) {
        match self {
            Self::Plain(list) => list.push((slab, part)),
            Self::Joined(map) => *map.entry((slab, part.a, part.b)).or_default() += times,
        }
    }

    fn pop(&mut self) -> Option<(u32, Rect, f64)> {
        match self {
            Self::Plain(list) => list.pop().map(|(slab, part)| (slab, part, 1.0)),
            Self::Joined(map) => map.pop_first().map(|((slab, a, b), times)| (slab, Rect { a, b }, times)),
        }
    }
}

/// `[(group, by), ...]` with equal first entries as the group followed by the others.
fn culprits(same: &[(u32, u32)]) -> Vec<u32> {
    let group = same[0].0;
    std::iter::once(group).chain(same.iter().map(|s| s.1).filter(|&g| g != group)).collect()
}

// ------------------------------------------------------------------ what is in whose way

/// Pieces that cannot move when they have to, and the groups that keep them from it.
struct Jam {
    stuck: Vec<bool>,
    by: Vec<(u32, u32)>,
}

impl Jam {
    fn new(pieces: usize) -> Self {
        Self { stuck: vec![false; pieces], by: vec![] }
    }

    fn add(&mut self, piece: u32, group: u32, by: u32) {
        self.stuck[piece as usize] = true;
        if self.by.last() != Some(&(group, by)) {
            self.by.push((group, by));
        }
    }

    fn report(mut self, code: IssueCode, severity: Severity, pieces: &[Piece], out: &mut Vec<Issue>) {
        self.by.sort_unstable();
        self.by.dedup();
        for same in self.by.chunk_by(|a, b| a.0 == b.0) {
            let first = pieces.partition_point(|p| p.group < same[0].0);
            let of_group = pieces[first..].iter().take_while(|p| p.group == same[0].0).count();
            let stuck = self.stuck[first..first + of_group].iter().filter(|&&s| s).count();
            out.push(issue(code, severity, culprits(same), stuck as f64, 0.0));
        }
    }
}

/// Unloading and loading. A piece moves in a straight line between its place and the doors.
///
/// It can be unloaded at its stop when nothing that stays longer is in front of it or on
/// top of it. It can be loaded in its turn when nothing loaded earlier is in front of its
/// place and everything it rests on is already there.
fn order(keep_order: bool, pieces: &[Piece], pile: &Pile, out: &mut Vec<Issue>) {
    let first = &pieces[0];
    if pieces.iter().all(|p| p.group == first.group) {
        return;
    }
    let mut unload = Jam::new(pieces.len());
    let mut loading = Jam::new(pieces.len());
    let gap = pile.limits.gap;
    let body = |s: &Slab| Rect { a: s.face.a, b: [s.face.b[0] - gap, s.face.b[1] - gap] };
    for c in &pile.contacts {
        let (p, q) = (&pile.slabs[c.below as usize], &pile.slabs[c.above as usize]);
        if (q.stop <= p.stop && q.group >= p.group) || body(p).cut(body(q)).is_empty() {
            continue;
        }
        if q.stop > p.stop {
            unload.add(p.id, p.group, q.group);
        }
        if q.group < p.group {
            loading.add(q.id, q.group, p.group);
        }
    }
    let rows = slabs(pieces, 0, 0);
    let grid = Grid::over(&rows);
    if !pile.is_disjoint() || any_in_the_way(&rows, &grid) {
        each_in_the_way(&rows, &grid, |behind, front| {
            if front.stop > behind.stop {
                unload.add(behind.id, behind.group, front.group);
            }
            if front.group < behind.group {
                loading.add(behind.id, behind.group, front.group);
            }
        });
    }
    let severity = if keep_order { Severity::Error } else { Severity::Note };
    unload.report(IssueCode::StopOrder, severity, pieces, out);
    loading.report(IssueCode::LoadOrder, Severity::Error, pieces, out);
}

fn is_wrong(behind: &Slab, front: &Slab) -> bool {
    front.stop > behind.stop || front.group < behind.group
}

/// Whether any piece stands in the way of another.
///
/// Along a line from the front wall to the doors, stops may only fall and places in the
/// loading order only rise. It is enough to compare neighbours on the line, so a piece is
/// forgotten as soon as others hide it from the doors. Needs pieces that do not overlap.
fn any_in_the_way(rows: &[Slab], grid: &Grid) -> bool {
    let mut visible: Vec<Slab> = Vec::new();
    for (cell, list) in grid.cells() {
        let window = grid.window(cell);
        visible.clear();
        for &q in list {
            let front = Slab { face: rows[q as usize].face.cut(window), ..rows[q as usize] };
            let mut k = 0;
            while k < visible.len() {
                let behind = &visible[k];
                if is_wrong(behind, &front) && !behind.face.cut(front.face).is_empty() {
                    return true;
                }
                if front.face.covers(behind.face) {
                    visible.swap_remove(k);
                } else {
                    k += 1;
                }
            }
            visible.push(front);
        }
    }
    false
}

/// Calls `f(behind, front)` for every piece that stands in the way of another. A pair may
/// come up more than once.
fn each_in_the_way(rows: &[Slab], grid: &Grid, mut f: impl FnMut(&Slab, &Slab)) {
    for (_, list) in grid.cells() {
        for (k, &q) in list.iter().enumerate() {
            let front = &rows[q as usize];
            for &p in &list[..k] {
                let behind = &rows[p as usize];
                if is_wrong(behind, front) && behind.hi <= front.lo && !behind.face.cut(front.face).is_empty() {
                    f(behind, front);
                }
            }
        }
    }
}

// ------------------------------------------------------------------ weight and balance

/// Weight of the goods and where its centre is.
struct Mass {
    kg: f64,
    at: [f64; 3],
}

impl Mass {
    fn of(pieces: &[Piece], goods: &[Goods]) -> Self {
        let mut kg = 0.0;
        let mut moment = [0.0; 3];
        for p in pieces {
            let w = goods[p.group as usize].weight;
            kg += w;
            for (k, m) in moment.iter_mut().enumerate() {
                *m += w * (p.a[k] as f64 + p.b[k] as f64) / 2.0;
            }
        }
        Self { kg, at: if kg > 0.0 { moment.map(|m| m / kg) } else { [0.0; 3] } }
    }
}

fn exceeds(kg: f64, limit: f64) -> bool {
    kg > limit + limit.abs() * WEIGHT_SLACK
}

fn weight(v: &Vehicle, m: &Mass, out: &mut Vec<Issue>) {
    if exceeds(m.kg, v.payload) {
        out.push(issue(IssueCode::Weight, Severity::Error, vec![], m.kg, v.payload));
    }
    if m.kg <= 0.0 {
        return;
    }
    let loads = axle_loads(v, m);
    if loads.is_empty() && v.axles != Axles::None {
        // Axle data that cannot be right, such as both supports in one place.
        out.push(issue(IssueCode::Axle, Severity::Error, vec![], 0.0, 0.0));
    }
    let gross = loads.iter().find(|l| l.group == AxleGroup::Gross).map_or(0.0, |l| l.load);
    let driven = driven_share(v, &loads);
    let mut on_axle = |code, severity, l: &AxleLoad, limit| {
        out.push(Issue { axle: Some(l.group), ..issue(code, severity, vec![], l.load, limit) });
    };
    for l in &loads {
        if exceeds(l.load, l.max) {
            on_axle(IssueCode::Axle, Severity::Error, l, l.max);
        }
        if gross <= m.kg {
            // Without the weight of the empty vehicle nothing can be said about shares.
            continue;
        }
        let share = match l.group {
            AxleGroup::Steer => LEAST_STEERED[1],
            AxleGroup::Front => LEAST_STEERED[0],
            // 96/53/EC, Annex I, 4.1 asks for a quarter, but in international traffic only.
            // Which rule a vehicle is under is written in its data.
            AxleGroup::Drive | AxleGroup::Rear => driven,
            AxleGroup::Trailer => 0.0,
            AxleGroup::Kingpin | AxleGroup::Gross => continue,
        };
        if l.load <= 0.0 {
            on_axle(IssueCode::AxleLight, Severity::Error, l, gross * share);
        } else if l.load < gross * share * (1.0 - WEIGHT_SLACK) {
            on_axle(IssueCode::AxleLight, Severity::Warning, l, gross * share);
        }
    }
}

fn balance(v: &Vehicle, m: &Mass, out: &mut Vec<Issue>) {
    if m.kg < LIGHTEST {
        return;
    }
    let off = |axis: usize| (m.at[axis] - v.inner[axis] as f64 / 2.0).abs();
    let mut over = |code, severity, axis: usize, share: f64| {
        let limit = share * v.inner[axis] as f64;
        let bad = off(axis) > limit * (1.0 + 1e-6);
        if bad {
            out.push(issue(code, severity, vec![], off(axis), limit));
        }
        bad
    };
    over(IssueCode::SideBalance, Severity::Warning, 1, SIDE_SHARE);
    if v.kind == VehicleKind::Container {
        let unsafe_to_lift = over(IssueCode::LengthBalance, Severity::Error, 0, LENGTH_SHARE[1]);
        if !unsafe_to_lift {
            over(IssueCode::LengthBalance, Severity::Warning, 0, LENGTH_SHARE[0]);
        }
    }
}

/// The share asked of the driven axles: the one in the vehicle's data, or, where the empty
/// vehicle misses that already, a tenth of a percent below the share it has empty.
fn driven_share(v: &Vehicle, loads: &[AxleLoad]) -> f64 {
    let asked = match v.axles {
        Axles::Semi { least_drive, .. } | Axles::Rigid { least_drive, .. } => least_drive,
        Axles::None => 0.0,
    };
    let empty = |g: &[AxleGroup]| loads.iter().find(|l| g.contains(&l.group)).map_or(0.0, |l| l.empty);
    let (on_driven, all) = (empty(&[AxleGroup::Drive, AxleGroup::Rear]), empty(&[AxleGroup::Gross]));
    if all > 0.0 && on_driven < asked * all { (on_driven / all - 0.001).max(0.0) } else { asked }
}

/// Load on every axle group, from the balance of moments. Empty when the vehicle has no
/// axle data or data that makes no sense.
fn axle_loads(v: &Vehicle, m: &Mass) -> Vec<AxleLoad> {
    let moment = m.kg * m.at[0];
    let line = |group, x, axles, empty, load, max| AxleLoad { group, x, axles, empty, load: empty + load, max };
    let loads = match v.axles {
        Axles::None => vec![],
        Axles::Semi {
            kingpin,
            group,
            wheelbase,
            fifth,
            tare_steer,
            tare_drive,
            tare_group,
            max_steer,
            max_drive,
            max_group,
            tare_kingpin,
            max_kingpin,
            max_gross,
            group_axles,
            drive_axles,
            ..
        } => {
            if group <= kingpin || wheelbase <= 0.0 {
                return vec![];
            }
            // Moments about the trailer axles leave only the kingpin to hold up the front.
            let pin = (m.kg * group - moment) / (group - kingpin);
            // The tractor is a second beam: moments about its driven axle.
            let steer = pin * fifth / wheelbase;
            let drive = kingpin + fifth;
            let mut l = vec![
                line(AxleGroup::Steer, drive - wheelbase, 1, tare_steer, steer, max_steer),
                line(AxleGroup::Drive, drive, drive_axles, tare_drive, pin - steer, max_drive),
                line(AxleGroup::Trailer, group, group_axles, tare_group, m.kg - pin, max_group),
            ];
            if let Some(max) = max_kingpin {
                l.push(line(AxleGroup::Kingpin, kingpin, 0, tare_kingpin, pin, max));
            }
            let axles = drive_axles.saturating_add(group_axles).saturating_add(1);
            l.push(line(AxleGroup::Gross, 0.0, axles, tare_steer + tare_drive + tare_group, m.kg, max_gross));
            l
        }
        Axles::Rigid { front, rear, tare_front, tare_rear, max_front, max_rear, max_gross, front_axles, rear_axles, .. } => {
            if rear <= front {
                return vec![];
            }
            let back = (moment - m.kg * front) / (rear - front);
            vec![
                line(AxleGroup::Front, front, front_axles, tare_front, m.kg - back, max_front),
                line(AxleGroup::Rear, rear, rear_axles, tare_rear, back, max_rear),
                line(AxleGroup::Gross, 0.0, front_axles.saturating_add(rear_axles), tare_front + tare_rear, m.kg, max_gross),
            ]
        }
    };
    if loads.iter().all(|l| l.load.is_finite()) { loads } else { vec![] }
}

// ------------------------------------------------------------------ the whole plan

/// What [`check_plan`] found.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlanReport {
    /// The result of [`check`] for each vehicle, in the order of [`Plan::vehicles`].
    /// `TooMany` counts the pieces on the vehicles before as well.
    pub vehicles: Vec<Vec<Issue>>,
    /// Where the pieces of every item went, in the order of [`Load::items`].
    pub counts: Vec<Count>,
    /// What is wrong with the plan as a whole.
    pub faults: Vec<Fault>,
}

/// Pieces of one item. In a complete plan `loaded + left == ordered`.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Count {
    pub item: u32,
    pub ordered: u64,
    pub loaded: u64,
    pub left: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum Fault {
    /// The pieces of an item do not add up. An item that was never ordered has `ordered` 0.
    Count(Count),
    /// More vehicles of one kind are used than there are.
    Fleet { fleet: u32, used: u32, count: u32 },
    /// Goods were left behind for a reason that is not true.
    Reason { item: u32, reason: LeftReason },
    /// A figure in the statistics of a vehicle is not what its goods add up to.
    Figure { vehicle: u32, name: String, stored: f64, real: f64 },
}

impl PlanReport {
    /// No errors and no faults. Warnings and notes are allowed.
    pub fn is_ok(&self) -> bool {
        self.faults.is_empty() && self.errors().next().is_none()
    }

    /// All errors with the index of their vehicle.
    pub fn errors(&self) -> impl Iterator<Item = (usize, &Issue)> {
        let all = self.vehicles.iter().enumerate().flat_map(|(i, v)| v.iter().map(move |k| (i, k)));
        all.filter(|k| k.1.severity == Severity::Error)
    }
}

/// Checks every vehicle, and that every piece of the order is on exactly one of them or
/// listed as left behind.
pub fn check_plan(load: &Load, plan: &Plan) -> PlanReport {
    let mut r = PlanReport::default();
    let mut counts: Vec<Count> =
        load.items.iter().zip(0..).map(|(it, item)| Count { item, ordered: it.qty as u64, ..Count::default() }).collect();
    let mut strangers: Vec<Count> = Vec::new();
    let mut add = |counts: &mut Vec<Count>, item: u32, loaded: u64, left: u64| match counts.get_mut(item as usize) {
        Some(c) => (c.loaded, c.left) = (c.loaded.saturating_add(loaded), c.left.saturating_add(left)),
        None => strangers.push(Count { item, ordered: 0, loaded, left }),
    };
    let mut used = vec![0u32; load.fleet.len()];
    for (v, i) in plan.vehicles.iter().zip(0..) {
        let before: Vec<u64> = counts.iter().map(|c| c.loaded).collect();
        r.vehicles.push(check_after(load, v, &before));
        for g in &v.groups {
            add(&mut counts, g.item, count(g), 0);
        }
        if let Some(u) = used.get_mut(v.fleet as usize) {
            *u += 1;
        }
        figures(load, v, i, &mut r.faults);
    }
    for l in &plan.left {
        add(&mut counts, l.item, 0, l.qty as u64);
        if l.qty > 0 && l.reason != reason(load, l.item) {
            r.faults.push(Fault::Reason { item: l.item, reason: l.reason });
        }
    }
    r.faults.extend(counts.iter().filter(|c| c.loaded.saturating_add(c.left) != c.ordered).map(|c| Fault::Count(*c)));
    r.faults.extend(strangers.into_iter().map(Fault::Count));
    for ((f, &used), fleet) in load.fleet.iter().zip(&used).zip(0..) {
        if let Some(count) = f.count.filter(|&c| used > c) {
            r.faults.push(Fault::Fleet { fleet, used, count });
        }
    }
    r.counts = counts;
    r
}

/// Why pieces of an item are left behind: for lack of room if any vehicle could take one.
fn reason(load: &Load, item: u32) -> LeftReason {
    let answers: Vec<_> = (0..load.fleet.len() as u32).map(|fleet| takes(load, fleet, item)).collect();
    if answers.contains(&Ok(())) {
        LeftReason::NoRoom
    } else if answers.contains(&Err(LeftReason::TooHeavy)) {
        LeftReason::TooHeavy
    } else {
        LeftReason::TooBig
    }
}

/// Whether a vehicle, empty but for this one piece, can carry it, and if not, whether size
/// or weight is to blame. Blocked parts of the hold are not looked at.
pub fn takes(load: &Load, fleet: u32, item: u32) -> Result<(), LeftReason> {
    let (Some(f), Some(it)) = (load.fleet.get(fleet as usize), load.items.get(item as usize)) else {
        return Err(LeftReason::TooBig);
    };
    let v = &f.vehicle;
    let [l, w, h] = it.size;
    let mut answer = Err(LeftReason::TooBig);
    for unit in [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]] {
        let (body, may_lie) = lie(it, unit, 0);
        let fits = may_lie && (0..3).all(|a| body[a] <= v.inner[a]) && door(v, body, it.turn != Turn::Fixed).is_none();
        if fits && it.weight <= v.payload && (!load.rules.use_axles || stands_legally(v, it.weight, body[0])) {
            return Ok(());
        }
        if fits {
            answer = Err(LeftReason::TooHeavy);
        }
    }
    answer
}

/// Whether one piece of this length can stand somewhere without overloading an axle or
/// lifting one off the road, and in a container without making it unsafe to lift.
fn stands_legally(v: &Vehicle, kg: f64, length: i32) -> bool {
    let at = |x: f64| axle_loads(v, &Mass { kg, at: [x, 0.0, 0.0] });
    let (half, inside) = (length as f64 / 2.0, v.inner[0] as f64);
    let (front, back) = (at(half), at(inside - half));
    let known = front.iter().any(|l| l.group == AxleGroup::Gross && l.empty > 0.0);
    // Every load changes evenly between the two ends: `t` runs from 0 to 1.
    let (mut lo, mut hi) = (0.0f64, 1.0f64);
    let mut at_most = |a: f64, b: f64, limit: f64| {
        let limit = limit + limit.abs() * WEIGHT_SLACK;
        match (a <= limit, b <= limit) {
            (true, true) => {}
            (true, false) => hi = hi.min((limit - a) / (b - a)),
            (false, true) => lo = lo.max((limit - a) / (b - a)),
            (false, false) => lo = f64::INFINITY,
        }
    };
    for (a, b) in front.iter().zip(&back) {
        at_most(a.load, b.load, a.max);
        if known && !matches!(a.group, AxleGroup::Gross | AxleGroup::Kingpin) {
            at_most(-a.load, -b.load, 0.0);
        }
    }
    if v.kind == VehicleKind::Container {
        at_most(half, inside - half, inside * (0.5 + LENGTH_SHARE[1]));
        at_most(-half, half - inside, -inside * (0.5 - LENGTH_SHARE[1]));
    }
    lo <= hi
}

/// The figures of one vehicle, counted again piece by piece. `issues` stays empty.
pub fn measure(load: &Load, plan: &VehiclePlan) -> Stats {
    let mut s = Stats::default();
    let Some(entry) = load.fleet.get(plan.fleet as usize) else { return s };
    if plan.groups.iter().map(count).fold(0, u64::saturating_add) > MOST_PIECES {
        return s;
    }
    let v = &entry.vehicle;
    let limits = Limits::of(load);
    let goods: Vec<Goods> = plan.groups.iter().map(|g| Goods::of(load, g, limits.gap)).collect();
    let pieces = expand(&plan.groups, &goods);
    let m = Mass::of(&pieces, &goods);
    let litres = |d: [i32; 3]| d.iter().map(|&d| d as f64 / 100.0).product::<f64>();
    s.pieces = pieces.len() as u32;
    // Goods that are drawn in a wrong size are no larger for that.
    let size = |g: &Group, k: &Goods| load.items.get(g.item as usize).map_or(k.body, |it| it.size);
    s.volume = plan.groups.iter().zip(&goods).map(|(g, k)| litres(size(g, k)) * count(g) as f64).sum::<f64>() / 1000.0;
    s.fill = s.volume * 1000.0 / litres(v.inner);
    s.weight = m.kg;
    s.weight_fill = if v.payload > 0.0 { m.kg / v.payload } else { 0.0 };
    s.length = pieces.iter().map(|p| p.b[0]).max().unwrap_or(0);
    s.cog = m.at;
    s.axles = axle_loads(v, &m);
    s
}

/// Compares the figures stored with a vehicle to its goods.
fn figures(load: &Load, plan: &VehiclePlan, vehicle: u32, out: &mut Vec<Fault>) {
    let (stored, real) = (&plan.stats, measure(load, plan));
    let mut same = |name: &str, stored: f64, real: f64| {
        let near = (stored - real).abs() <= 1e-6 * real.abs().max(1.0);
        if !near {
            out.push(Fault::Figure { vehicle, name: name.into(), stored, real });
        }
    };
    same("pieces", stored.pieces as f64, real.pieces as f64);
    same("volume", stored.volume, real.volume);
    same("fill", stored.fill, real.fill);
    same("weight", stored.weight, real.weight);
    same("weightFill", stored.weight_fill, real.weight_fill);
    same("length", stored.length as f64, real.length as f64);
    if real.weight > 0.0 {
        // Goods without a weight have no centre of gravity to compare.
        for (k, name) in ["cog.x", "cog.y", "cog.z"].into_iter().enumerate() {
            same(name, stored.cog[k], real.cog[k]);
        }
    }
    same("axles", stored.axles.len() as f64, real.axles.len() as f64);
    for l in &real.axles {
        let of = stored.axles.iter().find(|s| s.group == l.group);
        same(&format!("axles.{:?}", l.group), of.map_or(f64::MIN, |s| s.load), l.load);
    }
}
