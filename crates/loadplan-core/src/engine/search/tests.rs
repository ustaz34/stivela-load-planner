use super::*;
use crate::engine::testing::{odd_load, pallet_fault};
use crate::engine::{EngineItem, Fixed, Growth, Placement, Support};
use std::collections::BTreeSet;

fn solve(input: &EngineInput, rollouts: u64) -> Solver {
    let mut s = Solver::new(input.clone(), Params { max_blocks: 2000, ..Params::default() });
    s.step(|r| r >= rollouts);
    s
}

/// Checks a plan box by box, without anything the engine has worked out.
fn legal(input: &EngineInput, plan: &[Placement]) -> Result<(), String> {
    let boxes: Vec<Cuboid> = plan.iter().map(|p| Cuboid::at(p.pos, p.dim)).collect();
    let hold = Cuboid::new([0; 3], input.size);
    let mut used = vec![0; input.items.len()];
    let mut weight = input.fixed.iter().map(|f| f.weight).sum::<f64>();
    let mut ground: Vec<Cuboid> = input.fixed.iter().map(|f| f.c).collect();
    ground.extend(&boxes);
    for (i, (p, c)) in plan.iter().zip(&boxes).enumerate() {
        let it = &input.items[p.item as usize];
        used[p.item as usize] += 1;
        weight += it.weight as f64;
        if !it.orients.contains(&p.dim) {
            return Err(format!("box {i} is turned the wrong way"));
        }
        let taken = input.blocked.iter().chain(input.fixed.iter().map(|f| &f.c)).chain(&boxes[..i]);
        if !hold.contains(c) || taken.clone().any(|o| o.intersects(c)) {
            return Err(format!("box {i} at {c:?} does not have the place to itself"));
        }
        if it.floor_only && c.a[2] > 0 {
            return Err(format!("box {i} must stand on the floor"));
        }
        if input.support == Support::Full && !supported(c, &ground) {
            return Err(format!("box {i} at {c:?} hangs in the air"));
        }
        // Goods of a later stage are unloaded first, so nothing older may stand between them
        // and the doors.
        let loaded = plan.iter().zip(&boxes).map(|(o, d)| (input.items[o.item as usize].stage, d));
        let mut older = loaded.chain(input.fixed.iter().map(|f| (f.stage, &f.c))).filter(|o| o.0 < it.stage);
        let beside = |d: &Cuboid| [1, 2].iter().all(|&a| c.a[a] < d.b[a] && d.a[a] < c.b[a]);
        if let Some((_, d)) = older.find(|(_, d)| beside(d) && c.a[0] < d.b[0]) {
            return Err(format!("box {i} at {c:?} is shut in by an older one at {d:?}"));
        }
    }
    let by_item: Vec<(usize, Cuboid)> = plan.iter().zip(&boxes).map(|(p, c)| (p.item as usize, *c)).collect();
    if let Some(what) = pallet_fault(input, &by_item) {
        return Err(what);
    }
    if used.iter().zip(&input.items).any(|(u, it)| *u > it.count) {
        return Err("more boxes than there are".into());
    }
    if weight > input.max_weight.max(input.fixed.iter().map(|f| f.weight).sum()) * 1.000_01 {
        return Err(format!("{weight} kg are too much"));
    }
    // Without full support the engine does not know what rests on what.
    if input.support == Support::Full { nothing_is_crushed(input, plan) } else { Ok(()) }
}

/// Weight presses straight down. Adds it up from the top along every vertical line that
/// matters and compares it with what each box and all goods placed beforehand can take.
fn nothing_is_crushed(input: &EngineInput, plan: &[Placement]) -> Result<(), String> {
    let mut pile: Vec<(Cuboid, f32, f32)> = input.fixed.iter().map(|f| (f.c, 0.0, f.cap)).collect();
    pile.extend(plan.iter().map(|p| {
        let (it, foot) = (&input.items[p.item as usize], p.dim[0] as f32 * p.dim[1] as f32);
        (Cuboid::at(p.pos, p.dim), it.weight / foot, it.top_load / foot)
    }));
    pile.sort_by_key(|p| -p.0.a[2]);
    // Boxes that lie over each other share a rectangle, seen from above, and each side of
    // that starts where one of them does.
    for x in pile.iter().map(|p| p.0.a[0]).collect::<BTreeSet<_>>() {
        let row: Vec<_> = pile.iter().filter(|p| p.0.a[0] <= x && x < p.0.b[0]).collect();
        for y in row.iter().map(|p| p.0.a[1]).collect::<BTreeSet<_>>() {
            let mut above = 0.0;
            for (c, press, cap) in row.iter().filter(|p| p.0.a[1] <= y && y < p.0.b[1]) {
                if above > cap * 1.001 {
                    return Err(format!("{c:?} can take {cap} at {x}, {y}, but {above} rests on it"));
                }
                above += press;
            }
        }
    }
    Ok(())
}

#[test]
fn plans_are_legal_and_do_not_depend_on_pauses() {
    let (mut loaded, mut stacked) = (0, 0);
    for seed in 0..150 {
        let input = odd_load(seed);
        let once = solve(&input, 60);
        let best = once.best();
        legal(&input, &best.placements).unwrap_or_else(|e| panic!("seed {seed}: {e}"));
        loaded += best.placements.len();
        stacked += best.placements.iter().filter(|p| p.pos[2] > 0 && input.items[p.item as usize].pallet).count();

        let mut often = Solver::new(input.clone(), Params { max_blocks: 2000, ..Params::default() });
        while !often.step(|_| true).finished && often.rollouts() < 60 {}
        let again = often.best();
        assert_eq!(best.value.to_bits(), again.value.to_bits(), "seed {seed}");
        assert!(
            best.placements.iter().zip(&again.placements).all(|(a, b)| (a.item, a.pos, a.dim) == (b.item, b.pos, b.dim)),
            "seed {seed}"
        );
    }
    assert!(loaded > 1_000, "only {loaded} boxes, the test looks at nothing");
    assert!(stacked > 100, "only {stacked} stacked pallets, the test looks at nothing");
}

#[test]
fn every_block_leaves_a_trace_in_the_fingerprint() {
    let mut seen = std::collections::HashSet::from([0]);
    for rank in 0..200 {
        for pos in [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [13_599, 2_479, 2_699]] {
            assert!(seen.insert(spot(rank, pos)), "block {rank} at {pos:?}");
        }
    }
}

/// Where another corner is filled first, the block at the origin comes later. A plan with
/// it must not be mistaken for the plan without it.
#[test]
fn a_block_at_the_origin_is_judged_for_itself() {
    let input = EngineInput {
        door: None,
        size: [151, 52, 59],
        blocked: vec![Cuboid::new([47, 47, 0], [93, 52, 5])],
        fixed: vec![],
        items: vec![EngineItem::plain(vec![[44, 48, 28]], 5)],
        max_weight: f64::INFINITY,
        support: Support::Full,
        level: 0,
        growth: Growth::Corners,
        limits: vec![],
        spare_length: 0,
    };
    let s = solve(&input, 200);
    assert_eq!(s.best().placements.len(), 4);
    assert!(s.finished);
    // This many different partial plans lead to the only solution.
    assert_eq!(s.rollouts(), 20);
}

#[test]
fn never_more_boxes_than_there_are_even_when_there_are_very_many() {
    let mut item = EngineItem::plain(vec![[10, 10, 10]], 70_000);
    item.value = 1.0;
    let input = EngineInput {
        door: None,
        size: [1000, 1000, 100],
        blocked: vec![],
        fixed: vec![],
        items: vec![item],
        max_weight: f64::INFINITY,
        support: Support::Full,
        level: 0,
        growth: Growth::FrontWall,
        limits: vec![],
        spare_length: 0,
    };
    let s = solve(&input, 3);
    assert_eq!(s.best().placements.len(), 65_535);
    assert_eq!(s.best_value(), 65_535.0);
}

#[test]
fn goods_in_place_may_be_built_upon() {
    let input = EngineInput {
        door: None,
        size: [100, 100, 100],
        blocked: vec![],
        fixed: vec![Fixed { c: Cuboid::new([0; 3], [100, 100, 40]), cap: f32::INFINITY, weight: 10.0, stage: 0, pallet: false }],
        items: vec![EngineItem::plain(vec![[50, 50, 60]], 9)],
        max_weight: f64::INFINITY,
        support: Support::Full,
        level: 0,
        growth: Growth::FrontWall,
        limits: vec![],
        spare_length: 0,
    };
    let plan = solve(&input, 10).best().placements;
    assert_eq!(plan.len(), 4);
    assert!(plan.iter().all(|p| p.pos[2] == 40));
}

/// Joined with a block beside it, the low top at the front makes room for a wide box. A
/// taller piece behind it, towards the doors, must keep that room shut if it leaves later.
#[test]
fn the_room_behind_goods_of_an_earlier_stage_stays_shut() {
    let boxes_with_tall_piece_of = |stage: u8| {
        let place = |a, b, stage| Fixed { c: Cuboid::new(a, b), cap: f32::INFINITY, weight: 1.0, stage, pallet: false };
        let input = EngineInput {
            door: None,
            size: [200, 100, 100],
            blocked: vec![],
            fixed: vec![place([0, 0, 0], [100, 50, 50], 0), place([100, 0, 0], [200, 50, 100], stage)],
            items: [[200, 50, 50], [100, 100, 50]].map(|d| EngineItem { stage: 1, ..EngineItem::plain(vec![d], 1) }).into(),
            max_weight: f64::INFINITY,
            support: Support::Full,
            level: 0,
            growth: Growth::FrontWall,
            limits: vec![],
            spare_length: 0,
        };
        solve(&input, 50).best().placements.len()
    };
    assert_eq!(boxes_with_tall_piece_of(0), 1);
    assert_eq!(boxes_with_tall_piece_of(1), 2);
}

/// Goods that do not fit a shortened hold go on behind it, where the vehicle still has its
/// wheel arches and other parts that are not free.
#[test]
fn the_spare_length_keeps_its_blocked_parts() {
    let arch = Cuboid::new([60, 0, 0], [70, 20, 10]);
    let input = EngineInput {
        door: None,
        size: [40, 20, 20],
        blocked: vec![arch],
        fixed: vec![],
        items: vec![EngineItem::plain(vec![[10, 10, 10]], 30), EngineItem::plain(vec![[5, 5, 5]], 2)],
        max_weight: f64::INFINITY,
        support: Support::Full,
        level: 0,
        growth: Growth::FrontWall,
        limits: vec![],
        spare_length: 60,
    };
    let s = solve(&input, 50);
    let boxes: Vec<Cuboid> = s.shortest().iter().flat_map(|g| g.pieces().map(|p| Cuboid::at(p, g.unit))).collect();
    assert_eq!(boxes.len(), 32);
    assert!(boxes.iter().all(|b| !b.intersects(&arch)), "{boxes:?}");
}
