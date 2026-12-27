//! Random problems of every kind the engine knows, checked box by box from the outside.

use super::*;
use crate::geom::overlap;
use crate::model::Group;

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// A number from `a` to `b`, both included.
    fn within(&mut self, a: i32, b: i32) -> i32 {
        a + (self.next() % (b - a + 1) as u64) as i32
    }

    fn chance(&mut self, percent: u64) -> bool {
        self.next() % 100 < percent
    }
}

fn plain_input(size: [i32; 3], items: Vec<EngineItem>, support: Support) -> EngineInput {
    EngineInput {
        door: None,
        size,
        blocked: vec![],
        fixed: vec![],
        items,
        max_weight: f64::INFINITY,
        support,
        level: 0,
        growth: Growth::Corners,
        limits: vec![],
        spare_length: 0,
    }
}

fn turned(d: [i32; 3], r: &mut Rng) -> Vec<[i32; 3]> {
    let all = [[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [2, 1, 0]];
    let n = [1, 2, 6][r.within(0, 2) as usize];
    let mut v: Vec<[i32; 3]> = all[..n].iter().map(|p| [d[p[0]], d[p[1]], d[p[2]]]).collect();
    v.sort_unstable();
    v.dedup();
    v
}

/// A problem with a random mixture of everything: weights, delicate goods, wheel arches,
/// goods already loaded, stops, axle limits.
fn random_input(seed: u64) -> EngineInput {
    let mut r = Rng(seed);
    let size = [r.within(40, 220), r.within(30, 90), r.within(30, 90)];
    let support = if r.chance(70) { Support::Full } else { Support::None };
    let heavy = r.chance(60);
    let stops = if support == Support::Full && r.chance(30) { r.within(2, 3) } else { 1 };
    let items: Vec<EngineItem> = (0..r.within(1, 12))
        .map(|_| {
            let d = [r.within(5, 45), r.within(5, 35), r.within(5, 30)];
            let mut it = EngineItem::plain(turned(d, &mut r), r.within(0, 25) as u32);
            if heavy {
                it.weight = r.within(1, 60) as f32;
                if r.chance(30) {
                    it.top_load = r.within(0, 150) as f32;
                }
                it.floor_only = r.chance(10);
            }
            it.stage = r.within(0, stops - 1) as u8;
            it
        })
        .collect();
    let mut input = plain_input(size, items, support);
    // Every other load has pallets among its goods, and some a door that limits their stacks.
    let mut p = Rng(seed ^ 0x5A11E7);
    if p.chance(50) {
        input.items.iter_mut().for_each(|it| it.pallet = p.chance(50));
        input.door = p.chance(50).then(|| p.within(size[2] * 2 / 3, size[2]));
    }
    if r.chance(40) {
        // Values in which every sum is rounded, and that do not follow the volume.
        for it in &mut input.items {
            it.value *= [1.0, 1.0, 1.3][r.within(0, 2) as usize] / 3e6;
        }
    }
    if r.chance(50) {
        input.growth = Growth::FrontWall;
    }
    if heavy && r.chance(40) {
        input.max_weight = r.within(200, 3000) as f64;
    }
    if r.chance(20) {
        let a = [r.within(0, size[0] - 20), 0, 0];
        input.blocked.push(Cuboid::at(a, [20, 8, 10]));
    }
    if r.chance(30) {
        let d = [r.within(5, 20), r.within(5, 20), r.within(5, 20)];
        let c = Cuboid::at([r.within(0, 20), size[1] - d[1], 0], d);
        if !input.blocked.iter().any(|b| b.intersects(&c)) {
            // Goods of the first stage are the ones that shut others in.
            input.fixed.push(Fixed { c, cap: if r.chance(50) { 10.0 } else { 0.0 }, weight: 25.0, stage: 0, pallet: false });
        }
        if stops == 1 && r.chance(50) {
            input.items.iter_mut().for_each(|it| it.stage = 1);
        }
    }
    if r.chance(20) {
        // Shorter than the vehicle: what is fixed may stick out.
        input.size[0] = r.within(20, size[0]);
    }
    if heavy && r.chance(20) {
        // The load may weigh what it wants, but not all of it at the front.
        input.limits.push(Limit { base: 0.0, per_kg: 1.0, per_moment: -1.0 / size[0] as f64, max: 800.0 });
    }
    input
}

/// Everything that is wrong with a plan.
fn faults(input: &EngineInput, plan: &[Group]) -> Vec<String> {
    let mut out = Vec::new();
    let hold = Cuboid::new([0; 3], input.size);
    let mut boxes: Vec<(usize, Cuboid)> = Vec::new();
    for g in plan {
        for p in g.pieces() {
            boxes.push((g.item as usize, Cuboid::at(p, g.unit)));
        }
    }
    let mut used = vec![0; input.items.len()];
    let mut weight: f64 = input.fixed.iter().map(|f| f.weight).sum();
    for (i, (k, c)) in boxes.iter().enumerate() {
        let it = &input.items[*k];
        used[*k] += 1;
        weight += it.weight as f64;
        if !hold.contains(c) {
            out.push(format!("{c:?} sticks out"));
        }
        if !it.orients.contains(&c.dims()) {
            out.push(format!("{c:?} is turned in a way that is not allowed"));
        }
        let others = boxes[..i].iter().map(|b| &b.1).chain(&input.blocked).chain(input.fixed.iter().map(|f| &f.c));
        for o in others {
            if c.intersects(o) {
                out.push(format!("{c:?} overlaps {o:?}"));
            }
        }
    }
    for (n, it) in used.iter().zip(&input.items) {
        if *n > it.count {
            out.push(format!("{n} boxes of a kind that has {}", it.count));
        }
    }
    if weight > input.max_weight * 1.000_01 {
        out.push(format!("{weight} kg on board, {} allowed", input.max_weight));
    }
    if input.support == Support::Full {
        stand_faults(input, &boxes, &mut out);
    }
    out.extend(super::testing::pallet_fault(input, &boxes));
    out
}

fn stand_faults(input: &EngineInput, boxes: &[(usize, Cuboid)], out: &mut Vec<String>) {
    let foot = |c: &Cuboid| c.size(0) as f64 * c.size(1) as f64;
    // From the top down: the pressure on every top, counting the heaviest column only.
    let mut order: Vec<usize> = (0..boxes.len()).collect();
    order.sort_by_key(|&i| -boxes[i].1.a[2]);
    let mut on_top = vec![0.0f64; boxes.len()];
    for i in order {
        let (k, c) = &boxes[i];
        let it = &input.items[*k];
        if on_top[i] > it.top_load as f64 / foot(c) * 1.001 {
            out.push(format!("{c:?} carries more than it can"));
        }
        if c.a[2] == 0 {
            continue;
        }
        if it.floor_only {
            out.push(format!("{c:?} belongs on the floor"));
        }
        let press = on_top[i] + it.weight as f64 / foot(c);
        let mut carried = 0;
        for (j, (_, b)) in boxes.iter().enumerate() {
            if b.b[2] == c.a[2] && b.footprint_overlap(c) > 0 {
                carried += b.footprint_overlap(c);
                on_top[j] = on_top[j].max(press);
            }
        }
        for f in &input.fixed {
            if f.c.b[2] == c.a[2] && f.c.footprint_overlap(c) > 0 {
                carried += f.c.footprint_overlap(c);
                if press > f.cap as f64 * 1.001 {
                    out.push(format!("{c:?} is too heavy for the goods below it"));
                }
            }
        }
        if (carried as f64) < foot(c) {
            out.push(format!("{c:?} hangs in the air"));
        }
    }
    // Later stages leave the hold first, so nothing loaded before may stand in their way.
    let fixed = input.fixed.iter().map(|f| (f.stage, f.c));
    let loaded: Vec<(u8, Cuboid)> = boxes.iter().map(|(k, c)| (input.items[*k].stage, *c)).chain(fixed).collect();
    for (k, c) in boxes {
        for (stage, b) in &loaded {
            let beside = overlap(c.a[1], c.b[1], b.a[1], b.b[1]) > 0 && overlap(c.a[2], c.b[2], b.a[2], b.b[2]) > 0;
            if input.items[*k].stage > *stage && beside && c.a[0] < b.b[0] {
                out.push(format!("{c:?} is shut in by {b:?}"));
            }
        }
    }
}

fn value_of(input: &EngineInput, plan: &[Group]) -> f64 {
    plan.iter().map(|g| input.items[g.item as usize].value * g.count() as f64).sum()
}

#[test]
fn every_plan_is_sound() {
    for seed in 0..160 {
        let input = random_input(seed);
        // Repairs far more often than normal, so that they are tried on every kind of load.
        let params = Params { polish_every: 40, max_blocks: 1_500, ..Params::default() };
        let mut s = Solver::new(input.clone(), params);
        for stop in [1, 20, 200, 1_000] {
            s.step(|r| r >= stop);
            let plan = s.best_groups();
            assert_eq!(faults(&input, &plan), Vec::<String>::new(), "problem {seed} after {stop}");
            let value = value_of(&input, &plan);
            assert!(s.best_value() <= value * (1.0 + 1e-9), "problem {seed}: {} promised, {value} loaded", s.best_value());
            if input.limits.is_empty() {
                assert!((s.best_value() - value).abs() <= value * 1e-9, "problem {seed}: {} is not {value}", s.best_value());
            }
            assert_eq!(s.best().placements.len(), plan.iter().map(|g| g.count() as usize).sum::<usize>());
        }
    }
}

#[test]
fn equal_effort_gives_equal_plans() {
    for seed in 200..212 {
        let run = |stops: &[u64]| {
            let mut s = Solver::new(random_input(seed), Params { polish_every: 100, ..Params::default() });
            for &stop in stops {
                s.step(|r| r >= stop);
            }
            (s.best_groups(), s.best_value().to_bits())
        };
        // How often the caller looks at the clock must not matter either.
        assert_eq!(run(&[600]), run(&[1, 2, 50, 51, 300, 600]), "problem {seed}");
    }
}

#[test]
fn the_repair_makes_room_for_a_better_box() {
    let items =
        vec![EngineItem::plain(vec![[10, 10, 10]], 1), EngineItem::plain(vec![[15, 10, 10]], 2), EngineItem::plain(vec![[5, 5, 5]], 8)];
    for support in [Support::None, Support::Full] {
        let input = plain_input([30, 10, 20], items.clone(), support);
        // The box in the middle leaves a gap of 5 that the second long box could use.
        let stack = Group { item: 2, pos: [0, 0, 10], unit: [5; 3], n: [2, 2, 2] };
        let mut plan = vec![
            Group { item: 1, pos: [0; 3], unit: [15, 10, 10], n: [1; 3] },
            Group { item: 0, pos: [15, 0, 0], unit: [10; 3], n: [1; 3] },
            stack,
        ];
        let before = value_of(&input, &plan);
        let mut repair = polish::Polish::new(&input).unwrap();
        let gain = repair.run(&mut plan);
        assert_eq!(faults(&input, &plan), Vec::<String>::new());
        assert_eq!(value_of(&input, &plan), before + gain);
        // All goods are on board, and the stack that was not in the way is still one stack.
        assert_eq!(gain, 1_500.0);
        assert!(plan.contains(&stack));
    }
}

#[test]
fn the_repair_does_not_slide_a_box_onto_delicate_goods() {
    let boxed = |d: [i32; 3], top_load: f32| EngineItem { weight: 10.0, top_load, ..EngineItem::plain(vec![d], 1) };
    let items = vec![boxed([10, 10, 10], 5.0), boxed([10, 10, 10], 100.0), boxed([10, 10, 20], 100.0), boxed([10, 10, 10], 100.0)];
    let input = plain_input([30, 10, 20], items, Support::Full);
    // The last box could stand against the front wall, but only on the first one.
    let at = |item: u32, x: i32| Group { item, pos: [x, 0, 0], unit: input.items[item as usize].orients[0], n: [1; 3] };
    let mut plan = vec![at(0, 0), at(1, 10), at(2, 20)];
    let gain = polish::Polish::new(&input).unwrap().run(&mut plan);
    assert_eq!(faults(&input, &plan), Vec::<String>::new());
    assert_eq!(gain, 1_000.0);
}

#[test]
fn the_repair_does_not_swap_equal_boxes() {
    // 0.7 has no exact counterpart in either floating point format, and rounded differently
    // the box in the hold looks cheaper than its twin outside.
    let mut item = EngineItem::plain(vec![[10, 10, 10]], 9);
    item.value = 0.7;
    let input = plain_input([25, 10, 10], vec![item], Support::None);
    let mut plan = vec![Group { item: 0, pos: [0; 3], unit: [10; 3], n: [2, 1, 1] }];
    let before = plan.clone();
    assert_eq!(polish::Polish::new(&input).unwrap().run(&mut plan), 0.0);
    assert_eq!(plan, before);
}

#[test]
fn the_repair_never_costs_anything_and_often_helps() {
    let (mut helped, mut tried) = (0, 0);
    for seed in 300..360 {
        let input = random_input(seed);
        let run = |pool| {
            let mut s = Solver::new(input.clone(), Params { polish_pool: pool, polish_every: 50, ..Params::default() });
            let info = s.step(|r| r >= 400);
            (s.best_value(), info.rollouts)
        };
        let (with, without) = (run(16), run(0));
        assert!(with.0 >= without.0 * (1.0 - 1e-12), "problem {seed}: {} with repair, {} without", with.0, without.0);
        // Nothing can be repaired where everything is on board.
        let all: f64 = input.items.iter().map(|i| i.value * i.count as f64).sum();
        tried += (without.0 < all * (1.0 - 1e-9) && polish::Polish::new(&input).is_some()) as u32;
        helped += (with.0 > without.0 * (1.0 + 1e-9)) as u32;
    }
    assert!(helped * 5 > tried, "helped in {helped} of {tried}");
}

#[test]
fn a_load_that_fits_completely_ends_the_search() {
    let items = vec![EngineItem::plain(vec![[10, 10, 10]], 8), EngineItem::plain(vec![[20, 10, 5]], 4)];
    let mut s = Solver::new(plain_input([30, 20, 20], items, Support::Full), Params::default());
    let info = s.step(|r| r >= 1_000_000);
    assert!(info.finished);
    assert_eq!(s.best().volume(), 12_000);
}

#[test]
fn a_search_without_hope_comes_to_an_end() {
    // Three boxes of which only two fit, whatever the search does.
    let items = vec![EngineItem::plain(vec![[6, 10, 10]], 3)];
    let mut s = Solver::new(plain_input([14, 10, 10], items, Support::None), Params::default());
    let info = s.step(|r| r >= 1_000_000);
    assert!(info.finished && info.rollouts < 1_000_000);
    assert_eq!(s.best().placements.len(), 2);
    // Small loads of every kind. Whether a round allows voids must not keep the search going.
    for seed in 0..80 {
        let mut r = Rng(7_000 + seed);
        let size = [r.within(12, 18), r.within(8, 12), r.within(8, 12)];
        let items = (0..r.within(1, 3))
            .map(|_| {
                let d = [r.within(4, 10), r.within(4, 8), r.within(4, 8)];
                EngineItem::plain(turned(d, &mut r), r.within(1, 2) as u32)
            })
            .collect();
        let support = if seed % 2 == 0 { Support::Full } else { Support::None };
        let mut s = Solver::new(plain_input(size, items, support), Params { min_fill: 0.6, ..Params::default() });
        let mut calls = 0;
        let info = s.step(|_| {
            calls += 1;
            calls >= 3_000_000
        });
        assert!(info.finished, "problem {seed}: {info:?}");
    }
}

#[test]
fn blocks_are_sound_and_level_where_they_say_so() {
    for seed in 0..60 {
        let mut input = random_input(1_000 + seed);
        input.support = Support::Full;
        for it in &mut input.items {
            it.stage = 0;
        }
        let list = blocks::generate(&input, &Params { max_blocks: 1_200, min_fill: 0.8, ..Params::default() });
        assert!(list.len() <= 1_200);
        for (id, b) in list.iter().enumerate() {
            let mut plan = Vec::new();
            blocks::grids_of(&list, id, [0; 3], &mut plan);
            // A block is a small plan in a hold of its own size.
            let mut own = plain_input(b.dim, input.items.clone(), Support::Full);
            own.max_weight = input.max_weight;
            for it in &mut own.items {
                it.floor_only = false;
            }
            assert_eq!(faults(&own, &plan), Vec::<String>::new(), "problem {seed}, block {b:?}");
            assert_eq!(b.boxes, plan.iter().map(Group::count).sum::<u32>());
            let lid = Cuboid::new([0, 0, 0], [b.lid[0], b.lid[1], b.dim[2]]);
            let level: i64 = plan
                .iter()
                .flat_map(|g| g.pieces().map(|p| Cuboid::at(p, g.unit)))
                .filter(|c| c.b[2] == b.dim[2])
                .map(|c| c.footprint_overlap(&lid))
                .sum();
            assert!(b.lid[0] > 0 && b.lid[1] > 0 && hold_area(&lid) == level, "problem {seed}, block {b:?}");
        }
    }
}

fn hold_area(c: &Cuboid) -> i64 {
    c.size(0) as i64 * c.size(1) as i64
}

#[test]
fn the_first_plan_comes_at_once() {
    // A long list of goods: the first completion must not wait for anything but the blocks.
    let mut r = Rng(5);
    let items = (0..100)
        .map(|_| {
            let d = [r.within(200, 1200), r.within(200, 800), r.within(100, 900)];
            EngineItem::plain(turned(d, &mut r), r.within(1, 60) as u32)
        })
        .collect();
    let mut s = Solver::new(plain_input([13_600, 2_480, 2_700], items, Support::Full), Params::default());
    let info = s.step(|_| true);
    assert!(info.rollouts <= 1);
    s.step(|r| r >= 1);
    assert!(s.best().volume() > 0);
}

/// A long list of goods has more ways to lie than 16 bits can count.
#[test]
fn every_way_of_every_kind_keeps_its_own_number() {
    let mut items = vec![EngineItem::plain(vec![[10, 11, 10], [11, 10, 10]], 1); 32_999];
    items.push(EngineItem::plain(vec![[20, 21, 20], [21, 20, 20]], 1));
    let mut input = plain_input([21, 21, 20], items, Support::Full);
    input.growth = Growth::FrontWall;
    let mut s = Solver::new(input, Params::default());
    s.step(|r| r >= 1);
    let plan = s.best();
    assert_eq!(plan.placements.len(), 1, "{:?}", plan.placements);
    assert_eq!((plan.placements[0].item, plan.placements[0].dim[2]), (32_999, 20));
}
