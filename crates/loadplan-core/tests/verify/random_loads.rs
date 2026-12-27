//! Random loads go through the planner, and every plan it shows is judged.
//!
//! The same is done at a larger scale by `loadplan fuzz`; here the loads are small so that
//! proptest can shrink what fails.

use crate::kit::*;
use loadplan_core::geom::Cuboid;
use loadplan_core::model::*;
use loadplan_core::planner::{Phase, Planner};
use loadplan_core::{order, verify};
use proptest::prelude::*;

fn items() -> impl Strategy<Value = Vec<Item>> {
    let turn = prop::sample::select(vec![Turn::Any, Turn::Upright, Turn::Fixed]);
    let one = ([1..13i32, 1..13i32, 1..13i32], 0..400i32, 1..25u32, turn, prop::option::of(0..600i32), prop::bool::weighted(0.1), 0..4u32);
    let make = |(size, tenths, qty, turn, top, floor_only, stop)| Item {
        turn,
        top_load: Option::map(top, |t: i32| t as f64 / 10.0),
        floor_only,
        stop,
        ..item(size, tenths as f64 / 10.0, qty)
    };
    prop::collection::vec(one.prop_map(make), 1..6)
}

fn axles() -> impl Strategy<Value = Axles> {
    let rigid = (-20..1i32, 5..60i32, 1..500i32, 1..500i32).prop_map(|(front, rear, more_front, more_rear)| Axles::Rigid {
        front: front as f64,
        rear: rear as f64,
        tare_front: 100.0,
        tare_rear: 80.0,
        max_front: 100.0 + more_front as f64,
        max_rear: 80.0 + more_rear as f64,
        max_gross: 180.0 + (more_front + more_rear) as f64 * 0.9,
        front_axles: 1,
        rear_axles: 1,
        least_drive: if more_rear % 3 == 0 { 0.25 } else { 0.0 },
    });
    let semi = (0..8i32, 12..45i32, 0..4i32, 1..400i32).prop_map(|(kingpin, group, fifth, more)| Axles::Semi {
        kingpin: kingpin as f64,
        group: group as f64,
        wheelbase: 11.0,
        fifth: fifth as f64,
        tare_steer: 50.0,
        tare_drive: 40.0,
        tare_group: 60.0,
        max_steer: 90.0,
        max_drive: 40.0 + more as f64,
        max_group: 60.0 + 1.5 * more as f64,
        tare_kingpin: if more % 4 == 0 { 15.0 } else { 0.0 },
        max_kingpin: if more % 2 == 0 { Some(more as f64) } else { None },
        max_gross: 150.0 + 2.0 * more as f64,
        group_axles: 3,
        drive_axles: 1,
        least_drive: if more % 3 == 0 { 0.25 } else { 0.0 },
    });
    prop_oneof![2 => Just(Axles::None), 1 => rigid, 1 => semi]
}

fn fleet() -> impl Strategy<Value = Vec<FleetEntry>> {
    let door = prop::option::weighted(0.3, [2..26i32, 2..26i32]);
    let blocked = prop::collection::vec([-2..40i32, -2..25i32, -2..10i32, 0..8i32, 0..8i32, 0..8i32], 0..3);
    let kind = prop::sample::select(vec![VehicleKind::Rigid, VehicleKind::Van, VehicleKind::Semi, VehicleKind::Container]);
    let one = ([3..41i32, 2..26i32, 2..26i32], door, blocked, kind, axles(), 1..2_000i32, prop::option::of(1..4u32), 0..4i32);
    let make = |(inner, door, blocked, kind, axles, payload, count, cost)| FleetEntry {
        vehicle: Vehicle { door, blocked, kind, axles, payload: payload as f64, ..vehicle(inner) },
        count,
        cost: cost as f64,
    };
    prop::collection::vec(one.prop_map(make), 1..3)
}

pub fn loads() -> impl Strategy<Value = Load> {
    let gap = prop_oneof![3 => Just(0), 1 => 1..4i32];
    (items(), fleet(), gap, any::<bool>(), any::<bool>()).prop_map(|(items, fleet, gap, keep_order, use_axles)| Load {
        name: String::new(),
        items,
        stops: (0..4).map(|i| Stop { name: i.to_string() }).collect(),
        fleet,
        rules: Rules { gap, keep_order, use_axles, ..Rules::default() },
    })
}

/// A block as a person might leave it: which goods, how they lie, where, how many, and
/// whether they come to rest on what is below or stay where they are, in the air or not.
type Draw = (usize, usize, [i32; 3], [u32; 3], bool);

/// Vehicles started by hand, as index of the vehicle and blocks. Mostly none.
fn by_hand() -> impl Strategy<Value = Vec<(usize, Vec<Draw>)>> {
    let at = [-1..40i32, -1..25i32, 0..12i32];
    let draw = (0..6usize, 0..6usize, at, [1..4u32, 1..3u32, 1..3u32], prop::bool::weighted(0.8));
    let one = (0..2usize, prop::collection::vec(draw, 0..6));
    prop_oneof![1 => Just(vec![]), 2 => prop::collection::vec(one, 1..3)]
}

/// Puts the blocks into vehicles, as far as there are goods for them.
fn started(load: &Load, by_hand: &[(usize, Vec<Draw>)]) -> Vec<Loaded> {
    let mut left: Vec<u32> = load.items.iter().map(|i| i.qty).collect();
    let vehicle = |(fleet, draws): &(usize, Vec<Draw>)| {
        let mut groups: Vec<Group> = Vec::new();
        for &(k, turn, mut pos, mut n, drops) in draws {
            let item = k % load.items.len();
            let ways = load.items[item].orientations();
            let [l, w, h] = ways[turn % ways.len()];
            n = if n[0] * n[1] * n[2] > left[item] { [1; 3] } else { n };
            if left[item] == 0 {
                continue;
            }
            left[item] -= n[0] * n[1] * n[2];
            let mut g = Group { item: item as u32, pos, unit: [l + load.rules.gap, w + load.rules.gap, h], n };
            if drops {
                let c = Cuboid::at(g.pos, g.dim());
                let below = groups.iter().map(|o| Cuboid::at(o.pos, o.dim())).filter(|o| o.footprint_overlap(&c) > 0);
                pos[2] = below.map(|o| o.b[2]).max().unwrap_or(0);
                g.pos = pos;
            }
            groups.push(g);
        }
        Loaded { fleet: (fleet % load.fleet.len()) as u32, groups }
    };
    by_hand.iter().map(vehicle).collect()
}

/// Everything that is wrong with a plan, apart from what the user asked not to look at and
/// from what a person did.
fn wrong(load: &Load, loaded: &[Loaded], plan: &Plan) -> Vec<String> {
    let mut r = verify::check_plan(load, plan);
    let mut out: Vec<String> = r.faults.iter().map(|f| format!("{f:?}")).collect();
    if plan.vehicles.len() < loaded.len() {
        out.push("a vehicle started by hand is missing".into());
    }
    for ((l, v), issues) in loaded.iter().zip(&plan.vehicles).zip(&mut r.vehicles) {
        let there = boxes(&v.groups);
        if v.fleet != l.fleet || !boxes(&l.groups).iter().all(|b| there.contains(b)) {
            out.push(format!("{l:?} became {v:?}"));
        }
        *issues = verify::check_added(load, v, &l.groups);
    }
    let ignored = |k: &Issue| !load.rules.use_axles && matches!(k.code, IssueCode::Axle | IssueCode::AxleLight | IssueCode::LengthBalance);
    // What is not fully supported or stands too close is a warning to people, and a mistake
    // for a planner that promises neither happens.
    let sloppy = |k: &Issue| matches!(k.code, IssueCode::Support | IssueCode::Overlap);
    let issues = r.vehicles.iter().flatten().filter(|k| (k.severity == Severity::Error || sloppy(k)) && !ignored(k));
    out.extend(issues.map(|k| format!("{k:?}")));
    out
}

/// Runs a planner to `steps` in slices and judges everything it shows on the way.
fn watched(load: &Load, loaded: &[Loaded], seed: u64, steps: u32) -> Result<Option<Plan>, TestCaseError> {
    let Ok(mut p) = Planner::with_loaded(load.clone(), loaded.to_vec(), seed) else { return Ok(None) };
    let mut spent = 0;
    while spent < steps || p.plan().is_none() {
        let r = run(&mut p, 10);
        spent += 10;
        if let Some(plan) = p.plan().filter(|_| r.improved) {
            prop_assert_eq!(wrong(load, loaded, plan), Vec::<String>::new());
        }
        if r.phase == Phase::Done {
            break;
        }
        prop_assert!(spent < 200_000, "no plan after {} steps", spent);
    }
    Ok(p.plan().cloned())
}

proptest! {
    #![proptest_config(cases(300))]

    #[test]
    fn plans_are_right_and_repeatable(load in loads(), by_hand in by_hand(), seed in 0..8u64, steps in prop::sample::select(vec![20u32, 100, 400])) {
        let loaded = started(&load, &by_hand);
        let first = watched(&load, &loaded, seed, steps)?;
        prop_assert_eq!(&watched(&load, &loaded, seed, steps)?, &first);
        // Another unit of length must not matter to a planner that calculates in whole ones.
        let mut large = load.clone();
        for f in 0..load.fleet.len() {
            let nothing = VehiclePlan { fleet: f as u32, ..VehiclePlan::default() };
            large.fleet[f] = scaled(&load, &nothing, 7).0.fleet[f].clone();
        }
        large.rules.gap *= 7;
        large.items.iter_mut().for_each(|i| i.size = i.size.map(|d| d * 7));
        let mut large_loaded = loaded.clone();
        for g in large_loaded.iter_mut().flat_map(|l| &mut l.groups) {
            (g.pos, g.unit) = (g.pos.map(|d| d * 7), g.unit.map(|d| d * 7));
        }
        let same = watched(&large, &large_loaded, seed, steps)?;
        prop_assert_eq!(same.is_some(), first.is_some());

        // Whoever knows the plan starts from it and only ever gets better.
        if let Some(plan) = first {
            let mut p = Planner::with_loaded(load.clone(), loaded.clone(), seed + 1).unwrap();
            prop_assert!(p.know(&plan), "its own plan is refused: {:?}", plan);
            prop_assert_eq!(p.plan(), Some(&plan));
            let before = p.score().unwrap();
            let r = run(&mut p, 50);
            prop_assert!(p.score().unwrap() < before || !r.improved);
            prop_assert_eq!(wrong(&load, &loaded, p.plan().unwrap()), Vec::<String>::new());
        }
    }
}

/// Boxes that do not overlap, dropped one after the other.
fn piles() -> impl Strategy<Value = Vec<Group>> {
    let one = ([0..9i32, 0..6i32], [1..7i32, 1..6i32, 1..5i32], [1..4u32, 1..3u32, 1..3u32]);
    prop::collection::vec(one, 1..14).prop_map(|draws| {
        let mut out: Vec<Group> = Vec::new();
        for (k, (at, unit, n)) in draws.into_iter().enumerate() {
            let mut g = Group { item: k as u32 % 3, pos: [at[0], at[1], 0], unit, n };
            // The same goods have to have the same size.
            if let Some(o) = out.iter().find(|o| o.item == g.item) {
                g.unit = o.unit;
            }
            let c = Cuboid::at(g.pos, g.dim());
            let on = out.iter().map(|o| Cuboid::at(o.pos, o.dim())).filter(|o| o.footprint_overlap(&c) > 0);
            g.pos[2] = on.map(|o| o.b[2]).max().unwrap_or(0);
            out.push(g);
        }
        out
    })
}

/// Single boxes of some groups.
fn boxes(groups: &[Group]) -> Vec<(u32, Cuboid)> {
    let mut v: Vec<(u32, Cuboid)> = groups.iter().flat_map(|g| g.pieces().map(|p| (g.item, Cuboid::at(p, g.unit)))).collect();
    v.sort_unstable_by_key(|b| (b.1.a, b.1.b, b.0));
    v
}

/// Whether all boxes can be loaded one by one, stage after stage, in any order.
fn can_be_loaded(all: &[(u32, Cuboid)], stage: &impl Fn(u32) -> u8) -> bool {
    let mut left = all.to_vec();
    while !left.is_empty() {
        let first = left.iter().map(|b| stage(b.0)).min();
        let free = |i: &usize| {
            let b = &left[*i];
            Some(stage(b.0)) == first && left.iter().all(|o| o == b || !order::must_precede(&o.1, &b.1))
        };
        let Some(i) = (0..left.len()).find(free) else { return false };
        left.swap_remove(i);
    }
    true
}

proptest! {
    #![proptest_config(cases(4_000))]

    /// The first boxes of the pile may have been put there by a person, who does not care for
    /// stops or for what can be done.
    #[test]
    fn the_loading_order_can_be_followed(pile in piles(), stages in prop_oneof![Just([0u8; 3]), [0..2u8, 0..2u8, 0..2u8]], by_hand in prop_oneof![Just(0usize), 0..14usize]) {
        let stage = |i: u32| stages[i as usize];
        let (mine, others) = pile.split_at(by_hand.min(pile.len()));
        let out = order::arrange_around(mine.to_vec(), others.to_vec(), stage);
        let (before, after, mine) = (boxes(&pile), boxes(&out), boxes(mine));
        // Nothing moves, nothing loses its support, and nothing that a person did is undone.
        prop_assert!(after.iter().all(|b| before.contains(b)) && mine.iter().all(|b| after.contains(b)));
        for b in &after {
            let ground = |all: &[(u32, Cuboid)]| -> i64 {
                all.iter().filter(|o| o.1.b[2] == b.1.a[2]).map(|o| o.1.footprint_overlap(&b.1)).sum()
            };
            prop_assert_eq!(ground(&after), ground(&before));
        }
        // Every group can be loaded in its turn. Only what is wrong with the goods of the
        // person alone remains, and only between them.
        let (mine_in_order, mine_at_all) = (can_be_loaded(&mine, &stage), can_be_loaded(&mine, &|_| 0));
        let is_mine = |g: &Group| boxes(&[*g]).iter().all(|b| mine.contains(b));
        let waits = |g: &Group, h: &Group| order::must_precede(&Cuboid::at(h.pos, h.dim()), &Cuboid::at(g.pos, g.dim()));
        for (i, g) in out.iter().enumerate() {
            for h in &out[..i] {
                prop_assert!(!waits(h, g) || (!mine_at_all && is_mine(g) && is_mine(h)), "{:?} after {:?}", g, h);
                prop_assert!(!mine_in_order || stage(h.item) <= stage(g.item), "{:?} after {:?}", g, h);
            }
            // Goods only go in before their stage when others of an earlier stage wait for them.
            let later = &out[i + 1..];
            if mine_at_all && later.iter().any(|h| stage(h.item) < stage(g.item)) {
                let mut chain = vec![g];
                let mut k = 0;
                while k < chain.len() {
                    let more: Vec<&Group> = later.iter().filter(|h| waits(h, chain[k]) && !chain.contains(h)).collect();
                    chain.extend(more);
                    k += 1;
                }
                prop_assert!(chain.iter().any(|h| stage(h.item) < stage(g.item)), "nobody waits for {:?}", g);
            }
        }
        let jumps = |a: &(u32, Cuboid), b: &(u32, Cuboid)| {
            stage(a.0) > stage(b.0) && !(mine.contains(a) && mine.contains(b)) && order::must_precede(&a.1, &b.1)
        };
        prop_assert!(!after.iter().any(|a| after.iter().any(|b| jumps(a, b))));
        // Nothing is left out without need.
        let need = before.iter().any(|a| before.iter().any(|b| jumps(a, b)));
        if !need && can_be_loaded(&before, &|_| 0) {
            prop_assert_eq!(after.len(), before.len());
        }
        if mine_in_order {
            prop_assert_eq!(after.len() == before.len(), can_be_loaded(&before, &stage));
        }
    }
}
