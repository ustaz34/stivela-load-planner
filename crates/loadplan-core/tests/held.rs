//! Vehicles that were started by hand: what is in place stays in place, and the planner
//! puts the other goods around it without breaking any rule.

use loadplan_core::geom::{Cuboid, overlap};
use loadplan_core::model::{Group, Load, Loaded, Plan, VehiclePlan};
use loadplan_core::planner::{Invalid, Phase, Planner};
use loadplan_core::verify::check_plan;
use serde_json::{Value, json};

const HOLD: [i32; 3] = [6_000, 2_400, 2_400];

fn item(size: [i32; 3], weight: f64, qty: u32, more: Value) -> Value {
    let mut v = json!({ "name": "x", "size": size, "weight": weight, "qty": qty });
    v.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    v
}

fn load(items: Vec<Value>, count: Value) -> Load {
    let vehicle = json!({ "id": "v", "name": "v", "kind": "container", "inner": HOLD, "payload": 20_000.0 });
    serde_json::from_value(json!({
        "items": items,
        "stops": [{ "name": "first out" }, { "name": "last out" }],
        "fleet": [{ "vehicle": vehicle, "count": count }],
    }))
    .unwrap()
}

fn g(item: u32, pos: [i32; 3], unit: [i32; 3], n: [i32; 3]) -> Group {
    Group { item, pos, unit, n: n.map(|k| k as _) }
}

/// Runs until the planner has nothing left to do, or for `rounds` short steps.
fn plan(load: &Load, loaded: Vec<Loaded>, rounds: u32) -> Plan {
    let mut p = Planner::with_loaded(load.clone(), loaded, 0).unwrap();
    for _ in 0..rounds {
        let mut n = 0;
        let r = p.step(|| {
            n += 1;
            n > 300
        });
        if r.phase == Phase::Done {
            break;
        }
    }
    p.plan().expect("a plan").clone()
}

fn boxes(v: &VehiclePlan) -> Vec<(u32, Cuboid)> {
    let mut out = vec![];
    for g in &v.groups {
        for i in 0..g.n[0] {
            for j in 0..g.n[1] {
                for k in 0..g.n[2] {
                    let at = [i, j, k].map(|q| q as i32);
                    out.push((g.item, Cuboid::at([0, 1, 2].map(|a| g.pos[a] + at[a] * g.unit[a]), g.unit)));
                }
            }
        }
    }
    out
}

/// Nothing overlaps, nothing sticks out, everything stands on the floor or on other goods.
fn sound(v: &VehiclePlan) {
    let b = boxes(v);
    let hold = Cuboid::new([0; 3], HOLD);
    for (i, (_, p)) in b.iter().enumerate() {
        assert!(hold.contains(p), "{p:?} sticks out");
        let under: i64 = b.iter().filter(|(_, q)| q.b[2] == p.a[2]).map(|(_, q)| q.footprint_overlap(p)).sum();
        let foot = (p.b[0] - p.a[0]) as i64 * (p.b[1] - p.a[1]) as i64;
        assert!(p.a[2] == 0 || under == foot, "{p:?} is not supported");
        for (_, q) in &b[i + 1..] {
            assert!(!p.intersects(q), "{p:?} and {q:?} overlap");
        }
    }
}

fn keeps(v: &VehiclePlan, by_hand: &[Group]) {
    let all = boxes(v);
    let mine = boxes(&VehiclePlan { fleet: 0, groups: by_hand.to_vec(), stats: v.stats.clone() });
    for b in mine {
        assert!(all.contains(&b), "{b:?} was moved");
    }
}

fn pieces(p: &Plan) -> u32 {
    p.vehicles.iter().flat_map(|v| &v.groups).map(|g| g.count()).sum()
}

#[test]
fn goods_in_place_stay_and_the_rest_goes_around_them() {
    let l = load(vec![item([600, 400, 400], 10.0, 300, json!({})), item([800, 600, 600], 20.0, 40, json!({}))], json!(1));
    // Two blocks in the middle of the floor, one of them standing askew to any pattern.
    let by_hand = vec![g(1, [2_000, 700, 0], [800, 600, 600], [2, 1, 2]), g(0, [4_100, 0, 0], [400, 600, 400], [1, 3, 2])];
    let p = plan(&l, vec![Loaded { fleet: 0, groups: by_hand.clone() }], 40);
    assert_eq!(p.vehicles.len(), 1);
    sound(&p.vehicles[0]);
    keeps(&p.vehicles[0], &by_hand);
    assert!(p.vehicles[0].stats.fill > 0.6, "{}", p.vehicles[0].stats.fill);
}

#[test]
fn everything_in_place_is_a_finished_plan() {
    let l = load(vec![item([600, 400, 400], 10.0, 24, json!({}))], json!(null));
    let by_hand = vec![g(0, [1_000, 0, 0], [600, 400, 400], [2, 6, 2])];
    let mut p = Planner::with_loaded(l, vec![Loaded { fleet: 0, groups: by_hand.clone() }], 0).unwrap();
    let mut rounds = 0;
    while p.step(|| false).phase != Phase::Done {
        rounds += 1;
        assert!(rounds < 20, "never finishes");
    }
    let p = p.plan().unwrap();
    assert_eq!((p.vehicles.len(), p.left.len(), pieces(p)), (1, 0, 24));
    keeps(&p.vehicles[0], &by_hand);
    assert_eq!(p.vehicles[0].groups[0].pos, [1_000, 0, 0], "not even pushed to the front wall");
}

#[test]
fn a_full_vehicle_and_a_second_one() {
    // The first vehicle holds a single tall piece by hand; the rest is more than it can take.
    let l = load(vec![item([1_200, 800, 1_200], 100.0, 50, json!({}))], json!(null));
    let by_hand = vec![g(0, [4_800, 0, 0], [1_200, 800, 1_200], [1, 1, 1])];
    let p = plan(&l, vec![Loaded { fleet: 0, groups: by_hand.clone() }], 60);
    assert_eq!(pieces(&p), 50);
    assert_eq!(p.vehicles.len(), 2);
    p.vehicles.iter().for_each(sound);
    keeps(&p.vehicles[0], &by_hand);
}

#[test]
fn an_empty_vehicle_chosen_by_hand_is_filled_like_any_other() {
    let l = load(vec![item([600, 400, 400], 10.0, 100, json!({}))], json!(null));
    let p = plan(&l, vec![Loaded { fleet: 0, groups: vec![] }], 40);
    assert_eq!((p.vehicles.len(), pieces(&p)), (1, 100));
    sound(&p.vehicles[0]);
}

#[test]
fn what_is_unloaded_first_keeps_its_way_out() {
    // Item 0 leaves at the first stop, item 1 at the last one.
    let l = load(
        vec![item([600, 400, 400], 10.0, 120, json!({ "stop": 0 })), item([600, 400, 400], 10.0, 120, json!({ "stop": 1 }))],
        json!(1),
    );
    let first = vec![g(0, [2_400, 0, 0], [600, 400, 400], [1, 3, 2])];
    let last = vec![g(1, [2_400, 0, 0], [600, 400, 400], [1, 3, 2])];
    for by_hand in [first, last] {
        let p = plan(&l, vec![Loaded { fleet: 0, groups: by_hand.clone() }], 60);
        let v = &p.vehicles[0];
        sound(v);
        keeps(v, &by_hand);
        assert!(v.stats.pieces > 40, "{}", v.stats.pieces);
        let b = boxes(v);
        for (_, out) in b.iter().filter(|q| q.0 == 0) {
            for (_, stays) in b.iter().filter(|q| q.0 == 1) {
                let in_the_way = stays.a[0] >= out.b[0]
                    && overlap(stays.a[1], stays.b[1], out.a[1], out.b[1]) > 0
                    && overlap(stays.a[2], stays.b[2], out.a[2], out.b[2]) > 0;
                let on_top = stays.a[2] == out.b[2] && stays.footprint_overlap(out) > 0;
                assert!(!in_the_way && !on_top, "{stays:?} shuts in {out:?}");
            }
        }
    }
}

#[test]
fn nothing_too_heavy_goes_on_top_of_goods_in_place() {
    // Item 0 carries 15 kg: one light piece of its own kind, and nothing of item 1.
    let l = load(vec![item([600, 400, 400], 10.0, 30, json!({ "topLoad": 15.0 })), item([600, 400, 400], 40.0, 200, json!({}))], json!(1));
    let by_hand = vec![g(0, [0, 0, 0], [600, 400, 400], [2, 6, 1])];
    let p = plan(&l, vec![Loaded { fleet: 0, groups: by_hand.clone() }], 60);
    let v = &p.vehicles[0];
    sound(v);
    keeps(v, &by_hand);
    let b = boxes(v);
    for (i, low) in b.iter().filter(|q| q.0 == 0) {
        let above = b.iter().filter(|q| q.1.a[2] == low.b[2] && q.1.footprint_overlap(low) > 0);
        for (j, high) in above {
            assert_eq!((*i, *j), (0, 0), "{high:?} is too heavy for {low:?}");
            let third = b.iter().any(|q| q.1.a[2] == high.b[2] && q.1.footprint_overlap(high) > 0);
            assert!(!third || low.a[2] > 0, "a third layer weighs too much for {low:?}");
        }
    }
}

#[test]
fn mistakes_are_refused() {
    let l = load(vec![item([600, 400, 400], 10.0, 5, json!({}))], json!(1));
    let one = |fleet: u32, group: Group| Planner::with_loaded(l.clone(), vec![Loaded { fleet, groups: vec![group] }], 0).err();
    let good = g(0, [0; 3], [600, 400, 400], [5, 1, 1]);
    assert_eq!(one(0, good), None);
    assert_eq!(one(1, good), Some(Invalid::Loaded(0)), "no such vehicle");
    assert_eq!(one(0, Group { item: 3, ..good }), Some(Invalid::Loaded(0)), "no such goods");
    assert_eq!(one(0, g(0, [0; 3], [600, 400, 400], [6, 1, 1])), Some(Invalid::Loaded(0)), "more than there are");
    assert_eq!(one(0, g(0, [-1, 0, 0], [600, 400, 400], [1, 1, 1])), Some(Invalid::Loaded(0)), "outside");
    assert_eq!(one(0, g(0, [0; 3], [0, 400, 400], [1, 1, 1])), Some(Invalid::Loaded(0)), "no size");
}

#[test]
fn a_known_plan_is_the_start_and_never_gets_worse() {
    let l = load(vec![item([600, 400, 400], 10.0, 150, json!({})), item([700, 500, 300], 10.0, 60, json!({}))], json!(null));
    let known = plan(&l, vec![], 60);
    let mut p = Planner::new(l.clone(), 3).unwrap();
    assert!(p.know(&known));
    assert_eq!(p.plan(), Some(&known), "nothing is moved");
    let start = p.score().unwrap();
    for _ in 0..5 {
        let mut n = 0;
        p.step(|| {
            n += 1;
            n > 200
        });
    }
    assert!(p.score().unwrap() <= start);

    // Plans for other goods are refused.
    let mut few = l.clone();
    few.items[0].qty = 10;
    assert!(!Planner::new(few, 0).unwrap().know(&known));
    let mut taller = l.clone();
    taller.items[1].size[2] += 10;
    assert!(!Planner::new(taller, 0).unwrap().know(&known));
    let mut twice = known.clone();
    twice.vehicles[0].groups[0].pos = known.vehicles[0].groups[1].pos;
    assert!(!Planner::new(l.clone(), 0).unwrap().know(&twice), "overlap");
    // With goods held in place, the plan has to contain them.
    let there = vec![known.vehicles[0].groups[0]];
    let elsewhere = vec![Group { pos: [3_333, 0, 0], ..there[0] }];
    let with = |groups: Vec<Group>| Planner::with_loaded(l.clone(), vec![Loaded { fleet: 0, groups }], 0).unwrap().know(&known);
    assert!(with(there));
    assert!(!with(elsewhere));
}

/// Goods put up by hand on the floor, and everything behind x = 2400 taken, so that whatever
/// else comes along has to use what is left in front.
fn walled_in(items: Vec<Value>) -> Load {
    let mut all = vec![item([3_600, 2_400, 2_400], 100.0, 1, json!({ "turn": "fixed" }))];
    all.extend(items);
    let mut l = load(all, json!(1));
    // Goods by hand that already break the balance limits admit nothing that makes it worse,
    // and these tests are about how goods may stand on one another.
    l.rules.use_axles = false;
    l
}

const WALL: [i32; 3] = [3_600, 2_400, 2_400];

/// Where the goods of `item` ended up, having made sure that the checker accepts how they stand.
fn placed(l: &Load, by_hand: &[Group], item: u32) -> Vec<[i32; 3]> {
    let p = plan(l, vec![Loaded { fleet: 0, groups: by_hand.to_vec() }], 40);
    keeps(&p.vehicles[0], by_hand);
    let report = format!("{:?}", check_plan(l, &p));
    assert!(!report.contains("code: Support") && !report.contains("code: Overlap"), "{report}");
    p.vehicles[0].groups.iter().filter(|g| g.item == item).map(|g| g.pos).collect()
}

#[test]
fn goods_lie_across_nearly_level_tops_loaded_by_hand() {
    let fixed = json!({ "turn": "fixed" });
    let mut l = walled_in(vec![
        item([1_200, 2_400, 600], 100.0, 1, fixed.clone()),
        item([1_200, 2_400, 595], 100.0, 1, fixed.clone()),
        item([2_400, 2_400, 500], 50.0, 1, fixed.clone()),
    ]);
    let by_hand = [
        g(0, [2_400, 0, 0], WALL, [1, 1, 1]),
        g(1, [0, 0, 0], [1_200, 2_400, 600], [1, 1, 1]),
        g(2, [1_200, 0, 0], [1_200, 2_400, 595], [1, 1, 1]),
    ];
    for level in [0, 4] {
        l.rules.level = level;
        assert_eq!(placed(&l, &by_hand, 3), Vec::<[i32; 3]>::new(), "level {level}");
    }
    l.rules.level = 5;
    assert_eq!(placed(&l, &by_hand, 3), [[0, 0, 600]], "on the higher of the two");
}

#[test]
fn goods_stick_out_over_goods_loaded_by_hand_as_far_as_the_rule_allows() {
    let fixed = json!({ "turn": "fixed" });
    let mut l = walled_in(vec![item([2_000, 2_400, 600], 100.0, 1, fixed.clone()), item([2_400, 2_400, 500], 50.0, 1, fixed)]);
    let by_hand = [g(0, [2_400, 0, 0], WALL, [1, 1, 1]), g(1, [0, 0, 0], [2_000, 2_400, 600], [1, 1, 1])];
    l.rules.support = 0.9;
    assert_eq!(placed(&l, &by_hand, 2), Vec::<[i32; 3]>::new());
    l.rules.support = 0.8;
    assert_eq!(placed(&l, &by_hand, 2), [[0, 0, 600]]);
}

#[test]
fn nothing_is_pushed_under_an_overhang_built_by_hand_to_prop_it_up() {
    // The box on top sticks out by 400 mm, and a post of that width would just fit under it.
    let fixed = json!({ "turn": "fixed" });
    let mut l = walled_in(vec![
        item([2_000, 2_400, 600], 100.0, 1, fixed.clone()),
        item([2_400, 2_400, 500], 50.0, 1, fixed.clone()),
        item([400, 2_400, 600], 5.0, 1, fixed),
    ]);
    l.rules.support = 0.8;
    let by_hand = [
        g(0, [2_400, 0, 0], WALL, [1, 1, 1]),
        g(1, [0, 0, 0], [2_000, 2_400, 600], [1, 1, 1]),
        g(2, [0, 0, 600], [2_400, 2_400, 500], [1, 1, 1]),
    ];
    let p = plan(&l, vec![Loaded { fleet: 0, groups: by_hand.to_vec() }], 40);
    assert!(p.vehicles[0].groups.iter().all(|g| g.item != 3 || g.pos[2] > 0), "{:?}", p.vehicles[0].groups);
}

#[test]
fn vehicles_opened_by_hand_stay_in_the_plan_when_the_last_one_is_emptied() {
    // Three vehicles are open, one of them loaded. The goods need two, then the planner
    // fills the second again and may well find room for all of the third's goods.
    let load: Load = serde_json::from_value(json!({
        "items": [item([7, 4, 7], 1.0, 7, json!({})), item([7, 7, 7], 1.0, 12, json!({}))],
        "fleet": [{ "vehicle": { "id": "v", "name": "v", "kind": "van", "inner": [19, 11, 14], "payload": 1e6 }, "count": 3 }],
        "rules": { "useAxles": false },
    }))
    .unwrap();
    let by_hand = vec![g(1, [4, 0, 0], [7, 7, 7], [2, 1, 1]), g(1, [0, 0, 0], [7, 7, 7], [1, 3, 2])];
    let loaded = [by_hand, vec![], vec![]].map(|groups| Loaded { fleet: 0, groups });
    let mut planner = Planner::with_loaded(load, loaded.to_vec(), 4).unwrap();
    for _ in 0..5 {
        let mut n = 0;
        planner.step(|| {
            n += 1;
            n >= 300
        });
        assert_eq!(planner.plan().expect("a plan").vehicles.len(), 3);
    }
}

#[test]
fn a_plan_with_one_of_two_pieces_that_lie_in_one_place_has_lost_one() {
    // Nobody can load them like this, but they are both on the vehicle as far as the user
    // is concerned.
    let load = load(vec![item([500, 500, 500], 1.0, 2, json!({}))], json!(1));
    let there = g(0, [0, 0, 0], [500, 500, 500], [1, 1, 1]);
    let loaded = vec![Loaded { fleet: 0, groups: vec![there, there] }];
    let mut planner = Planner::with_loaded(load, loaded, 0).unwrap();
    let less = VehiclePlan { fleet: 0, groups: vec![there], ..VehiclePlan::default() };
    assert!(!planner.know(&Plan { vehicles: vec![less], left: vec![] }));
}
