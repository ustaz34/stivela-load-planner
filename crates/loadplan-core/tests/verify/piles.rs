//! Random piles of boxes, sensible and not, judged by both implementations.

use crate::kit::*;
use crate::naive;
use loadplan_core::model::*;
use loadplan_core::verify;
use proptest::prelude::*;
use proptest::strategy::ValueTree;
use proptest::test_runner::TestRunner;
use std::collections::BTreeMap;

/// One group as drawn: what, where, how it lies, how many, and whether it drops onto what
/// is there already or hangs somewhere at random.
type Draw = (usize, [i32; 3], usize, [u32; 3], bool);

fn items(stops: u32) -> impl Strategy<Value = Vec<Item>> {
    let one = ([1..6i32, 1..6i32, 1..6i32], 0..20i32, prop::option::of(0..60i32), prop::bool::weighted(0.15), 0..stops);
    prop::collection::vec(one, 1..5).prop_map(|all| {
        all.into_iter()
            .map(|(size, weight, top_load, floor_only, stop)| Item {
                top_load: top_load.map(f64::from),
                floor_only,
                stop,
                ..item(size, weight as f64, 60_000)
            })
            .collect()
    })
}

fn load_and_plan() -> impl Strategy<Value = (Load, VehiclePlan)> {
    let support = prop_oneof![Just(1.0), Just(0.75), 0.0..1.0f64];
    let level = prop_oneof![Just(0), 0..4i32];
    (1..4u32, 0..3i32, any::<bool>(), support, level).prop_flat_map(|(stops, gap, keep_order, support, level)| {
        let draw = (0..4usize, [-1..14i32, -1..10i32, 0..9i32], 0..6usize, [1..4u32, 1..4u32, 1..4u32], prop::bool::weighted(0.85));
        let blocked = prop::collection::vec([0..10i32, 0..8i32, 0..6i32, 1..4i32, 1..4i32, 1..4i32], 0..2);
        (items(stops), prop::collection::vec(draw, 1..12), blocked).prop_map(move |(items, draws, blocked)| {
            let mut load = Load {
                name: String::new(),
                items,
                stops: (0..stops).map(|i| Stop { name: i.to_string() }).collect(),
                fleet: vec![FleetEntry { vehicle: vehicle([14, 10, 12]), count: None, cost: 0.0 }],
                rules: Rules { gap, keep_order, support, level, ..Rules::default() },
            };
            load.fleet[0].vehicle.blocked = blocked;
            let plan = build(&load, &draws);
            (load, plan)
        })
    })
}

fn share_ground(g: &Group, h: &Group) -> bool {
    let (d, e) = (g.dim(), h.dim());
    (0..2).all(|a| g.pos[a] < h.pos[a] + e[a] && h.pos[a] < g.pos[a] + d[a])
}

fn build(load: &Load, draws: &[Draw]) -> VehiclePlan {
    let gap = load.rules.gap;
    let mut groups: Vec<Group> = Vec::new();
    for &(k, mut pos, turn, n, drop) in draws {
        let item = (k % load.items.len()) as u32;
        let ways = load.items[item as usize].orientations();
        let o = ways[turn % ways.len()];
        let mut g = Group { item, pos, unit: [o[0] + gap, o[1] + gap, o[2]], n };
        if drop {
            pos[2] = groups.iter().filter(|h| share_ground(&g, h)).map(|h| h.pos[2] + h.dim()[2]).max().unwrap_or(0);
            g.pos = pos;
        }
        groups.push(g);
    }
    VehiclePlan { fleet: 0, groups, stats: Stats::default() }
}

proptest! {
    #![proptest_config(cases(6_000))]

    #[test]
    fn both_implementations_agree((load, plan) in load_and_plan()) {
        naive::must_agree(&load, &plan);
    }

    /// Whatever lands on the floor must weigh what was loaded.
    #[test]
    fn no_weight_is_lost_on_the_way_to_the_floor((mut load, plan) in load_and_plan()) {
        // Single pieces dropped into the hold: they may hang over, but all of them rest on
        // something.
        let tray = load.items.len() as u32;
        let gap = load.rules.gap;
        load.items.iter_mut().for_each(|i| (i.top_load, i.floor_only) = (None, false));
        load.items.push(Item { turn: Turn::Upright, ..item([20, 20, 1], 1.0, 1) });
        let mut groups = vec![Group { item: tray, pos: [0; 3], unit: [20 + gap, 20 + gap, 1], n: [1; 3] }];
        for g in &plan.groups {
            let mut g = Group { pos: [g.pos[0].max(0), g.pos[1].max(0), 0], n: [1; 3], ..*g };
            g.pos[2] = groups.iter().filter(|h| share_ground(&g, h)).map(|h| h.pos[2] + h.dim()[2]).max().unwrap();
            groups.push(g);
        }
        let total: f64 = groups[1..].iter().map(|g| load.items[g.item as usize].weight).sum();
        // A tray that carries nothing has to say what is on it.
        load.items[tray as usize].top_load = Some(0.0);
        let issues = verify::check(&load, &VehiclePlan { groups, ..plan });
        let on_tray = issues.iter().find(|i| i.code == IssueCode::Crushed && i.groups[0] == 0).map_or(0.0, |i| i.value);
        prop_assert!((on_tray - total).abs() < 1e-6 * total.max(1.0), "{} of {}", on_tray, total);
    }
}

/// The comparison means something only if the piles contain every kind of trouble.
#[test]
fn random_piles_cover_every_code_and_severity() {
    let mut runner = TestRunner::deterministic();
    let mut seen: BTreeMap<(IssueCode, Severity), u32> = BTreeMap::new();
    let mut fine = 0;
    for _ in 0..3_000 {
        let (load, plan) = load_and_plan().new_tree(&mut runner).unwrap().current();
        let issues = naive::check(&load, &plan);
        fine += issues.is_empty() as u32;
        issues.iter().for_each(|i| *seen.entry((i.code, i.severity)).or_default() += 1);
    }
    use {IssueCode::*, Severity::*};
    for key in [
        (Outside, Error),
        (Overlap, Error),
        (Overlap, Warning),
        (Blocked, Error),
        (Support, Error),
        (Support, Warning),
        (Crushed, Error),
        (Floor, Error),
        (StopOrder, Error),
        (StopOrder, Note),
        (LoadOrder, Error),
    ] {
        assert!(seen.get(&key).is_some_and(|&n| n >= 60), "{key:?} is too rare: {seen:?}");
    }
    assert!(fine >= 30, "only {fine} piles without trouble");
}

/// Boxes that share room, layer upon layer and each half a box further on, give twice as
/// many ways down with every layer. The check must not walk every one of them.
#[test]
fn a_tall_pile_of_overlapping_boxes_is_judged_at_once() {
    let mut load = Load {
        name: String::new(),
        items: vec![Item { top_load: Some(1e30), ..item([4, 2, 1], 1.0, 60_000) }],
        stops: vec![],
        fleet: vec![FleetEntry { vehicle: vehicle([200, 10, 100]), count: None, cost: 0.0 }],
        rules: Rules::default(),
    };
    // Twice the same row in every layer.
    let groups = (0..60).flat_map(|z| [Group { item: 0, pos: [2 * (z % 2), 0, z], unit: [4, 2, 1], n: [20, 1, 1] }; 2]).collect();
    let plan = VehiclePlan { fleet: 0, groups, stats: Stats::default() };
    load.items[0].top_load = Some(1.0);
    let start = std::time::Instant::now();
    let issues = verify::check(&load, &plan);
    assert!(start.elapsed().as_secs() < 5, "{:?}", start.elapsed());
    assert!(issues.iter().any(|i| i.code == IssueCode::Crushed));
}
