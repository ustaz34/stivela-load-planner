//! Pallets are moved by forklift: a pallet stands on the floor or wholly on pallets, and
//! pallets that stand on one another are no higher than the door. No plan of the search
//! breaks either rule, and the checker warns when a person does.

use crate::kit::*;
use IssueCode::{PalletBase, StackDoor};
use loadplan_core::advise::{self, Carton, Room, Vacancy, with_extras};
use loadplan_core::model::*;
use loadplan_core::planner::Planner;
use loadplan_core::verify;

/// The containers of the program's library, without their axles.
const DC40: ([i32; 3], [i32; 2]) = ([12_025, 2_348, 2_385], [2_340, 2_275]);
const HC40: ([i32; 3], [i32; 2]) = ([12_025, 2_348, 2_690], [2_340, 2_578]);

fn container((inner, door): ([i32; 3], [i32; 2])) -> Vehicle {
    Vehicle { kind: VehicleKind::Container, door: Some(door), payload: 28_000.0, ..vehicle(inner) }
}

fn pallets(size: [i32; 3], weight: f64, qty: u32) -> Item {
    Item { kind: Kind::Pallet, turn: Turn::Upright, ..item(size, weight, qty) }
}

fn euro(height: i32, qty: u32) -> Item {
    pallets([1_200, 800, height], 400.0, qty)
}

fn cartons(size: [i32; 3], weight: f64, qty: u32) -> Item {
    Item { turn: Turn::Upright, ..item(size, weight, qty) }
}

/// What the checker says about the two rules.
fn named(issues: &[Issue]) -> Vec<&Issue> {
    issues.iter().filter(|k| matches!(k.code, PalletBase | StackDoor)).collect()
}

/// The two rules once more, by their plain definition: every pallet the planner has put
/// above the floor has its room covered by pallets that end where it begins, give or take
/// what counts as level, and its top is below the door. Returns how many stand on others.
fn stacked(load: &Load, plan: &VehiclePlan, by_hand: &[Group]) -> u32 {
    let level = load.level();
    let door = load.fleet[plan.fleet as usize].vehicle.door.map_or(i32::MAX, |d| d[1]);
    let boxes = |groups: &[Group]| -> Vec<(u32, [i32; 3], [i32; 3])> {
        groups.iter().flat_map(|g| g.pieces().map(|a| (g.item, a, [a[0] + g.unit[0], a[1] + g.unit[1], a[2] + g.unit[2]]))).collect()
    };
    let all = boxes(&plan.groups);
    let mut hand = boxes(by_hand);
    let pallet = |i: u32| load.items[i as usize].kind == Kind::Pallet;
    let mut n = 0;
    for &(item, a, b) in &all {
        // What a person has put somewhere is not the planner's doing.
        if let Some(k) = hand.iter().position(|h| *h == (item, a, b)) {
            hand.swap_remove(k);
            continue;
        }
        if !pallet(item) || a[2] <= level {
            continue;
        }
        let under = all.iter().filter(|o| pallet(o.0) && (0..=level).contains(&(a[2] - o.2[2])));
        let shared = |o: &(u32, [i32; 3], [i32; 3]), k: usize| (b[k].min(o.2[k]) - a[k].max(o.1[k])).max(0) as i64;
        let held: i64 = under.map(|o| shared(o, 0) * shared(o, 1)).sum();
        assert_eq!(held, (b[0] - a[0]) as i64 * (b[1] - a[1]) as i64, "a pallet at {a:?} stands on other goods in {plan:?}");
        assert!(b[2] <= door, "a stack reaches {} where the door is {door}: {plan:?}", b[2]);
        n += 1;
    }
    n
}

/// Both ways of judging every vehicle of a plan. Returns the pallets that stand on pallets.
fn legal(load: &Load, plan: &Plan, loaded: &[Loaded]) -> u32 {
    let mut n = 0;
    for (i, v) in plan.vehicles.iter().enumerate() {
        let by_hand = loaded.get(i).map_or(&[][..], |l| &l.groups);
        let issues = verify::check_added(load, v, by_hand);
        assert!(named(&issues).is_empty(), "{:?} in {v:?}", named(&issues));
        n += stacked(load, v, by_hand);
    }
    n
}

// ------------------------------------------------------------------ random loads

/// SplitMix64, so that a case can be named by its number.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut x = self.0;
        x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        x ^ (x >> 31)
    }

    fn int(&mut self, lo: i32, hi: i32) -> i32 {
        lo + (self.next() % (hi - lo + 1) as u64) as i32
    }

    fn one_in(&mut self, n: i32) -> bool {
        self.int(1, n) == 1
    }

    fn pick<T: Copy>(&mut self, from: &[T]) -> T {
        from[self.int(0, from.len() as i32 - 1) as usize]
    }
}

/// Pallets among cartons, crates and drums, in vehicles with and without doors, with stops,
/// gaps, weak goods and, now and then, goods put in by hand.
fn odd(seed: u64) -> (Load, Vec<Loaded>) {
    let r = &mut Rng(seed);
    let stops = r.pick(&[1, 1, 1, 2, 3]);
    let count = r.int(2, 6);
    let items: Vec<Item> = (0..count)
        .map(|k| {
            let kind = if k == 0 { Kind::Pallet } else { r.pick(&[Kind::Pallet, Kind::Carton, Kind::Carton, Kind::Crate, Kind::Drum]) };
            let (size, weight, qty) = if kind == Kind::Pallet {
                let [l, w] = r.pick(&[[1_200, 800], [1_200, 1_000], [800, 600], [1_100, 1_100]]);
                ([l, w, r.int(3, 26) * 50], r.int(50, 900) as f64, r.int(1, 30) as u32)
            } else {
                ([r.int(3, 16) * 50, r.int(3, 12) * 50, r.int(2, 16) * 50], r.int(1, 60) as f64, r.int(1, 80) as u32)
            };
            Item {
                kind,
                turn: if r.one_in(6) { Turn::Fixed } else { Turn::Upright },
                top_load: r.one_in(3).then(|| weight * r.int(0, 4) as f64),
                floor_only: r.one_in(10),
                stop: r.int(0, stops - 1) as u32,
                ..self::cartons(size, weight, qty)
            }
        })
        .collect();
    let (inner, door) = r.pick(&[DC40, HC40, ([5_898, 2_348, 2_385], [2_340, 2_275]), ([7_280, 2_480, 2_640], [2_450, 2_560])]);
    let mut v = Vehicle { payload: r.int(3_000, 26_000) as f64, ..vehicle(inner) };
    v.door = match r.int(0, 3) {
        0 => None,
        // A door far lower than the hold.
        1 => Some([inner[1], r.int(1_600, 2_200)]),
        _ => Some(door),
    };
    if r.one_in(6) {
        v.blocked = vec![[inner[0] / 2, 0, 0, 900, 200, 300], [inner[0] / 2, inner[1] - 200, 0, 900, 200, 300]];
    }
    // One in four is a trailer whose axles have a say, so that balancing moves goods about.
    let axles = r.one_in(4);
    if axles {
        let door = v.door.map(|d| [2_460, d[1]]);
        v = Vehicle { door, blocked: v.blocked.clone(), ..if r.one_in(2) { semi() } else { weak_axles() } };
        v.inner = [13_600, 2_480, 2_700];
    }
    let rules = Rules {
        gap: if r.one_in(4) { r.int(1, 30) } else { 0 },
        support: r.pick(&[1.0, 1.0, 0.75, 0.6]),
        level: r.pick(&[0, 0, 5, 20]),
        keep_order: !r.one_in(5),
        use_axles: axles,
    };
    let stops = (0..stops).map(|i| Stop { name: i.to_string() }).collect();
    let load = Load { name: String::new(), items, stops, fleet: vec![FleetEntry { vehicle: v, count: None, cost: 0.0 }], rules };
    // Pallets that a person has set down on the floor, near the front wall.
    let mut loaded = vec![];
    if r.one_in(5) {
        let it = &load.items[0];
        let v = &load.fleet[0].vehicle;
        let unit = [it.size[0] + load.rules.gap, it.size[1] + load.rules.gap, it.size[2]];
        let n = [r.int(1, 3), (v.inner[1] / unit[1]).min(r.int(1, 2)), 1].map(|n| n as u32);
        if v.admits(it, &it.size) && n[1] > 0 && n[0] * n[1] <= it.qty {
            let pos = [r.int(0, 2) * unit[0], 0, 0];
            loaded.push(Loaded { fleet: 0, groups: vec![Group { item: 0, pos, unit, n }] });
        }
    }
    (load, loaded)
}

#[test]
fn no_plan_stands_a_pallet_on_other_goods_or_stacks_pallets_above_the_door() {
    let more: u64 = std::env::var("LOADPLAN_CASES").ok().and_then(|v| v.parse().ok()).unwrap_or(1);
    let (mut judged, mut up, mut beside) = (0, 0, 0);
    for seed in 0..400 * more {
        let (load, loaded) = odd(seed);
        let Ok(mut p) = Planner::with_loaded(load.clone(), loaded.clone(), seed % 8) else { continue };
        let steps = [20, 60, 200][(seed % 3) as usize];
        for _ in 0..4 {
            if run(&mut p, steps / 4).improved {
                let plan = p.plan().expect("an improvement is a plan");
                up += legal(&load, plan, &loaded);
            }
        }
        let Some(plan) = p.plan() else { continue };
        legal(&load, plan, &loaded);
        judged += 1;
        let other = |g: &Group| load.items[g.item as usize].kind != Kind::Pallet;
        beside += plan.vehicles.iter().any(|v| v.groups.iter().any(other)) as u32;
        // Its own plan is good enough to go on from.
        let mut again = Planner::with_loaded(load.clone(), loaded.clone(), seed % 8 + 1).expect("the same load");
        assert!(again.know(plan), "seed {seed}: {plan:?}");
    }
    assert!(judged >= 300 * more, "only {judged} plans");
    assert!(up > 500 && beside > 200, "{up} pallets stand on pallets, {beside} plans have other goods as well: too few to mean much");
}

// ------------------------------------------------------------------ by hand

fn plan_of(load: &Load) -> Plan {
    let plan = planned(load, 0, 3_000);
    assert_eq!(plan.left, [], "{plan:?}");
    legal(load, &plan, &[]);
    plan
}

fn tops(plan: &Plan) -> Vec<i32> {
    plan.vehicles.iter().flat_map(|v| &v.groups).map(|g| g.pos[2] + g.dim()[2]).collect()
}

#[test]
fn two_pallets_go_through_the_door_together_or_not_at_all() {
    // A 40' container takes 24 euro pallets on its floor. 113 cm: two go in as one of 226 cm
    // under a door of 227.5 cm. 114 cm: 228 cm, so each stands alone and two containers go.
    for (height, vehicles) in [(1_130, 1), (1_137, 1), (1_140, 2), (1_190, 2)] {
        let l = load(vec![euro(height, 48)], container(DC40));
        let plan = plan_of(&l);
        assert_eq!(plan.vehicles.len(), vehicles, "{height} mm");
        assert_eq!(tops(&plan).into_iter().max(), Some(if vehicles == 1 { 2 * height } else { height }), "{height} mm");
    }
    // The same in a high cube with its door of 257.8 cm.
    for (height, vehicles) in [(1_280, 1), (1_289, 1), (1_290, 2)] {
        let l = load(vec![euro(height, 48)], container(HC40));
        assert_eq!(plan_of(&l).vehicles.len(), vehicles, "{height} mm");
    }
}

#[test]
fn pallets_of_two_heights_are_stacked_as_far_as_the_door_lets_them() {
    // 140 + 115 = 255 cm pass a door of 257.8 cm, 140 + 140 = 280 cm do not. 24 places on
    // the floor, so 24 of each height need the two on one another.
    let l = load(vec![euro(1_400, 24), euro(1_150, 24)], container(HC40));
    let plan = plan_of(&l);
    assert_eq!(plan.vehicles.len(), 1, "{plan:?}");
    assert_eq!(tops(&plan).into_iter().max(), Some(2_550));
    // 145 + 115 = 260 cm do not pass: the high ones stand alone, the low ones may go two high.
    let l = load(vec![euro(1_450, 20), euro(1_150, 20)], container(HC40));
    let plan = plan_of(&l);
    assert_eq!(plan.vehicles.len(), 2, "{plan:?}");
    assert!(tops(&plan).into_iter().all(|z| z <= 2_300));
}

#[test]
fn pallets_go_on_pallets_that_a_person_has_set_down() {
    // 24 set down in a high cube, 15 across the length and 9 along it, and 24 more to place:
    // they all go on top, each wholly on those below.
    let l = load(vec![euro(1_200, 48)], container(HC40));
    let groups = vec![group(0, [0; 3], [800, 1_200, 1_200], [15, 1, 1]), group(0, [0, 1_200, 0], [1_200, 800, 1_200], [9, 1, 1])];
    let loaded = vec![Loaded { fleet: 0, groups }];
    let plan = planned_around(&l, &loaded, 0, 3_000);
    assert_eq!((plan.left.len(), plan.vehicles.len()), (0, 1), "{plan:?}");
    assert_eq!(legal(&l, &plan, &loaded), 24);
}

#[test]
fn eight_pallets_and_cartons_in_a_truck() {
    let v = Vehicle { door: Some([2_450, 2_560]), payload: 10_798.0, ..vehicle([7_280, 2_480, 2_640]) };
    let l = load(vec![pallets([1_200, 800, 1_000], 300.0, 8), cartons([600, 400, 400], 10.0, 150)], v);
    let plan = plan_of(&l);
    assert_eq!(plan.vehicles.len(), 1);
}

#[test]
fn cartons_on_pallets_may_reach_higher_than_the_door() {
    // Pallets of 120 cm do not stand two high in a 40' container, so the floor is theirs,
    // and 576 cartons of 27 cm have to go on top: 120 + 4 x 27 = 228 cm over a door of
    // 227.5 cm, which hands lay there.
    let l = load(vec![euro(1_200, 24), cartons([400, 300, 270], 4.0, 576)], container(DC40));
    let plan = plan_of(&l);
    assert_eq!(plan.vehicles.len(), 1, "{plan:?}");
    assert!(tops(&plan).into_iter().any(|z| z > 2_275), "{plan:?}");
}

#[test]
fn goods_that_are_no_pallets_are_stacked_past_the_door_as_before() {
    for kind in [Kind::Carton, Kind::Crate, Kind::Drum] {
        let l = load(vec![Item { kind, ..euro(1_190, 48) }], container(DC40));
        let plan = planned(&l, 0, 3_000);
        assert_eq!(plan.vehicles.len(), 1, "{kind:?}");
        assert_eq!(tops(&plan).into_iter().max(), Some(2_380));
    }
}

// ------------------------------------------------------------------ the checker alone

#[test]
fn a_pallet_on_other_goods_is_a_warning() {
    let l = load(vec![pallets([1_200, 800, 500], 100.0, 4), cartons([600, 800, 400], 10.0, 4)], container(DC40));
    let carton = [600, 800, 400];
    let pallet = [1_200, 800, 500];
    // On two cartons: all of its base.
    let on_cartons = [group(1, [0; 3], carton, [2, 1, 1]), group(0, [0, 0, 400], pallet, [1, 1, 1])];
    let found = check(&l, &on_cartons);
    let k = named(&found);
    assert_eq!(k.len(), 1, "{found:?}");
    assert_eq!(
        (k[0].code, k[0].severity, &k[0].groups[..], k[0].value, k[0].limit),
        (PalletBase, Severity::Warning, &[1, 0][..], 1.0, 0.0)
    );
    // Half on a pallet and half on a carton of the same height.
    let low = Item { size: [600, 800, 500], ..l.items[1].clone() };
    let half = load(vec![l.items[0].clone(), low], container(DC40));
    let groups = [
        group(0, [0; 3], pallet, [1, 1, 1]),
        group(1, [1_200, 0, 0], [600, 800, 500], [1, 1, 1]),
        group(0, [600, 0, 500], pallet, [1, 1, 1]),
    ];
    let found = check(&half, &groups);
    assert_eq!(named(&found).iter().map(|k| (k.code, k.value)).collect::<Vec<_>>(), [(PalletBase, 0.5)]);
    // Mended: pallet below, cartons on the pallet.
    let mended = [group(0, [0; 3], pallet, [1, 1, 1]), group(1, [0, 0, 500], carton, [2, 1, 1])];
    assert!(named(&check(&l, &mended)).is_empty());
    // And nothing to say about crates on cartons.
    let crates = Load { items: vec![Item { kind: Kind::Crate, ..l.items[0].clone() }, l.items[1].clone()], ..l };
    assert!(named(&check(&crates, &on_cartons)).is_empty());
}

#[test]
fn pallets_stacked_higher_than_the_door_are_a_warning() {
    let l = load(vec![euro(1_190, 4)], container(DC40));
    let unit = [1_200, 800, 1_190];
    let found = check(&l, &[group(0, [0; 3], unit, [1, 2, 2])]);
    let k = named(&found);
    assert_eq!(k.len(), 1, "{found:?}");
    assert_eq!(
        (k[0].code, k[0].severity, &k[0].groups[..], k[0].value, k[0].limit),
        (StackDoor, Severity::Warning, &[0][..], 2_380.0, 2_275.0)
    );
    // Two groups: the upper one is named first.
    let found = check(&l, &[group(0, [0; 3], unit, [1, 2, 1]), group(0, [0, 0, 1_190], unit, [1, 2, 1])]);
    assert_eq!(named(&found).iter().map(|k| (k.code, k.groups.clone(), k.value)).collect::<Vec<_>>(), [(StackDoor, vec![1, 0], 2_380.0)]);
    // Mended: side by side, or lower, or without a door.
    assert!(named(&check(&l, &[group(0, [0; 3], unit, [2, 2, 1])])).is_empty());
    let low = load(vec![euro(1_130, 4)], container(DC40));
    assert!(named(&check(&low, &[group(0, [0; 3], [1_200, 800, 1_130], [1, 2, 2])])).is_empty());
    let open = load(vec![euro(1_190, 4)], Vehicle { door: None, ..container(DC40) });
    assert!(named(&check(&open, &[group(0, [0; 3], unit, [1, 2, 2])])).is_empty());
}

/// A person may do what the planner never does. It is not held against the goods the
/// planner puts around them, and a plan that does so by itself is not taken over.
#[test]
fn what_a_person_did_is_left_and_not_copied() {
    let l = load(vec![euro(600, 4), cartons([600, 400, 300], 8.0, 8)], container(DC40));
    let by_hand = vec![group(1, [0; 3], [600, 400, 300], [2, 2, 1]), group(0, [0, 0, 300], [1_200, 800, 600], [1, 1, 1])];
    let loaded = vec![Loaded { fleet: 0, groups: by_hand.clone() }];
    let plan = planned_around(&l, &loaded, 0, 500);
    assert!(named(&verify::check_added(&l, &plan.vehicles[0], &by_hand)).is_empty());
    assert_eq!(named(&verify::check(&l, &plan.vehicles[0])).len(), 1);
    // Told that nobody did this by hand, the planner does not go on from it.
    assert!(!Planner::new(l.clone(), 0).unwrap().know(&plan));
    assert!(Planner::with_loaded(l, loaded, 0).unwrap().know(&plan));
}

// ------------------------------------------------------------------ advice

#[test]
fn capacity_and_free_room_keep_the_rules() {
    let v = container(DC40);
    let rules = Rules { use_axles: false, ..Rules::default() };
    let carton = |height: i32, pallet| Carton {
        size: [1_200, 800, height],
        weight: 400.0,
        turn: Turn::Upright,
        top_load: None,
        floor_only: false,
        pallet,
    };
    let count = |c: &Carton| advise::capacity_in(&Room::of(&v, &rules), c).count;
    // The floor takes 24 (23 and one more turned is not possible across 2,348 mm).
    let floor = count(&Carton { floor_only: true, ..carton(1_130, true) });
    assert_eq!(count(&carton(1_130, true)), 2 * floor);
    assert_eq!(count(&carton(1_190, true)), floor);
    // The same box without forks is stacked up to the roof.
    assert_eq!(count(&carton(1_190, false)), 2 * floor);

    // Room that is left in a planned vehicle: more pallets go on the pallets while they pass
    // the door together, and never on cartons.
    let l = load(vec![euro(1_130, 10), cartons([600, 400, 565], 12.0, 40)], v.clone());
    let l = Load { rules, ..l };
    let plan = plan_of(&l).vehicles[0].clone();
    for e in Vacancy::new(&l, &plan).mixed(&advise::fill_up(&l, &plan, 100), 100).into_iter().chain(advise::fill_up(&l, &plan, 100)) {
        let mut more = l.clone();
        more.items[e.item as usize].qty += e.qty;
        let full = with_extras(&more, &plan, std::slice::from_ref(&e));
        stacked(&more, &full, &[]);
        assert!(named(&verify::check(&more, &full)).is_empty(), "{e:?}");
    }
}
