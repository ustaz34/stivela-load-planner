//! What a planner must never get wrong, tried out on one task.

use super::loads::{self, Rng};
use super::views::{mirror, mirror_plan, scale, scale_plan};
use super::{Run, Tally, Task, is_small};
use crate::check::{explain, explain_fault};
use loadplan_core::geom::Cuboid;
use loadplan_core::model::*;
use loadplan_core::planner::{Phase, Planner};
use loadplan_core::verify::{Fault, PlanReport, check_added, check_plan, takes};
use std::cell::RefCell;
use std::collections::HashMap;
use std::panic::{AssertUnwindSafe, catch_unwind};

/// What went wrong: `kind` is kept while the load gets smaller, `text` is for people.
pub struct Failure {
    pub kind: String,
    pub text: String,
}

impl Failure {
    fn new(kind: impl Into<String>, text: impl Into<String>) -> Self {
        Self { kind: kind.into(), text: text.into() }
    }
}

thread_local! {
    /// File and line of the last panic, for the report.
    pub static WHERE: RefCell<String> = const { RefCell::new(String::new()) };
}

pub fn judge(task: &Task, run: Run) -> Result<Tally, Failure> {
    catch_unwind(AssertUnwindSafe(|| trial(task, run))).unwrap_or_else(|e| {
        let text = e.downcast_ref::<String>().cloned().or_else(|| e.downcast_ref::<&str>().map(|s| s.to_string()));
        let at = WHERE.take();
        Err(Failure::new(format!("panic at {at}"), text.unwrap_or_default()))
    })
}

fn trial(task: &Task, run: Run) -> Result<Tally, Failure> {
    let load = &task.load;
    let Some(plan) = plan(task, run)? else {
        return Ok(Tally { loads: 1, refused: 1, ..Tally::default() });
    };
    let report = check_plan(load, &plan);
    no_vehicle_stands_idle(load, &plan)?;
    if self::plan(task, run)?.as_ref() != Some(&plan) {
        return Err(Failure::new("two runs differ", "same load, seed and steps, another plan"));
    }
    // The checker must not care about left and right or about the unit of length, and the
    // planner must cope with both.
    let verdict = codes(&report);
    let same = |what: &str, task: &Task, plan: &Plan| {
        let other = codes(&check_plan(&task.load, plan));
        let text = || format!("{verdict:?} became {other:?}");
        if verdict == other { Ok(()) } else { Err(Failure::new(format!("the checker sees the {what} plan differently"), text())) }
    };
    let mirrored = mirror(task);
    same("mirrored", &mirrored, &mirror_plan(load, &plan))?;
    let scaled = scale(task, 3);
    if let Some(scaled) = &scaled {
        same("scaled", scaled, &scale_plan(&plan, 3))?;
    }
    if is_small(load) {
        for (what, other) in [("mirrored", Some(mirrored)), ("scaled", scaled)] {
            let Some(other) = other else { continue };
            self::plan(&other, run).map_err(|f| Failure::new(format!("{what}, {}", f.kind), f.text))?;
        }
    }

    let mut t = Tally { loads: 1, vehicles: plan.vehicles.len() as u32, ..Tally::default() };
    t.held = task.loaded.iter().flat_map(|l| &l.groups).map(|g| g.count() as u64).sum();
    t.by_hand = (t.held > 0) as u32;
    t.pieces = report.counts.iter().map(|c| c.loaded).sum();
    let off = if load.rules.use_axles { "" } else { ", axle limits switched off" };
    for k in report.vehicles.iter().flatten() {
        t.issues.insert(format!("{:?} {:?}{}", k.severity, k.code, if is_balance(k.code) { off } else { "" }), 1);
    }
    hand_on(task, &plan, run, &mut t)?;
    Ok(t)
}

/// Runs a planner on its own. `None` when the load is refused.
fn plan(task: &Task, run: Run) -> Result<Option<Plan>, Failure> {
    let Ok(mut p) = Planner::with_loaded(task.load.clone(), task.loaded.clone(), run.seed) else { return Ok(None) };
    follow(&mut p, task, run.steps, true)?;
    Ok(p.plan().cloned())
}

/// Lets the planner work and looks at every plan it comes up with, see [`promises`].
fn follow(p: &mut Planner, task: &Task, steps: u32, strict: bool) -> Result<(), Failure> {
    let slice = (steps / 5).max(10);
    let mut spent = 0;
    let mut last = p.score();
    // The first plan has to fill every vehicle once, which can take longer than planned.
    while spent < steps || (last.is_none() && spent < 300_000) {
        let mut n = 0;
        let r = p.step(|| {
            n += 1;
            n >= slice
        });
        spent += slice;
        if r.improved {
            promises(task, p.plan().expect("an improvement is a plan"), strict)?;
            let score = p.score().expect("a plan has a score");
            if last.is_some_and(|l| score.partial_cmp(&l) != Some(std::cmp::Ordering::Less)) {
                return Err(Failure::new("no progress", format!("{score:?} after {last:?} was called an improvement")));
            }
            last = Some(score);
        }
        if r.phase == Phase::Done {
            break;
        }
    }
    if last.is_none() { Err(Failure::new("no plan", format!("nothing to show after {spent} steps"))) } else { Ok(()) }
}

/// A planner that is handed a plan shows it as it is until there is a better one. What has
/// been changed in the meantime is accepted exactly if nothing is wrong with it.
fn hand_on(task: &Task, plan: &Plan, run: Run, t: &mut Tally) -> Result<(), Failure> {
    let new = || Planner::with_loaded(task.load.clone(), task.loaded.clone(), run.seed + 1).expect("the same task was planned already");
    let mut p = new();
    if !p.know(plan) {
        return Err(Failure::new("its own plan is refused", format!("{plan:?}")));
    }
    if p.plan() != Some(plan) {
        return Err(Failure::new("its own plan is changed", format!("{plan:?} became {:?}", p.plan())));
    }
    follow(&mut p, task, run.steps / 5, true)?;

    let mut rng = Rng::new(run.seed, run.steps as u64);
    for _ in 0..4 {
        let mut other = plan.clone();
        loads::damage(&mut rng, &task.load, &mut other);
        let (mut p, wrong) = (new(), wrong(task, &other));
        let taken = p.know(&other);
        t.handed += 1;
        t.taken += taken as u32;
        match wrong {
            Some(what) if taken => return Err(Failure::new("a wrong plan is taken over", format!("{what}: {other:?}"))),
            None if !taken => return Err(Failure::new("a good plan is refused", format!("{other:?}"))),
            _ => {}
        }
        if taken {
            // Nobody but the planner promises full support and gaps everywhere.
            promises(task, p.plan().expect("the plan it was given"), false)?;
            follow(&mut p, task, run.steps / 10, false)?;
        }
    }
    Ok(())
}

/// Why nobody should go on with a plan, if there is a reason.
fn wrong(task: &Task, plan: &Plan) -> Option<String> {
    let load = &task.load;
    let groups = || plan.vehicles.iter().flat_map(|v| &v.groups);
    if let Some(g) = groups().find(|g| g.item as usize >= load.items.len() || g.n.contains(&0)) {
        return Some(format!("{g:?} is nothing"));
    }
    for (i, it) in load.items.iter().enumerate() {
        let of_item = groups().filter(|g| g.item as usize == i);
        let n = of_item.map(|g| g.n.iter().map(|&n| n as u128).product::<u128>()).sum::<u128>();
        if n > it.qty as u128 {
            return Some(format!("{n} x {}", it.name));
        }
    }
    if let Some(what) = moved(task, plan) {
        return Some(what);
    }
    for (k, f) in load.fleet.iter().enumerate() {
        if f.count.is_some_and(|c| plan.vehicles.iter().filter(|v| v.fleet as usize == k).count() > c as usize) {
            return Some(format!("too many of {}", f.vehicle.name));
        }
    }
    for (i, v) in plan.vehicles.iter().enumerate() {
        if v.groups.is_empty() && i >= task.loaded.len() {
            return Some("an empty vehicle".into());
        }
        // Pallets that a person put where no forklift would are warnings, but the planner
        // does not go on from them when nobody did it by hand.
        let pallets = |c| matches!(c, IssueCode::PalletBase | IssueCode::StackDoor);
        let bad = |k: &Issue| pallets(k.code) || (k.severity == Severity::Error && (load.rules.use_axles || !is_balance(k.code)));
        let k = issues(task, plan, i).into_iter().find(bad);
        if let Some(k) = k {
            return Some(format!("vehicle {i}: {k:?}"));
        }
    }
    None
}

/// Issues of a vehicle that no person is to blame for.
fn issues(task: &Task, plan: &Plan, vehicle: usize) -> Vec<Issue> {
    let by_hand = task.loaded.get(vehicle).map_or(&[][..], |l| &l.groups);
    check_added(&task.load, &plan.vehicles[vehicle], by_hand)
}

/// What a person has put into the first vehicles stays there. Says what did not.
fn moved(task: &Task, plan: &Plan) -> Option<String> {
    for (i, l) in task.loaded.iter().enumerate() {
        let Some(v) = plan.vehicles.get(i).filter(|v| v.fleet == l.fleet) else { return Some(format!("vehicle {i} is another one")) };
        let mut there: HashMap<_, u32> = HashMap::new();
        pieces(&v.groups).for_each(|p| *there.entry(p).or_default() += 1);
        for p in pieces(&l.groups) {
            match there.get_mut(&p) {
                Some(n) if *n > 0 => *n -= 1,
                _ => return Some(format!("vehicle {i} lacks piece {p:?}")),
            }
        }
    }
    None
}

/// Item, place and size of every single piece.
fn pieces(groups: &[Group]) -> impl Iterator<Item = (u32, [i32; 3], [i32; 3])> {
    groups.iter().flat_map(|g| {
        let g = *g;
        let at = move |k: usize, i: u32| g.pos[k].saturating_add(g.unit[k].saturating_mul(i as i32));
        (0..g.n[0])
            .flat_map(move |x| (0..g.n[1]).flat_map(move |y| (0..g.n[2]).map(move |z| (g.item, [at(0, x), at(1, y), at(2, z)], g.unit))))
    })
}

/// Whether blocks can be loaded one after the other, whatever the order in which they are
/// listed. A block has to wait for those under it and for those between it and the front
/// wall. Where two of them are in the same place nothing can be loaded.
fn can_be_loaded(groups: &[Group], gap: i32) -> bool {
    let body = |g: &Group| {
        let [l, w, h] = g.dim();
        Cuboid::at(g.pos, [l - gap, w - gap, h])
    };
    let mut open: Vec<Cuboid> = groups.iter().map(body).collect();
    let over = |a: &Cuboid, b: &Cuboid, k: usize| a.a[k] < b.b[k] && b.a[k] < a.b[k];
    if open.iter().enumerate().any(|(i, a)| open[..i].iter().any(|b| (0..3).all(|k| over(a, b, k)))) {
        return false;
    }
    let waits = |b: &Cuboid, a: &Cuboid| {
        (over(a, b, 0) && over(a, b, 1) && a.b[2] <= b.a[2]) || (over(a, b, 1) && over(a, b, 2) && a.b[0] <= b.a[0])
    };
    while !open.is_empty() {
        let before = open.len();
        let ready: Vec<bool> = open.iter().map(|b| !open.iter().any(|a| waits(b, a))).collect();
        let mut ready = ready.into_iter();
        open.retain(|_| !ready.next().unwrap());
        if open.len() == before {
            return false;
        }
    }
    true
}

fn is_balance(code: IssueCode) -> bool {
    use IssueCode::*;
    matches!(code, Axle | AxleLight | SideBalance | LengthBalance)
}

/// What no planner may get wrong, whatever the goods are like. Balance is the exception:
/// what is illegal counts if the user asked for legal axle loads, and the rest does not,
/// because a single heavy piece may leave no better place. What is wrong with goods that a
/// person has loaded is not the fault of the planner. If not `strict`, warnings are fine.
fn promises(task: &Task, plan: &Plan, strict: bool) -> Result<(), Failure> {
    let load = &task.load;
    if let Some(what) = moved(task, plan) {
        return Err(Failure::new("goods loaded by hand are gone", what));
    }
    let report = check_plan(load, plan);
    for (i, (v, all)) in plan.vehicles.iter().zip(&report.vehicles).enumerate() {
        for k in &issues(task, plan, i) {
            let harmless = if !is_balance(k.code) {
                k.severity == Severity::Note || (k.severity == Severity::Warning && !strict)
            } else {
                k.severity < Severity::Error || !load.rules.use_axles
            };
            if !harmless {
                return Err(Failure::new(format!("{:?}", k.code), explain(load, v, k)));
            }
        }
        if v.stats.issues != *all {
            return Err(Failure::new("other issues in the plan", format!("{:?} instead of {all:?}", v.stats.issues)));
        }
        let trapped = all.iter().find(|k| k.code == IssueCode::LoadOrder);
        if let (Some(k), Some(l)) = (trapped, task.loaded.get(i))
            && strict
            && can_be_loaded(&l.groups, load.rules.gap.max(0))
        {
            return Err(Failure::new("goods loaded by hand in an impossible order", explain(load, v, k)));
        }
    }
    if let Some(f) = report.faults.first() {
        let kind = match f {
            Fault::Count(_) => "pieces do not add up".to_string(),
            Fault::Fleet { .. } => "too many vehicles".into(),
            Fault::Reason { .. } => "wrong reason".into(),
            Fault::Figure { name, .. } => format!("figure {name}"),
        };
        return Err(Failure::new(kind, explain_fault(load, f)));
    }
    Ok(())
}

/// Goods may only stay behind for lack of room when every vehicle that could take them has
/// been used. An empty hold without blocked parts takes any piece that fits at all.
fn no_vehicle_stands_idle(load: &Load, plan: &Plan) -> Result<(), Failure> {
    for l in plan.left.iter().filter(|l| l.reason == LeftReason::NoRoom) {
        for (f, k) in load.fleet.iter().zip(0..) {
            let used = plan.vehicles.iter().filter(|v| v.fleet == k).count() as u32;
            let free = f.vehicle.blocked.is_empty() && f.count.is_none_or(|c| used < c);
            if free && takes(load, k, l.item).is_ok() {
                return Err(Failure::new(
                    "goods left behind next to an empty vehicle",
                    format!("{} x {} although {} is free", l.qty, load.items[l.item as usize].name, f.vehicle.name),
                ));
            }
        }
    }
    Ok(())
}

/// What was found, without the measured values.
fn codes(report: &PlanReport) -> Vec<Vec<(IssueCode, Severity, Vec<u32>)>> {
    let of = |v: &Vec<Issue>| v.iter().map(|k| (k.code, k.severity, k.groups.clone())).collect();
    report.vehicles.iter().map(of).collect()
}
