//! Plans that were wrong once, judged by the independent checker.

use crate::kit::*;
use loadplan_core::model::*;
use loadplan_core::planner::{Invalid, Planner};
use loadplan_core::verify;

/// Room kept between goods must not make them carry more.
#[test]
fn a_gap_does_not_make_goods_stronger() {
    // Two boxes on top weigh 21 kg, 5 % more than the lowest one takes.
    let boxes = Item { top_load: Some(20.0), turn: Turn::Upright, ..item([300, 300, 100], 10.5, 9) };
    let mut l = load(vec![boxes], vehicle([300, 300, 300]));
    for gap in [0, 10] {
        l.rules.gap = gap;
        let p = planned(&l, 0, 200);
        must_be_ok(&l, &p);
        assert!(p.vehicles.iter().all(|v| v.stats.pieces <= 2));
    }
}

/// The planner pushes a heavy load back until the driven axle is just legal. Just legal
/// has to mean legal, with whole millimetres and with a gap between the pallets.
#[test]
fn a_load_pushed_to_the_limit_of_an_axle_stays_inside_it() {
    for gap in [0, 5, 50] {
        for kg in (1_300..1_700).step_by(50) {
            let mut l = load(vec![Item { turn: Turn::Fixed, ..item([1200, 800, 1000], kg as f64, 10) }], semi());
            l.rules.gap = gap;
            let p = planned(&l, 0, 60);
            assert_eq!(loaded(&p), 10, "gap {gap}, {kg} kg");
            must_be_ok(&l, &p);
        }
    }
}

/// Levelling the load must not put goods of a later stop in front of an earlier one.
#[test]
fn a_levelled_load_can_still_be_unloaded_in_order() {
    let l = load(
        vec![
            Item { stop: 0, turn: Turn::Upright, ..item([767, 567, 477], 1.0, 1) },
            Item { stop: 1, turn: Turn::Fixed, ..item([1168, 768, 1339], 1.0, 4) },
        ],
        vehicle([13_567, 2_447, 2_567]),
    );
    for seed in 0..8 {
        must_be_ok(&l, &planned(&l, seed, 50));
    }
}

/// A load that does not fill the width was left against a side wall, and the planner's own
/// checker then warned about the balance.
#[test]
fn a_heavy_load_that_is_narrow_stands_in_the_middle() {
    let piece = Item { turn: Turn::Fixed, ..item([3000, 2000, 900], 14_000.0, 1) };
    let row = Item { turn: Turn::Fixed, top_load: Some(0.0), ..item([1200, 1800, 1200], 900.0, 6) };
    for goods in [piece, row] {
        for gap in [0, 20] {
            let mut l = load(vec![goods.clone()], semi());
            l.rules.gap = gap;
            let p = planned(&l, 0, 60);
            must_be_ok(&l, &p);
            let v = &p.vehicles[0];
            assert!(v.stats.issues.iter().all(|i| i.code != IssueCode::SideBalance), "{:?}", v.stats.issues);
            let off = v.stats.cog[1] - l.fleet[0].vehicle.inner[1] as f64 / 2.0;
            assert!(off.abs() <= 1.0, "gap {gap}: {off}");
        }
    }
}

/// The same load with a single vehicle.
fn only_one(mut l: Load) -> Load {
    l.fleet[0].count = Some(1);
    l
}

/// The search only frowns at axle loads over the limit, so the planner has to take off what
/// is too much. Every plan it shows on the way counts, not only the last one.
#[test]
fn no_plan_overloads_an_axle() {
    let pallets = |kg: f64, qty| Item { turn: Turn::Upright, ..item([1200, 800, 1500], kg, qty) };
    let cartons = Item { turn: Turn::Any, ..item([600, 400, 300], 9.0, 200) };
    for goods in
        [vec![pallets(1_100.0, 24)], vec![pallets(1_400.0, 12), cartons.clone()], vec![pallets(300.0, 30), pallets(2_500.0, 4), cartons]]
    {
        let l = load(goods, weak_axles());
        for (l, seed) in [(l.clone(), 0), (only_one(l), 1)] {
            let mut p = Planner::new(l.clone(), seed).unwrap();
            for _ in 0..12 {
                run(&mut p, 25);
                if let Some(plan) = p.plan() {
                    must_be_ok(&l, plan);
                    assert!(loaded(plan) > 0);
                }
            }
        }
    }
}

/// A chassis can be overloaded as a whole although payload and axles are fine.
#[test]
fn the_gross_weight_limits_the_payload() {
    let mut v = semi();
    let Axles::Semi { max_gross, .. } = &mut v.axles else { unreachable!() };
    *max_gross = 30_000.0;
    let mut l = only_one(load(vec![item([1200, 800, 1000], 700.0, 30)], v));
    let p = planned(&l, 0, 60);
    must_be_ok(&l, &p);
    // 15.5 t are left for goods.
    assert_eq!(loaded(&p), 22);
    l.rules.use_axles = false;
    assert_eq!(loaded(&planned(&l, 0, 60)), 30);
}

/// One piece alone that no position makes legal is too heavy, not a reason to try one
/// vehicle after the other.
#[test]
fn a_piece_that_is_too_heavy_for_the_axles_is_refused() {
    let l = load(vec![item([3_000, 2_000, 1_000], 18_000.0, 2), item([1_200, 800, 1_000], 100.0, 2)], weak_axles());
    let p = planned(&l, 0, 60);
    must_be_ok(&l, &p);
    assert_eq!(p.left, [Leftover { item: 0, qty: 2, reason: LeftReason::TooHeavy }]);
    assert_eq!(p.vehicles.len(), 1);
}

/// The trailer could take this machine near its front wall only, and a container that is
/// loaded like that must not be lifted.
#[test]
fn what_would_have_to_stand_at_the_end_of_a_container_is_too_heavy() {
    let mut l = load(vec![item([1_200, 1_200, 1_200], 10_000.0, 1)], semi());
    let v = &mut l.fleet[0].vehicle;
    let Axles::Semi { max_group, .. } = &mut v.axles else { unreachable!() };
    *max_group = 9_500.0;
    // On a trailer of the same make it may stand at the front.
    let p = planned(&l, 0, 30);
    must_be_ok(&l, &p);
    assert_eq!(loaded(&p), 1);
    l.fleet[0].vehicle.kind = VehicleKind::Container;
    let p = planned(&l, 0, 30);
    must_be_ok(&l, &p);
    assert_eq!(p.left, [Leftover { item: 0, qty: 1, reason: LeftReason::TooHeavy }]);
    // Without rules for the axles nobody asks for that.
    l.rules.use_axles = false;
    assert_eq!(loaded(&planned(&l, 0, 30)), 1);
}

#[test]
fn hundreds_of_stops_are_kept_apart() {
    // Goods for 60 of 300 stops, the first and the last among them.
    let stop = |i: u32| i * 299 / 59;
    let goods = (0..60).map(|i| Item { stop: stop(i), turn: Turn::Upright, ..item([400, 600, 500], 5.0, 2) }).collect();
    let mut l = load(goods, vehicle([13_600, 2_480, 2_700]));
    l.stops = (0..300).map(|i| Stop { name: i.to_string() }).collect();
    let p = planned(&l, 0, 40);
    must_be_ok(&l, &p);
    assert_eq!(loaded(&p), 120);
    // Goods for more stops than the engine can tell apart are refused, not mixed up.
    l.items = (0..300).map(|stop| Item { stop, ..item([100, 100, 100], 1.0, 1) }).collect();
    assert_eq!(Planner::new(l, 0).err(), Some(Invalid::TooMany));
}

/// There are only a few ways to put large boxes into a small hold. When all have been seen,
/// the planner says so instead of heating the room.
#[test]
fn the_planner_stops_when_nothing_is_left_to_try() {
    let big = |qty| only_one(load(vec![item([1200, 800, 1000], 100.0, qty)], vehicle([2400, 1700, 1100])));
    // Four fit. The rest stays behind for good.
    let l = big(6);
    let p = run_to_the_end(&mut Planner::new(l.clone(), 0).unwrap(), 20_000);
    must_be_ok(&l, &p);
    assert_eq!((loaded(&p), p.left[0].qty), (4, 2));
    // The same with a second vehicle, and with everything loaded.
    let mut l = big(10);
    l.fleet[0].count = Some(2);
    assert_eq!(loaded(&run_to_the_end(&mut Planner::new(l, 0).unwrap(), 50_000)), 8);
    assert_eq!(loaded(&run_to_the_end(&mut Planner::new(big(3), 0).unwrap(), 50_000)), 3);
}

/// The goods fill half a trailer. Four vans would cost less, but five are needed, so there is
/// no point in filling vans again and again.
#[test]
fn vehicles_that_are_too_small_are_not_tried_twice() {
    let van = FleetEntry { vehicle: vehicle([4_000, 2_000, 2_000]), count: None, cost: 240.0 };
    let trailer = FleetEntry { vehicle: vehicle([13_600, 2_480, 2_700]), count: None, cost: 1_000.0 };
    let mut l = load(vec![Item { turn: Turn::Upright, ..item([800, 600, 700], 10.0, 200) }], vehicle([1; 3]));
    for (cost, once) in [(240.0, true), (190.0, false)] {
        l.fleet = vec![FleetEntry { cost, ..van.clone() }, trailer.clone()];
        let mut p = Planner::new(l.clone(), 0).unwrap();
        let r = run(&mut p, 5_000);
        let plan = p.plan().unwrap();
        must_be_ok(&l, plan);
        assert_eq!((plan.vehicles.len(), plan.left.len()), (1, 0));
        assert_eq!(r.passes == 1, once, "{r:?}");
    }
}

/// Dozens of equal vehicles are planned as quickly as one.
#[test]
fn a_large_order_repeats_a_good_vehicle() {
    let l = load(vec![item([600, 400, 300], 9.0, 60_000), item([500, 400, 250], 6.0, 20_000)], vehicle([13_600, 2_480, 2_700]));
    let p = planned(&l, 0, 60);
    must_be_ok(&l, &p);
    assert_eq!(loaded(&p), 80_000);
    // 5 320 m3 of goods.
    assert!((59..=64).contains(&p.vehicles.len()), "{} vehicles", p.vehicles.len());
    assert!(p.vehicles.windows(2).filter(|v| v[0].groups == v[1].groups).count() > 50);
}

/// Many lists come without weights. What seems to weigh nothing must not lean on a wheel arch
/// all the same.
#[test]
fn goods_without_weights_do_not_rest_on_wheel_arches() {
    // The flat boxes fit between the arches and end at the same height.
    let mut v = vehicle([4_000, 1_800, 1_600]);
    v.blocked = vec![[0, 0, 0, 2_000, 200, 300], [0, 1_600, 0, 2_000, 200, 300]];
    let mut l = load(vec![item([1_000, 1_400, 300], 0.0, 4), item([1_000, 1_800, 300], 0.0, 12)], v);
    l.rules.support = 0.9;
    for seed in 0..4 {
        let p = planned(&l, seed, 40);
        must_be_ok(&l, &p);
        let bad = |i: &Issue| i.code == IssueCode::Support;
        assert!(!verify::check_plan(&l, &p).vehicles.iter().flatten().any(bad), "seed {seed}");
    }
}

/// Values that would overflow, divide by zero or compare as nothing are refused or harmless.
#[test]
fn nonsense_does_not_get_far() {
    let good = || load(vec![item([400, 300, 200], 5.0, 20)], semi());
    let refused = |spoil: &dyn Fn(&mut Load), why: Invalid| {
        let mut l = good();
        spoil(&mut l);
        assert_eq!(Planner::new(l, 0).err(), Some(why));
    };
    refused(&|l| l.rules.gap = i32::MAX, Invalid::Gap);
    for cost in [f64::NAN, f64::INFINITY, -1.0] {
        refused(&|l| l.fleet[0].cost = cost, Invalid::Vehicle(0));
    }
    for kg in [f64::NAN, -1.0, 1e300] {
        refused(&|l| l.items[0].weight = kg, Invalid::Item(0));
    }
    let rigid = |front, rear, max_front| Axles::Rigid {
        front,
        rear,
        tare_front: 3_000.0,
        tare_rear: 2_000.0,
        max_front,
        max_rear: 10_000.0,
        max_gross: 16_000.0,
        front_axles: 1,
        rear_axles: u32::MAX,
        least_drive: 0.25,
    };
    for axles in [
        rigid(500.0, 500.0, 7_000.0),
        rigid(f64::NAN, 4_000.0, 7_000.0),
        rigid(4_000.0, -1_000.0, 7_000.0),
        rigid(-1_000.0, 4_000.0, 2_900.0),
    ] {
        refused(&|l| l.fleet[0].vehicle.axles = axles.clone(), Invalid::Vehicle(0));
        // Nobody asked for the axles, so they do no harm, and no figures are made up.
        let mut l = good();
        l.fleet[0].vehicle.axles = axles;
        l.rules.use_axles = false;
        let p = planned(&l, 0, 20);
        assert_eq!(loaded(&p), 20);
        assert!(p.vehicles[0].stats.axles.iter().all(|a| a.load.is_finite()));
        assert!(verify::check_plan(&l, &p).faults.is_empty());
    }
    // Blocked parts that reach out of the hold, or nowhere.
    let mut l = good();
    l.fleet[0].vehicle.blocked = vec![
        [2_000, 0, 0, i32::MAX, i32::MAX, i32::MAX],
        [-500, -500, -500, 700, 10_000, 700],
        [i32::MIN, 0, 0, 5, 5, 5],
        [1_000, 0, 0, -3, 40, 40],
    ];
    let p = planned(&l, 0, 40);
    must_be_ok(&l, &p);
    assert_eq!(loaded(&p), 20);
}

/// A crew cannot turn a crate inside a hold that is narrower than its diagonal, and must
/// not turn one that has to keep its direction.
#[test]
fn the_doors_decide_how_goods_lie() {
    let mut v = vehicle([4_000, 1_700, 1_800]);
    v.door = Some([1_300, 1_750]);
    let wide = [1_000, 1_500, 1_000];
    assert!(!v.passes_door(&wide) && v.passes_door(&[1_500, 1_000, 1_000]) && v.passes_door(&[900, 1_350, 1_000]));
    for turn in [Turn::Fixed, Turn::Upright, Turn::Any] {
        let l = load(vec![Item { turn, ..item(wide, 10.0, 2) }], v.clone());
        let p = planned(&l, 0, 30);
        must_be_ok(&l, &p);
        assert_eq!(loaded(&p), if turn == Turn::Fixed { 0 } else { 2 });
    }
}

/// The figures of a plan carry what a person has to know, and nothing else does.
#[test]
fn plans_come_with_their_issues() {
    // A heavy and a light box fill the floor side by side: nothing can be moved to the middle.
    let floor = |kg| Item { floor_only: true, turn: Turn::Fixed, ..item([1_000, 1_200, 500], kg, 1) };
    let l = load(vec![floor(800.0), floor(100.0)], vehicle([1_200, 2_400, 2_000]));
    let p = planned(&l, 0, 30);
    let v = &p.vehicles[0];
    assert_eq!(v.stats.issues.iter().map(|k| k.code).collect::<Vec<_>>(), [IssueCode::SideBalance]);
    assert_eq!(v.stats.issues, verify::check(&l, v));
}
