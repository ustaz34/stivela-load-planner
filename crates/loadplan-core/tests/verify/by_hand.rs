//! Vehicles that were started by hand, and plans that existed before.

use crate::kit::*;
use loadplan_core::advise;
use loadplan_core::model::*;
use loadplan_core::planner::{Invalid, Planner};
use loadplan_core::verify::{self, check_added};

/// Every piece loaded by hand is where it was put.
fn must_keep(v: &VehiclePlan, by_hand: &[Group]) {
    for g in by_hand {
        for at in g.pieces() {
            let there = v.groups.iter().any(|k| k.item == g.item && k.unit == g.unit && k.pieces().any(|p| p == at));
            assert!(there, "item {} at {at:?} is gone: {:?}", g.item, v.groups);
        }
    }
}

/// People may shut in goods for the first stop. That is for the checker to say; neither the
/// screen nor the planner takes the goods away from them.
#[test]
fn what_was_put_there_by_hand_stays_whatever_is_wrong_with_it() {
    let l = load(vec![item([10, 10, 10], 1.0, 9), Item { stop: 1, ..item([10, 10, 10], 1.0, 9) }], vehicle([60, 20, 10]));
    let by_hand = vec![group(0, [10, 0, 0], [10; 3], [1; 3]), group(1, [20, 0, 0], [10; 3], [1; 3])];
    // On the screen, while blocks are dragged about.
    let v = advise::with_extras(&l, &plan(by_hand.clone()), &[]);
    assert_eq!(v.stats.pieces, 2);
    must_keep(&v, &by_hand);
    // And when the planner puts the other goods around them.
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand.clone() }], 0, 200);
    must_keep(&p.vehicles[0], &by_hand);
    assert!(p.vehicles[0].stats.pieces > 2);
}

/// Nothing that the planner did to a vehicle started by hand is wrong.
#[track_caller]
fn must_add_well(l: &Load, v: &VehiclePlan, by_hand: &[Group]) {
    must_keep(v, by_hand);
    let new: Vec<Issue> = check_added(l, v, by_hand).into_iter().filter(|i| i.severity == Severity::Error).collect();
    assert_eq!(new, [], "{:?}", v.groups);
}

/// The axles take 17.7 t of goods, and only when they are spread well. One pallet that is in
/// place already changes nothing about that.
#[test]
fn goods_around_others_keep_to_the_axle_limits() {
    let mut l = load(vec![Item { turn: Turn::Upright, ..item([1200, 800, 1000], 750.0, 33) }], weak_axles());
    let by_hand = vec![group(0, [0; 3], [1200, 800, 1000], [1; 3])];
    for stops in 1..3 {
        let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand.clone() }], 0, 3_000);
        must_add_well(&l, &p.vehicles[0], &by_hand);
        assert!(p.vehicles[0].stats.pieces >= 20, "{} pallets", p.vehicles[0].stats.pieces);
        // The same with goods for a second stop, which are loaded in a step of their own.
        l.items[0].qty = 16;
        l.items.push(Item { stop: stops, qty: 17, ..l.items[0].clone() });
        l.stops = (0..=stops).map(|i| Stop { name: i.to_string() }).collect();
    }
}

/// A vehicle that was only opened by hand is like any other.
#[test]
fn an_empty_vehicle_is_filled_like_any_other() {
    let pallet = Item { turn: Turn::Upright, ..item([1200, 800, 1000], 750.0, 16) };
    let l = load(vec![pallet.clone(), Item { stop: 1, ..pallet }], weak_axles());
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: vec![] }], 0, 300);
    must_be_ok(&l, &p);
    assert_eq!(p, planned(&l, 0, 300));
}

/// Two axles would have to share what is too much for one of them, if goods could still be
/// moved about. Next to goods loaded by hand they cannot.
#[test]
fn what_is_too_heavy_by_itself_does_not_get_worse() {
    let slab = Item { turn: Turn::Upright, ..item([2400, 1200, 400], 4_000.0, 3) };
    let l = load(vec![slab, Item { turn: Turn::Upright, ..item([1200, 800, 1000], 500.0, 30) }], weak_axles());
    // Twelve tonnes at the doors: far too much for the axles of the trailer.
    let by_hand = vec![group(0, [11_200, 0, 0], [2400, 1200, 400], [1, 1, 3])];
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand.clone() }], 0, 300);
    assert!(verify::check(&l, &p.vehicles[0]).iter().any(|i| i.code == IssueCode::Axle));
    must_add_well(&l, &p.vehicles[0], &by_hand);
}

/// There is only one truck. A second one that was loaded by hand does not exist.
#[test]
fn more_vehicles_than_there_are_cannot_be_loaded_by_hand() {
    let mut l = load(vec![item([400, 300, 200], 5.0, 9)], vehicle([2000, 1000, 1000]));
    let one = |x| Loaded { fleet: 0, groups: vec![group(0, [x, 0, 0], [400, 300, 200], [1; 3])] };
    l.fleet[0].count = Some(1);
    assert!(Planner::with_loaded(l.clone(), vec![one(0)], 0).is_ok());
    assert_eq!(Planner::with_loaded(l.clone(), vec![one(0), one(400)], 0).err(), Some(Invalid::Loaded(1)));
    l.fleet[0].count = Some(2);
    assert!(Planner::with_loaded(l, vec![one(0), one(400)], 0).is_ok());
}

/// Goods may hang in the air, for instance because what was under them has been taken away.
/// Weak goods that just fit below must not be made to hold them up.
#[test]
fn nothing_is_pushed_under_goods_that_hang_in_the_air() {
    let heavy = Item { turn: Turn::Upright, ..item([800, 400, 300], 80.0, 2) };
    let weak = Item { top_load: Some(1.0), turn: Turn::Upright, ..item([400, 400, 300], 1.0, 60) };
    let mut l = load(vec![heavy, weak], vehicle([2000, 800, 600]));
    let on = |z| group(0, [400, 0, z], [800, 400, 300], [1; 3]);
    // Completely, and by half over another box.
    for by_hand in [vec![on(300)], vec![group(0, [0; 3], [800, 400, 300], [1; 3]), on(300)]] {
        for (level, stops) in [(0, 1), (0, 2), (4, 1)] {
            l.rules.level = level;
            // Within the level: what is a little lower would carry as well.
            l.items[1].size[2] = 300 - level;
            l.stops = (0..stops).map(|i| Stop { name: i.to_string() }).collect();
            l.items[1].stop = stops - 1;
            let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand.clone() }], 0, 400);
            must_add_well(&l, &p.vehicles[0], &by_hand);
            assert!(p.vehicles[0].stats.pieces >= 10, "{:?}", p.vehicles[0].groups);
        }
    }
}

/// A box that sticks out over a weak one presses with all of its weight on what is under it.
#[test]
fn goods_that_stick_out_leave_less_strength_below_them() {
    let weak = Item { top_load: Some(50.0), turn: Turn::Upright, ..item([400, 800, 300], 10.0, 1) };
    let wide = Item { turn: Turn::Upright, ..item([600, 800, 300], 20.0, 1) };
    let l = load(vec![weak, wide, Item { turn: Turn::Upright, ..item([300, 200, 100], 3.0, 60) }], vehicle([600, 800, 800]));
    let by_hand = vec![group(0, [0; 3], [400, 800, 300], [1; 3]), group(1, [0, 0, 300], [600, 800, 300], [1; 3])];
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand.clone() }], 0, 400);
    must_add_well(&l, &p.vehicles[0], &by_hand);
    // One layer makes 44 kg with the wide box, two layers would be too much.
    let on_top = p.vehicles[0].groups.iter().filter(|g| g.pos[2] >= 600).map(|g| g.count()).sum::<u32>();
    assert_eq!(on_top, 8);
}

/// The crate takes 100 kg. A person has put 60 kg on one corner of it, which is fine, but it
/// leaves less for the rest of the lid than the lid is large.
#[test]
fn a_heavy_box_in_one_spot_leaves_less_for_the_rest_of_the_lid() {
    let crate_ = Item { top_load: Some(100.0), turn: Turn::Upright, ..item([1000, 800, 500], 80.0, 1) };
    let small = Item { turn: Turn::Upright, ..item([400, 300, 200], 60.0, 1) };
    let flat = Item { turn: Turn::Upright, ..item([200, 200, 100], 2.0, 100) };
    let mut l = load(vec![crate_, small, flat], vehicle([1000, 800, 1200]));
    let mut by_hand = vec![group(0, [0; 3], [1000, 800, 500], [1; 3]), group(1, [0, 0, 500], [400, 300, 200], [1; 3])];
    let on_lid = |l: &Load, by_hand: &[Group]| {
        let p = planned_around(l, &[Loaded { fleet: 0, groups: by_hand.to_vec() }], 0, 400);
        must_add_well(l, &p.vehicles[0], by_hand);
        p.vehicles[0].groups.iter().filter(|g| g.item == 2 && g.pos[2] >= 500).map(|g| g.count()).sum::<u32>()
    };
    // The weight that is left allows for 20 of them, the free part of the lid for one layer.
    let n = on_lid(&l, &by_hand);
    assert!((15..=20).contains(&n), "{n}");
    // The same crate on top of another one that is no stronger and has 20 kg left.
    (l.items[0].qty, l.items[0].weight, l.items[2].weight) = (2, 20.0, 1.0);
    by_hand.iter_mut().for_each(|g| g.pos[2] += 500);
    by_hand.push(group(0, [0; 3], [1000, 800, 500], [1; 3]));
    l.fleet[0].vehicle.inner[2] = 1700;
    let n = on_lid(&l, &by_hand);
    assert!((15..=20).contains(&n), "{n}");
}

/// After a change of vehicle goods can stand completely outside. They still weigh on it, and
/// the planner cannot use up the payload that they need.
#[test]
fn goods_outside_the_hold_still_count_for_the_payload() {
    let v = Vehicle { payload: 100.0, ..vehicle([1000; 3]) };
    let l = load(vec![item([500; 3], 60.0, 1), item([200; 3], 10.0, 30)], v);
    let by_hand = vec![group(0, [1500, 0, 0], [500; 3], [1; 3])];
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand.clone() }], 0, 200);
    must_add_well(&l, &p.vehicles[0], &by_hand);
    assert_eq!(p.vehicles[0].stats.weight, 100.0);
}

/// Goods above the ceiling press on what is put right under them like all others.
#[test]
fn nothing_fragile_goes_under_goods_above_the_ceiling() {
    let fragile = Item { top_load: Some(0.0), turn: Turn::Upright, ..item([500, 500, 1000], 5.0, 4) };
    let l = load(vec![item([500; 3], 50.0, 1), fragile], vehicle([1000; 3]));
    let by_hand = vec![group(0, [0, 0, 1000], [500; 3], [1; 3])];
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand.clone() }], 0, 200);
    must_add_well(&l, &p.vehicles[0], &by_hand);
    assert_eq!(p.vehicles[0].stats.pieces, 4, "three of the four fragile ones next to it");
}

/// Somebody has opened a vehicle, but nothing that is ordered fits. The plan shows the
/// vehicle and does not come up as something new every time.
#[test]
fn a_plan_without_goods_shows_the_vehicle_and_does_not_get_better() {
    let l = load(vec![item([3000; 3], 10.0, 1)], vehicle([1000; 3]));
    for opened in 0..2 {
        let by_hand = vec![Loaded { fleet: 0, groups: vec![] }; opened];
        let mut p = Planner::with_loaded(l.clone(), by_hand, 0).unwrap();
        assert!(run(&mut p, 10).improved);
        let plan = p.plan().unwrap().clone();
        assert_eq!((plan.vehicles.len(), plan.left.len()), (opened, 1));
        assert!((0..5).all(|_| !run(&mut p, 10).improved));
        assert_eq!(p.plan(), Some(&plan));
    }
}

/// Who switches the axle limits off gets plans that are over them, and can go on with these
/// later.
#[test]
fn a_plan_over_the_axle_limits_can_be_kept_when_these_are_switched_off() {
    let mut l = load(vec![Item { turn: Turn::Upright, ..item([1200, 800, 1000], 750.0, 33) }], weak_axles());
    l.rules.use_axles = false;
    let plan = planned(&l, 0, 100);
    let over = |i: &Issue| i.code == IssueCode::Axle && i.severity == Severity::Error;
    assert!(plan.vehicles[0].stats.issues.iter().any(over));
    assert!(Planner::new(l.clone(), 1).unwrap().know(&plan));
    l.rules.use_axles = true;
    assert!(!Planner::new(l, 1).unwrap().know(&plan));
}

/// The app sorts out goods that have changed their size since they were loaded; other programs
/// may not. The goods stay, the checker says so, and nobody counts them wrong.
#[test]
fn goods_drawn_in_a_wrong_size_are_counted_as_what_they_are() {
    let l = load(vec![item([10, 20, 30], 1.0, 5)], vehicle([100; 3]));
    let by_hand = vec![group(0, [0; 3], [10, 20, 40], [1; 3])];
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand.clone() }], 0, 50);
    must_add_well(&l, &p.vehicles[0], &by_hand);
    let report = verify::check_plan(&l, &p);
    assert_eq!(report.faults, []);
    assert_eq!(report.vehicles[0][0].code, IssueCode::Orientation);
}

/// Goods drawn smaller than the gap between pieces still are where they are: the figures of
/// the planner and those of the checker agree.
#[test]
fn goods_drawn_thinner_than_the_gap_have_their_weight_where_they_are() {
    let mut l = load(vec![item([10, 10, 10], 1.0, 1)], vehicle([100; 3]));
    l.rules.gap = 5;
    let by_hand = vec![group(0, [0; 3], [1, 6, 10], [1; 3])];
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand }], 0, 50);
    assert_eq!(verify::check_plan(&l, &p).faults, []);
    assert_eq!((p.vehicles[0].stats.cog, p.vehicles[0].stats.length), ([0.5, 0.5, 5.0], 1));
}

/// Who asks for a gap after loading by hand gets it between the old goods and the new ones.
#[test]
fn new_goods_keep_the_gap_to_goods_placed_without_one() {
    let mut l = load(vec![Item { turn: Turn::Upright, ..item([100, 100, 100], 1.0, 9) }], vehicle([350, 350, 100]));
    l.rules.gap = 10;
    let by_hand = vec![group(0, [0; 3], [100; 3], [1; 3])];
    let p = planned_around(&l, &[Loaded { fleet: 0, groups: by_hand }], 0, 200);
    assert_eq!(p.vehicles[0].stats.issues, []);
    assert_eq!(p.vehicles[0].stats.pieces, 9);
}

/// A plan from elsewhere with a piece of no size is not taken for sound.
#[test]
fn a_piece_without_a_size_is_not_the_piece_that_was_ordered() {
    let l = load(vec![item([1; 3], 1.0, 1)], vehicle([10; 3]));
    let issues = check(&l, &[group(0, [0; 3], [1, 1, -5], [1; 3])]);
    assert!(issues.iter().any(|i| i.code == IssueCode::Orientation && i.severity == Severity::Error), "{issues:?}");
}

/// Together with the gap, goods can be longer than the longest hold there is.
#[test]
fn a_plan_with_the_longest_goods_is_known_again() {
    let mut l = load(vec![item([999_990, 10, 10], 1.0, 4)], vehicle([999_999, 100, 10]));
    l.rules.gap = 20;
    let p = planned(&l, 0, 50);
    assert_eq!(loaded(&p), 4);
    assert!(Planner::new(l, 1).unwrap().know(&p));
}

/// A plan from yesterday may have been made for other goods by hand, or by somebody else.
#[test]
fn a_known_plan_needs_to_be_right_around_the_goods_loaded_by_hand_too() {
    let l = load(vec![item([400, 300, 200], 5.0, 9)], vehicle([2000, 600, 600]));
    // The first box hangs in the air. That is the choice of whoever put it there.
    let by_hand = vec![group(0, [0, 0, 100], [400, 300, 200], [1; 3])];
    let knows = |more: Group| {
        let mut p = Planner::with_loaded(l.clone(), vec![Loaded { fleet: 0, groups: by_hand.clone() }], 0).unwrap();
        let known = plan([&by_hand[..], &[more]].concat());
        p.know(&Plan { vehicles: vec![known], left: vec![] })
    };
    assert!(knows(group(0, [400, 0, 0], [400, 300, 200], [1; 3])));
    for bad in [[300, 0, 0], [400, 0, 100], [1700, 0, 0], [0, 200, 200]] {
        assert!(!knows(group(0, bad, [400, 300, 200], [1; 3])), "{bad:?}");
    }
}
