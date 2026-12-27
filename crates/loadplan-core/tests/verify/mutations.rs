//! Plans that were fine until somebody dragged a group, changed a rule or mangled a file.
//!
//! Every plan comes from the planner and is damaged in one way at a time, group by group.
//! The checker has to name the damage. On top of that it has to agree with the slow
//! version on everything else that broke, and to see the same seen in a mirror and drawn at
//! another scale.

use crate::kit::*;
use crate::naive;
use IssueCode::*;
use Severity::*;
use loadplan_core::model::*;
use loadplan_core::verify::{self, Fault};
use std::sync::OnceLock;

/// Loads in decimetres, small enough for the slow version, and one vehicle of each plan.
fn plans() -> &'static [(Load, Plan)] {
    static PLANS: OnceLock<Vec<(Load, Plan)>> = OnceLock::new();
    PLANS.get_or_init(|| {
        let carton = |size, kg, qty, top, stop| Item { top_load: top, stop, ..item(size, kg, qty) };
        let semi = Vehicle {
            axles: Axles::Semi {
                kingpin: 16.0,
                group: 93.0,
                wheelbase: 38.0,
                fifth: 6.0,
                tare_steer: 5_300.0,
                tare_drive: 4_300.0,
                tare_group: 4_900.0,
                max_steer: 8_000.0,
                max_drive: 11_500.0,
                max_group: 24_000.0,
                tare_kingpin: 0.0,
                max_kingpin: Some(12_000.0),
                max_gross: 40_000.0,
                group_axles: 3,
                drive_axles: 1,
                least_drive: 0.25,
            },
            payload: 25_000.0,
            ..vehicle([136, 25, 27])
        };
        let mut van = vehicle([32, 18, 19]);
        van.door = Some([16, 18]);
        van.blocked = vec![[12, 0, 0, 8, 2, 3], [12, 16, 0, 8, 2, 3]];
        let stops = load(
            vec![
                carton([6, 4, 4], 12.0, 30, Some(90.0), 0),
                carton([7, 5, 4], 15.0, 11, Some(60.0), 0),
                carton([8, 6, 5], 25.0, 26, Some(150.0), 1),
                carton([9, 4, 6], 19.0, 13, Some(80.0), 1),
                carton([5, 5, 3], 8.0, 40, None, 2),
                Item { turn: Turn::Upright, ..carton([12, 8, 9], 210.0, 9, Some(400.0), 2) },
                Item { turn: Turn::Upright, ..carton([10, 7, 12], 160.0, 5, Some(300.0), 2) },
            ],
            semi.clone(),
        );
        let mut pallets = load(
            vec![
                Item { turn: Turn::Fixed, ..carton([12, 8, 11], 640.0, 10, Some(700.0), 0) },
                Item { turn: Turn::Upright, ..carton([12, 10, 13], 480.0, 8, Some(500.0), 1) },
                Item { floor_only: true, turn: Turn::Upright, ..carton([14, 9, 8], 900.0, 4, None, 1) },
            ],
            semi,
        );
        pallets.rules.gap = 1;
        let parcels = load(
            vec![
                carton([4, 3, 3], 3.0, 23, Some(20.0), 0),
                carton([5, 3, 2], 2.0, 17, Some(12.0), 0),
                carton([6, 5, 4], 9.0, 14, Some(30.0), 1),
                carton([8, 5, 3], 7.0, 7, Some(25.0), 1),
                Item { turn: Turn::Fixed, ..carton([7, 4, 5], 11.0, 5, Some(40.0), 1) },
            ],
            van,
        );
        let make = |l: Load| {
            let p = planned(&l, 1, 60);
            must_be_ok(&l, &p);
            (l, p)
        };
        // The same goods once more, this time allowed to stick out over what they stand on.
        let looser = |l: &Load| Load { rules: Rules { support: 0.6, ..l.rules }, ..l.clone() };
        let loads = [stops, pallets, parcels];
        loads.iter().cloned().chain(loads.iter().map(looser)).map(make).collect()
    })
}

fn each_vehicle(mut f: impl FnMut(&Load, &VehiclePlan)) {
    for (l, p) in plans() {
        assert!(p.left.is_empty());
        p.vehicles.iter().for_each(|v| f(l, v));
    }
}

fn each_group(mut f: impl FnMut(&Load, &VehiclePlan, usize)) {
    each_vehicle(|l, v| (0..v.groups.len()).for_each(|g| f(l, v, g)));
}

fn codes(issues: &[Issue]) -> Vec<(IssueCode, Severity, Vec<u32>)> {
    issues.iter().map(|i| (i.code, i.severity, i.groups.clone())).collect()
}

/// What the checker finds, after comparing it to everything it can be compared to.
fn judge(load: &Load, plan: &VehiclePlan) -> Vec<Issue> {
    let all = naive::must_agree(load, plan);
    for (l, p) in [mirrored(load, plan), scaled(load, plan, 3)] {
        assert_eq!(codes(&verify::check(&l, &p)), codes(&all), "{load:?}\n{plan:?}");
    }
    all
}

/// The same with one group replaced.
fn changed(plan: &VehiclePlan, g: usize, f: impl Fn(&mut Group)) -> VehiclePlan {
    let mut p = plan.clone();
    f(&mut p.groups[g]);
    p
}

fn find(issues: &[Issue], code: IssueCode, first: usize) -> Option<&Issue> {
    issues.iter().find(|i| i.code == code && i.groups.first() == Some(&(first as u32)))
}

#[track_caller]
fn must_find(issues: &[Issue], code: IssueCode, severity: Severity, groups: &[usize], value: f64) {
    let groups: Vec<u32> = groups.iter().map(|&g| g as u32).collect();
    let hit = issues.iter().any(|i| i.code == code && i.severity == severity && i.groups == groups && (i.value - value).abs() < 1e-6);
    assert!(hit, "{code:?} {severity:?} {groups:?} {value} is not among {issues:#?}");
}

#[test]
fn the_plans_are_worth_damaging() {
    let (mut on_top, mut hidden) = (0, 0);
    each_vehicle(|l, v| {
        let issues = judge(l, v);
        assert!(issues.iter().all(|i| i.severity < Error), "{issues:?}");
        on_top += pairs(l, v, stands_on).len();
        hidden += pairs(l, v, hides).len();
    });
    assert!(on_top > 35 && hidden > 40, "{on_top} groups on others, {hidden} in front of others");
}

#[test]
fn shifted_out_of_the_hold() {
    each_group(|l, v, g| {
        for (axis, inner) in l.fleet[0].vehicle.inner.into_iter().enumerate() {
            let k = &v.groups[g];
            let gap = if axis < 2 { l.rules.gap } else { 0 };
            let end = k.pos[axis] + k.dim()[axis] - gap;
            // One step too far, and right through the wall.
            for by in [inner - end + 1, inner, -k.pos[axis] - 1, -inner] {
                let far = (end + by - inner).max(-k.pos[axis] - by);
                let found = judge(l, &changed(v, g, |k| k.pos[axis] += by));
                must_find(&found, Outside, Error, &[g], far as f64);
            }
        }
    });
}

#[test]
fn nudged() {
    let mut harmless = 0;
    let mut harmful = 0;
    each_group(|l, v, g| {
        for by in [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [3, -2, 0], [0, 0, -1]] {
            let found = judge(l, &changed(v, g, |k| (0..3).for_each(|a| k.pos[a] += by[a])));
            if by[2] < 0 {
                assert!(found.iter().any(|i| matches!(i.code, Outside | Overlap) && i.severity == Error), "{found:?}");
            }
            let count = if found.iter().any(|i| i.severity == Error) { &mut harmful } else { &mut harmless };
            *count += 1;
        }
    });
    // Goods next to free room may move. The slow version vouches for each of them.
    assert!(harmless > 20 && harmful > 150, "{harmless} harmless, {harmful} harmful");
}

#[test]
fn lifted() {
    each_group(|l, v, g| {
        let found = judge(l, &changed(v, g, |k| k.pos[2] += 1));
        let i = find(&found, Support, g).unwrap_or_else(|| panic!("group {g} floats: {found:?}"));
        assert_eq!((i.severity, i.value), (Error, 0.0));
    });
}

#[test]
fn put_on_another_group() {
    each_group(|l, v, g| {
        for h in (0..v.groups.len()).filter(|&h| h != g) {
            let found = judge(l, &changed(v, g, |k| k.pos = v.groups[h].pos));
            let both = [g.min(h) as u32, g.max(h) as u32];
            assert!(found.iter().any(|i| i.code == Overlap && i.severity == Error && i.groups == both), "{both:?} {found:?}");
        }
    });
}

#[test]
fn two_groups_swapped() {
    let mut broken = 0;
    let mut all = 0;
    each_group(|l, v, g| {
        for h in 0..g {
            let mut p = v.clone();
            (p.groups[g].pos, p.groups[h].pos) = (v.groups[h].pos, v.groups[g].pos);
            all += 1;
            broken += judge(l, &p).iter().any(|i| i.severity == Error) as u32;
        }
    });
    assert!(broken * 10 > all * 9, "{broken} of {all}");
}

#[test]
fn laid_on_a_side_or_turned() {
    let (mut on_side, mut turned) = (0, 0);
    each_group(|l, v, g| {
        let it = &l.items[v.groups[g].item as usize];
        let size = v.groups[g].unit;
        let gap = l.rules.gap;
        for (a, b) in [(0, 2), (1, 2), (0, 1)] {
            let mut body = [size[0] - gap, size[1] - gap, size[2]];
            body.swap(a, b);
            let found = judge(l, &changed(v, g, |k| (k.unit, k.n) = ([body[0] + gap, body[1] + gap, body[2]], [1; 3])));
            let allowed = it.orientations().contains(&body);
            assert_eq!(find(&found, Orientation, g).is_some(), !allowed, "{it:?} as {body:?}");
            if !allowed {
                *(if b == 2 { &mut on_side } else { &mut turned }) += 1;
            }
        }
        // A size that is nobody's.
        let found = verify::check(l, &changed(v, g, |k| k.unit[1] += 1));
        must_find(&found, Orientation, Error, &[g], 0.0);
    });
    assert!(on_side > 10 && turned > 3, "{on_side} on a side, {turned} turned");
}

#[test]
fn loaded_twice() {
    each_group(|l, v, g| {
        let mut p = v.clone();
        p.groups.push(v.groups[g]);
        let found = judge(l, &p);
        let n = v.groups.len();
        let depth = (0..3).map(|a| v.groups[g].unit[a] - if a < 2 { l.rules.gap } else { 0 }).min().unwrap();
        must_find(&found, Overlap, Error, &[g, n], depth as f64);
        let same: Vec<usize> = (0..=n).filter(|&k| p.groups[k].item == p.groups[g].item).collect();
        let planned: u32 = same.iter().map(|&k| p.groups[k].count()).sum();
        if planned > l.items[p.groups[g].item as usize].qty {
            must_find(&found, TooMany, Error, &same, planned as f64);
        }
    });
}

/// Groups `(i, j)` for which some piece of `j` stands in the given relation to one of `i`.
fn pairs(l: &Load, v: &VehiclePlan, f: fn(&naive::Piece, &naive::Piece) -> bool) -> Vec<(usize, usize)> {
    let all = naive::pieces(l, v);
    let mut out: Vec<(usize, usize)> =
        all.iter().flat_map(|p| all.iter().filter(|q| f(p, q)).map(|q| (p.group as usize, q.group as usize))).collect();
    out.retain(|(i, j)| i != j);
    out.sort_unstable();
    out.dedup();
    out
}

fn meet(p: &naive::Piece, q: &naive::Piece, axis: usize) -> bool {
    p.a[axis] < q.b[axis] && q.a[axis] < p.b[axis]
}

fn stands_on(below: &naive::Piece, above: &naive::Piece) -> bool {
    below.b[2] == above.a[2] && meet(below, above, 0) && meet(below, above, 1)
}

fn hides(behind: &naive::Piece, front: &naive::Piece) -> bool {
    front.a[0] >= behind.b[0] && meet(behind, front, 1) && meet(behind, front, 2)
}

#[test]
fn a_supporter_taken_away() {
    each_vehicle(|l, v| {
        let strict = Load { rules: Rules { support: 1.0, ..l.rules }, ..l.clone() };
        for (below, above) in pairs(l, v, stands_on) {
            let mut p = v.clone();
            p.groups.remove(below);
            let above = if above > below { above - 1 } else { above };
            let found = judge(&strict, &p);
            let i = find(&found, Support, above).unwrap_or_else(|| panic!("group {above} has lost its support: {found:?}"));
            assert!(i.value < 1.0);
        }
    });
}

#[test]
fn loaded_in_another_order() {
    each_vehicle(|l, v| {
        let needs = pairs(l, v, |p, q| stands_on(p, q) || hides(p, q));
        for (first, second) in needs {
            assert!(first < second, "the plan itself is in a wrong order");
            // The second one jumps the queue.
            let mut p = v.clone();
            let g = p.groups.remove(second);
            p.groups.insert(first, g);
            let found = judge(l, &p);
            // Either it cannot be put down yet, or it shuts out the one behind it.
            let late = find(&found, LoadOrder, first).is_some_and(|i| i.groups.contains(&(first as u32 + 1)));
            let shut = find(&found, LoadOrder, first + 1).is_some_and(|i| i.groups.contains(&(first as u32)));
            assert!(late || shut, "{first} before {second}: {found:?}");
        }
    });
}

#[test]
fn unloaded_at_an_earlier_stop() {
    let mut n = 0;
    each_vehicle(|l, v| {
        for (inner, outer) in pairs(l, v, |p, q| stands_on(p, q) || hides(p, q)) {
            // The one further in, or below, now leaves at a stop before all the others.
            let mut l = l.clone();
            l.stops.insert(0, Stop { name: "new".into() });
            l.items.iter_mut().for_each(|i| i.stop += 1);
            let g = v.groups[inner];
            l.items[g.item as usize].qty -= g.count();
            l.items.push(Item { stop: 0, qty: g.count(), ..l.items[g.item as usize].clone() });
            let p = changed(v, inner, |k| k.item = l.items.len() as u32 - 1);
            let found = judge(&l, &p);
            let i = find(&found, StopOrder, inner).unwrap_or_else(|| panic!("{inner} is behind {outer}: {found:?}"));
            assert!(i.severity == Error && i.groups.contains(&(outer as u32)));
            // Nobody minds when the order of the stops does not matter.
            l.rules.keep_order = false;
            assert_eq!(find(&judge(&l, &p), StopOrder, inner).map(|i| i.severity), Some(Note));
            n += 1;
        }
    });
    assert!(n > 75, "{n}");
}

#[test]
fn weaker_goods() {
    let mut n = 0;
    each_vehicle(|l, v| {
        let all = naive::pieces(l, v);
        let on_top = naive::stand(&all, l.rules.gap, naive::level(l)).on_top;
        for (k, it) in l.items.iter().enumerate() {
            let mine = |p: &naive::Piece| v.groups[p.group as usize].item as usize == k;
            let most = all.iter().zip(&on_top).filter(|p| mine(p.0)).map(|p| *p.1).fold(0.0, f64::max);
            if most == 0.0 {
                continue;
            }
            n += 1;
            let mut l = l.clone();
            // Just enough is enough.
            l.items[k].top_load = Some(most);
            assert!(judge(&l, v).iter().all(|i| i.code != Crushed));
            l.items[k].top_load = Some(most * 0.999);
            let found = judge(&l, v);
            let worst = found.iter().filter(|i| i.code == Crushed).map(|i| i.value).fold(0.0, f64::max);
            assert!((worst - most).abs() < 1e-6, "{it:?} carries {most}: {found:?}");
            // Heavier goods above do the same damage.
            l.items[k].top_load = Some(most);
            l.items.iter_mut().for_each(|i| i.weight *= 1.001);
            assert!(judge(&l, v).iter().any(|i| i.code == Crushed));
        }
    });
    assert!(n >= 6, "{n}");
}

#[test]
fn not_meant_to_be_stacked() {
    each_group(|l, v, g| {
        let mut l = l.clone();
        let k = v.groups[g];
        l.items[k.item as usize].floor_only = true;
        let highest = k.pos[2] + k.unit[2] * (k.n[2] as i32 - 1);
        let found = judge(&l, v);
        if highest > 0 {
            must_find(&found, Floor, Error, &[g], highest as f64);
        } else {
            assert_eq!(find(&found, Floor, g), None);
        }
    });
}

#[test]
fn another_vehicle() {
    each_vehicle(|l, v| {
        let end = |g: &Group, axis: usize| g.pos[axis] + g.dim()[axis] - if axis < 2 { l.rules.gap } else { 0 };
        for axis in 0..3 {
            let used = v.groups.iter().map(|g| end(g, axis)).max().unwrap();
            let with = |d: i32| {
                let mut l = l.clone();
                l.fleet[0].vehicle.inner[axis] = d;
                verify::check(&l, v)
            };
            assert!(with(used).iter().all(|i| i.code != Outside));
            for (g, k) in v.groups.iter().enumerate() {
                let found = with(used - 1);
                assert_eq!(find(&found, Outside, g).map(|i| i.value), (end(k, axis) == used).then_some(1.0));
            }
        }
        // Narrower doors.
        let highest = v.groups.iter().map(|g| g.unit[2]).max().unwrap();
        let mut l = l.clone();
        for h in [highest, highest - 1] {
            l.fleet[0].vehicle.door = Some([l.fleet[0].vehicle.inner[1], h]);
            let found = verify::check(&l, v);
            for (g, k) in v.groups.iter().enumerate() {
                assert_eq!(find(&found, Door, g).map(|i| (i.value, i.limit)), (k.unit[2] > h).then_some((k.unit[2] as f64, h as f64)));
            }
        }
        // No such vehicle.
        let found = verify::check(&l, &VehiclePlan { fleet: 1, ..v.clone() });
        must_find(&found, Outside, Error, &(0..v.groups.len()).collect::<Vec<_>>(), 0.0);
    });
}

#[test]
fn a_part_of_the_hold_is_gone() {
    each_group(|l, v, g| {
        let mut l = l.clone();
        // One cubic decimetre in the middle of a piece.
        let k = v.groups[g];
        let at = [0, 1, 2].map(|a| k.pos[a] + (k.unit[a] - if a < 2 { l.rules.gap } else { 0 }) / 2);
        l.fleet[0].vehicle.blocked.push([at[0], at[1], at[2], 1, 1, 1]);
        let found = judge(&l, v);
        let i = find(&found, Blocked, g).expect("group stands in a blocked part");
        assert!(i.severity == Error && i.value >= 1.0);
        assert_eq!(found.iter().filter(|i| i.code == Blocked).count(), 1);
    });
}

#[test]
fn heavier_than_allowed() {
    each_vehicle(|l, v| {
        let set = |f: &dyn Fn(&mut Vehicle)| {
            let mut l = l.clone();
            f(&mut l.fleet[0].vehicle);
            verify::check(&l, v)
        };
        let kg = v.stats.weight;
        assert!(set(&|v| v.payload = kg).iter().all(|i| i.code != Weight));
        must_find(&set(&|v| v.payload = kg - 1.0), Weight, Error, &[], kg);
        for a in &v.stats.axles {
            for by in [0.0, 1.0] {
                let found = set(&|v| {
                    let Axles::Semi { max_steer, max_drive, max_group, max_kingpin, max_gross, .. } = &mut v.axles else { unreachable!() };
                    let max = match a.group {
                        AxleGroup::Steer => max_steer,
                        AxleGroup::Drive => max_drive,
                        AxleGroup::Trailer => max_group,
                        AxleGroup::Kingpin => max_kingpin.as_mut().unwrap(),
                        AxleGroup::Gross => max_gross,
                        _ => unreachable!(),
                    };
                    *max = a.load - by;
                });
                let hit = found.iter().find(|i| i.code == Axle);
                assert_eq!(hit.map(|i| (i.axle, i.limit)), (by > 0.0).then_some((Some(a.group), a.load - by)));
            }
        }
    });
}

/// Damage to the plan as a whole, one field at a time.
#[test]
fn the_books_do_not_balance() {
    for (l, p) in plans() {
        let faults = |f: &dyn Fn(&mut Load, &mut Plan)| {
            let (mut l, mut p) = (l.clone(), p.clone());
            f(&mut l, &mut p);
            verify::check_plan(&l, &p).faults
        };
        assert_eq!(faults(&|_, _| {}), []);

        // Pieces lost, invented, or on two lists at once.
        let ordered = l.items[0].qty;
        let count = |ordered, loaded, left| vec![Fault::Count(verify::Count { item: 0, ordered, loaded, left })];
        let n = ordered as u64;
        assert_eq!(faults(&|l, _| l.items[0].qty += 1), count(n + 1, n, 0));
        assert_eq!(faults(&|l, _| l.items[0].qty -= 1), count(n - 1, n, 0));
        let left = |qty, reason| Leftover { item: 0, qty, reason };
        assert_eq!(faults(&|_, p| p.left.push(left(3, LeftReason::NoRoom))), count(n, n, 3));
        assert_eq!(faults(&|_, p| p.left.push(Leftover { item: 99, ..left(1, LeftReason::TooBig) })).len(), 1);

        // It is not too heavy.
        let found = faults(&|l, p| {
            l.items[0].qty += 1;
            p.left.push(left(1, LeftReason::TooHeavy));
        });
        assert_eq!(found, [Fault::Reason { item: 0, reason: LeftReason::TooHeavy }]);

        // More vehicles than there are.
        let used = p.vehicles.len() as u32;
        assert_eq!(faults(&|l, _| l.fleet[0].count = Some(used)), []);
        assert_eq!(faults(&|l, _| l.fleet[0].count = Some(used - 1)), [Fault::Fleet { fleet: 0, used, count: used - 1 }]);

        // Every figure of every vehicle.
        for v in 0..p.vehicles.len() {
            type Spoil = fn(&mut Stats);
            let figures: [(&str, Spoil); 10] = [
                ("pieces", |s| s.pieces += 1),
                ("volume", |s| s.volume += 0.01),
                ("fill", |s| s.fill *= 1.01),
                ("weight", |s| s.weight += 1.0),
                ("weightFill", |s| s.weight_fill += 0.01),
                ("length", |s| s.length -= 1),
                ("cog.x", |s| s.cog[0] += 0.1),
                ("cog.y", |s| s.cog[1] += 0.1),
                ("cog.z", |s| s.cog[2] += 0.1),
                ("axles", |s| s.axles.push(AxleLoad { group: AxleGroup::Rear, x: 0.0, axles: 1, empty: 0.0, load: 0.0, max: 0.0 })),
            ];
            for (name, spoil) in figures {
                let found = faults(&|_, p| spoil(&mut p.vehicles[v].stats));
                let [Fault::Figure { vehicle, name: named, .. }] = &found[..] else { panic!("{name}: {found:?}") };
                assert_eq!((*vehicle as usize, named.as_str()), (v, name));
            }
            for a in 0..p.vehicles[v].stats.axles.len() {
                let found = faults(&|_, p| p.vehicles[v].stats.axles[a].load += 10.0);
                assert!(matches!(&found[..], [Fault::Figure { name, .. }] if name.starts_with("axles.")), "{found:?}");
            }
        }
    }
}

/// The pieces of one item are spread over several vehicles: the vehicle on which there are
/// too many is the one that is blamed.
#[test]
fn too_many_on_the_last_vehicle() {
    let l = load(vec![item([10, 10, 10], 1.0, 5)], vehicle([20, 10, 10]));
    let two = |n| plan(vec![group(0, [0; 3], [10; 3], [n, 1, 1])]);
    let p = Plan { vehicles: vec![two(2), two(2), two(2)], left: vec![] };
    let r = verify::check_plan(&l, &p);
    let blamed: Vec<_> = r.errors().map(|(v, i)| (v, i.code, i.value, i.limit)).collect();
    assert_eq!(blamed, [(2, TooMany, 6.0, 5.0)]);
    assert!(!r.is_ok());
}
