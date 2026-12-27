//! The packing engine on its own, without the planner that puts its results right.
//!
//! The tests that are switched off show what the engine leaves to the planner. Run them with
//! `cargo test -p loadplan-core --test verify engine -- --ignored`.

use crate::kit::*;
use crate::random_loads::loads;
use loadplan_core::engine::{EngineInput, EngineItem, Fixed, Growth, Solver, Support};
use loadplan_core::geom::Cuboid;
use loadplan_core::model::*;
use loadplan_core::planner::variant;
use loadplan_core::{axle, verify};
use proptest::prelude::*;

/// A load for its first vehicle, put to the engine as directly as possible.
fn input(l: &Load, support: Support, growth: Growth) -> EngineInput {
    let v = &l.fleet[0].vehicle;
    let gap = l.rules.gap;
    let size = [v.inner[0] + gap, v.inner[1] + gap, v.inner[2]];
    let last = l.stops.len().max(1) as u32 - 1;
    let items = l.items.iter().map(|it| {
        let rooms = it.orientations().into_iter().filter(|o| v.admits(it, o)).map(|o| [o[0] + gap, o[1] + gap, o[2]]);
        let orients: Vec<[i32; 3]> = rooms.collect();
        EngineItem {
            count: if orients.is_empty() || it.weight > v.payload { 0 } else { it.qty },
            orients,
            value: it.volume_m3() * 1e9,
            weight: it.weight as f32,
            top_load: it.top_load.map_or(f32::INFINITY, |t| t as f32),
            floor_only: it.floor_only,
            stage: if l.rules.keep_order { (last - it.stop.min(last)) as u8 } else { 0 },
            pallet: it.kind == Kind::Pallet,
        }
    });
    EngineInput {
        door: v.door.map(|d| d[1]),
        size,
        items: items.collect(),
        blocked: v
            .blocked
            .iter()
            .filter(|b| b[3] > 0 && b[4] > 0 && b[5] > 0)
            .map(|b| Cuboid::at([b[0], b[1], b[2]], [b[3], b[4], b[5]]))
            .collect(),
        fixed: vec![],
        max_weight: v.payload,
        support,
        level: l.level(),
        growth,
        limits: vec![],
        spare_length: 0,
    }
}

/// Runs the engine and hands over every improvement.
fn improvements(input: EngineInput, seed: u64, steps: u32, mut f: impl FnMut(&Solver)) {
    let mut s = Solver::new(input, variant(seed));
    for _ in 0..steps {
        let r = s.step(|_| true);
        if r.improved {
            f(&s);
        }
        if r.finished {
            break;
        }
    }
}

/// What the engine promises to keep to and does not. The loading order is not its business.
fn broken_promises(l: &Load, groups: Vec<Group>, support: Support) -> Vec<Issue> {
    let mut issues = verify::check(l, &plan(groups));
    issues.retain(|k| match k.code {
        IssueCode::LoadOrder | IssueCode::Axle | IssueCode::AxleLight | IssueCode::SideBalance | IssueCode::LengthBalance => false,
        // Where boxes may float nobody asks what they weigh on.
        IssueCode::Support | IssueCode::Crushed => support == Support::Full,
        IssueCode::StopOrder => k.severity == Severity::Error,
        _ => true,
    });
    issues
}

/// A block of an earlier stage shuts off the room between itself and the front wall. Room
/// that opens up later, on top of other goods, must not give it back.
#[test]
fn goods_on_top_do_not_end_up_behind_those_that_stay_longer() {
    let l = load(
        vec![
            Item { stop: 1, ..item([1, 6, 10], 30.2, 3) },
            Item { stop: 2, ..item([5, 3, 7], 3.3, 7) },
            Item { stop: 0, turn: Turn::Upright, ..item([4, 4, 2], 0.3, 8) },
        ],
        Vehicle { payload: 56.0, ..vehicle([29, 4, 12]) },
    );
    improvements(input(&l, Support::Full, Growth::FrontWall), 0, 400, |s| {
        assert_eq!(broken_promises(&l, s.best_groups(), Support::Full), []);
    });
}

/// Two blocks of the same goods may hold more than 65,535 boxes together, which must not
/// pass as a small number.
#[test]
fn no_block_holds_more_boxes_than_there_are() {
    let l = load(vec![Item { turn: Turn::Upright, ..item([499, 2, 6], 1.0, 59_999) }], vehicle([499, 131_070, 499]));
    improvements(input(&l, Support::Full, Growth::FrontWall), 0, 40, |s| {
        let boxes: u32 = s.best_groups().iter().map(|g| g.count()).sum();
        assert!(boxes <= 59_999, "{boxes}");
    });
}

/// The number of an item is kept in 16 bits. The planner refuses such loads.
#[test]
#[ignore = "engine: items beyond the 65,536th are taken for others"]
fn items_keep_their_number() {
    let nothing = item([10, 10, 10], 1.0, 0);
    let mut items = vec![nothing; 65_537];
    items[65_536].qty = 1;
    let l = load(items, vehicle([10, 10, 10]));
    improvements(input(&l, Support::Full, Growth::FrontWall), 0, 5, |s| assert_eq!(s.best_groups()[0].item, 65_536));
}

/// Goods that are in place and stay longer shut off the room behind them like loaded ones.
#[test]
fn nothing_goes_behind_fixed_goods_that_stay_longer() {
    // A box for the last stop stands in the middle. Those for the first belong in front.
    let l =
        load(vec![Item { stop: 1, ..item([10, 10, 10], 1.0, 1) }, Item { stop: 0, ..item([10, 10, 10], 1.0, 2) }], vehicle([40, 10, 10]));
    let mut i = input(&l, Support::Full, Growth::FrontWall);
    i.items[0].count = 0;
    i.fixed = vec![Fixed { c: Cuboid::at([10, 0, 0], [10, 10, 10]), cap: f32::INFINITY, weight: 1.0, stage: 0, pallet: false }];
    improvements(i, 0, 20, |s| {
        let mut groups = vec![group(0, [10, 0, 0], [10, 10, 10], [1; 3])];
        groups.extend(s.best_groups());
        assert_eq!(broken_promises(&l, groups, Support::Full), []);
    });
}

/// A plan over the limits is only marked down by twice the share it is over, so a little
/// more goods are worth an axle that is a little too heavy.
#[test]
#[ignore = "engine: axle limits are a matter of price, the planner has to take goods off again"]
fn a_legal_plan_wins_over_a_fuller_one() {
    // The axles take 17.7 t, which is 25 of these pallets.
    let l = load(vec![Item { turn: Turn::Fixed, ..item([1200, 800, 1000], 700.0, 26) }], weak_axles());
    let i = EngineInput { limits: axle::limits(&l.fleet[0].vehicle), ..input(&l, Support::Full, Growth::FrontWall) };
    let mut pallets = 0;
    improvements(i, 0, 400, |s| pallets = s.best_groups().iter().map(|g| g.count()).sum());
    assert_eq!(pallets, 25);
}

proptest! {
    #![proptest_config(cases(400))]

    /// Everything at once, on random loads.
    #[test]
    fn the_engine_keeps_its_promises(l in loads(), seed in 0..8u64, free in any::<bool>(), corners in any::<bool>()) {
        // Loading stages only make sense when the load grows from the front wall.
        let plain = !l.rules.keep_order;
        let support = if free && plain { Support::None } else { Support::Full };
        let growth = if corners && plain { Growth::Corners } else { Growth::FrontWall };
        let mut wrong = Vec::new();
        improvements(input(&l, support, growth), seed, 300, |s| {
            let groups = s.best_groups();
            let (value, weight, boxes) = groups.iter().fold((0.0, 0.0, 0), |(v, w, n), g| {
                let it = &l.items[g.item as usize];
                let k = g.count();
                (v + it.volume_m3() * 1e9 * k as f64, w + it.weight * k as f64, n + k as usize)
            });
            let best = s.best();
            if (best.value - value).abs() > 1e-6 * value || (best.weight - weight).abs() > 1e-4 * weight.max(1.0) || best.placements.len() != boxes {
                wrong.push(format!("{} worth {} kg {} is not {boxes} worth {value} kg {weight}", best.placements.len(), best.value, best.weight));
            }
            wrong.extend(broken_promises(&l, groups, support).iter().map(|k| format!("{k:?}")));
        });
        prop_assert_eq!(wrong, Vec::<String>::new());
    }
}
