//! Cargo securing of whole arrangements. The expected numbers were calculated by hand from
//! the equations of EN 12195-1:2010, the CTU Code and VDI 2700; the comments show how.

use loadplan_core::model::*;
use loadplan_core::secure::formulas::{Acc, slip, topover_count, topover_grip, wall_force, whole};
use loadplan_core::secure::rules::{Dir, Leg, RuleSet};
use loadplan_core::secure::*;
use proptest::prelude::*;
use serde_json::json;

const L: [f64; 4] = [0.4, 0.0, 0.25, 0.3];
const XL: [f64; 4] = [0.5, 0.4, 0.3, 0.3];

fn vehicle(kind: &str, inner: [i32; 3], payload: f64, tare: f64, b: [f64; 4]) -> Vehicle {
    serde_json::from_value(json!({ "id": "v", "name": "v", "kind": kind, "inner": inner, "payload": payload, "tare": tare,
        "body": { "front": b[0], "side": b[1], "rear": b[2], "mu": b[3] } }))
    .unwrap()
}

fn semi(body: [f64; 4]) -> Vehicle {
    vehicle("semi", [13_600, 2_480, 2_700], 24_500.0, 15_500.0, body)
}

/// Blocks as (kind, kg of one piece, stop, position, unit, count).
type Block = (Kind, f64, u32, [i32; 3], [i32; 3], [u32; 3]);

fn load(v: Vehicle, blocks: &[Block]) -> (Load, VehiclePlan) {
    let items = blocks.iter().map(|&(kind, weight, stop, _, size, n)| {
        let turn = Turn::Upright;
        Item {
            id: String::new(),
            name: String::new(),
            size,
            weight,
            qty: n.iter().product(),
            turn,
            top_load: None,
            floor_only: false,
            stop,
            kind,
        }
    });
    let groups = blocks.iter().enumerate().map(|(i, b)| Group { item: i as u32, pos: b.3, unit: b.4, n: b.5 }).collect();
    let stops = blocks.iter().map(|b| b.2).max().unwrap_or(0) + 1;
    let load = Load {
        name: String::new(),
        items: items.collect(),
        stops: vec![Stop { name: String::new() }; stops as usize],
        fleet: vec![FleetEntry { vehicle: v, count: None, cost: 0.0 }],
        rules: Rules::default(),
    };
    (load, VehiclePlan { fleet: 0, groups, stats: Stats::default() })
}

fn run(v: Vehicle, blocks: &[Block], o: &Options) -> Securing {
    let (load, plan) = load(v, blocks);
    let s = secure(&load, &plan, o).unwrap();
    s.states.iter().for_each(|st| follow(st, &plan.groups));
    s
}

/// 33 euro pallets of 720 kg, 23.76 t: 11 rows, three side by side, 40 mm to each side.
fn pallets(height: i32) -> Vec<Block> {
    vec![(Kind::Pallet, 720.0, 0, [0, 40, 0], [1_200, 800, height], [11, 3, 1])]
}

fn count(s: &State, reason: Reason) -> u32 {
    s.counts.iter().find(|c| c.0 == reason).map_or(0, |c| c.1)
}

fn find(s: &State, kind: Kinds, dir: Dir) -> &Check {
    s.checks.iter().find(|c| c.kind == kind && c.dir == dir).unwrap()
}

fn near(a: f64, b: f64) {
    assert!((a - b).abs() < 0.01 * b.abs().max(1.0), "{a} is not {b}");
}

/// What must be true of every answer, checked without the code that made it.
fn follow(s: &State, groups: &[Group]) {
    let of = |i: u32| s.sections[i as usize].count as f64;
    for c in &s.checks {
        // The farthest goods push first; friction to spare holds back what comes behind.
        let left = c.members.iter().rev().fold(0.0, |push: f64, m| (push + m.need - of(m.section) * m.grip).max(0.0));
        assert!(left <= c.wall + 1e-3 || s.count >= 400, "{:?} {:?} is short by {} kN", c.kind, c.dir, left - c.wall);
    }
    assert_eq!(s.count, s.sections.iter().map(|k| k.count).sum::<u32>());
    assert_eq!(s.count as usize, s.straps.len());
    let goods: Vec<&Group> = s.groups.iter().map(|&g| &groups[g as usize]).collect();
    for k in &s.straps {
        let under: Vec<&&Group> = goods.iter().filter(|g| g.pos[0] < k.x && k.x < g.pos[0] + g.dim()[0]).collect();
        assert!(!under.is_empty(), "strap at {} hangs over a gap", k.x);
        for g in under {
            let top = g.pos[2] + g.dim()[2];
            for y in [g.pos[1], g.pos[1] + g.dim()[1]] {
                let w = k.path.windows(2).find(|w| w[0][0] <= y && y <= w[1][0]).unwrap();
                let z = w[0][1] as f64 + (w[1][1] - w[0][1]) as f64 * (y - w[0][0]) as f64 / (w[1][0] - w[0][0]).max(1) as f64;
                assert!(z >= top as f64 - 1.0, "strap at {} cuts through goods", k.x);
            }
        }
    }
}

// ------------------------------------------------------------------ walls

/// Forwards 23.76 t · 9.81 · (0.8 − 0.45) = 81.6 kN. The wall of code L takes 50 kN at most,
/// one strap 2 · 0.45 · sin 89° · 2.5 kN / 1.25 = 1.80 kN: 31.6 / 1.80 = 17.5.
#[test]
fn front_wall_and_straps_share_the_load() {
    let s = run(semi(L), &pallets(2_100), &Options::default());
    let st = &s.states[0];
    assert_eq!((s.rules, s.walls.id.as_str(), s.states.len()), (RuleSet::En, "tiltL", 1));
    assert_eq!((st.count, st.by, st.front.why), (18, Reason::Front, Why::Holds));
    let c = find(st, Kinds::Slide, Dir::Front);
    near(c.need, 81.58);
    near(c.wall, 50.0);
    near(c.members[0].grip, 1.80);
    assert_eq!((c.count, c.fs), (18, Some(1.25)));
    // To the side 11.65 / 2.05 = 5.7; tilting 27.75 kN against three rows, 2.60 kN each: 10.7.
    assert_eq!((count(st, Reason::Side), count(st, Reason::TiltSide)), (6, 11));
    let tilt = find(st, Kinds::Tilt, Dir::Side);
    near(tilt.need, 27.75);
    assert_eq!((tilt.members[0].rows, tilt.second, tilt.z), (3, false, 1_050));
    // Tilting forwards 53.3 kN, 3.3 more than the wall takes.
    assert_eq!(count(st, Reason::TiltFront), 2);
    // Every second row, and one for 4 t.
    assert_eq!((count(st, Reason::Spread), count(st, Reason::Least)), (6, 6));
    assert!(st.tension > 240.0 && st.tension <= 250.0);
}

/// EN 12642 tests walls loaded over 3/4 of their height, here 2,025 mm. Pallets of 1.90 m get
/// nothing from them: 81.6 / 1.80 = 45.3. The share a certificate states for 800 mm counts.
#[test]
fn walls_count_only_behind_goods_as_high_as_in_the_test() {
    let low = run(semi(XL), &pallets(1_900), &Options::default());
    assert_eq!((low.most, low.states[0].front.why, low.states[0].front.least), (46, Why::Low, 2_025));
    let stated = run(semi(L), &pallets(1_900), &Options { low_front: 0.4, ..Options::default() });
    assert_eq!((stated.most, stated.states[0].front.why), (18, Why::Part));
    // In the 2006 edition code L walls are tested over their whole height.
    let old = Options { old: true, ..Options::default() };
    assert_eq!(run(semi(L), &pallets(2_100), &old).most, 46);
    assert_eq!(run(semi(XL), &pallets(2_100), &old).states[0].front.why, Why::Holds);
}

#[test]
fn no_straps_when_strong_walls_hold_on_all_sides() {
    let tight = Options { fill_rear: true, ..Options::default() };
    let s = run(semi(XL), &pallets(2_100), &tight);
    assert!(s.states[0].enclosed);
    assert_eq!((s.most, s.states[0].by, s.states[0].straps.len()), (0, Reason::None, 0));
    // With less friction than 0.3 the rule for travelling without straps is not met; forwards
    // 128.2 kN push and the wall takes 120.2: 8.0 / 1.0 kN = 8.03.
    let s = run(semi(XL), &pallets(2_100), &Options { pair: "own".into(), mu: 0.25, ..tight.clone() });
    assert_eq!((s.most, s.states[0].enclosed), (9, false));
    // A curtain without strength holds nothing: 11 straps against tilting to the side.
    assert_eq!(run(semi(L), &pallets(2_100), &tight).states[0].count.max(11), 18);
    // An open tail, 400 mm: only the straps hold backwards.
    let open = run(semi(XL), &pallets(2_100), &Options::default());
    assert_eq!((open.most, open.states[0].rear.why, open.states[0].rear.gap), (6, Why::Gap, 400));
}

// ------------------------------------------------------------------ friction

/// On a floor that is not swept the friction factor is 0.2 at most and mats do not help:
/// (23.76 · 9.81 · 0.6 − 50) / (2 · 0.2 · 2.5 / 1.25) = 112.3.
#[test]
fn dirt_takes_the_effect_of_mats() {
    let dirty = Options { clean: false, ..Options::default() };
    let s = run(semi(L), &pallets(2_100), &dirty);
    assert_eq!(s.most, 113);
    assert_eq!(run(semi(L), &pallets(2_100), &Options { mats: Mats::All, ..dirty }).most, 113);
    let sweep = s.advice.iter().find(|a| a.id == Measure::Sweep).unwrap();
    assert_eq!(sweep.most, 18);
    assert!(!s.advice.iter().any(|a| a.id == Measure::Mats));
}

/// Two tiers: the upper 11.88 t stand on shrink film (0.30) and reach the upper half of the
/// wall: (58.3 − 25) / 1.2 = 27.7. Mats under the lower tier change nothing up there.
#[test]
fn upper_tiers_are_checked_on_their_own() {
    let two = vec![(Kind::Pallet, 360.0, 0, [0, 40, 0], [1_200, 800, 1_050], [11, 3, 2])];
    let s = run(semi(L), &two, &Options::default());
    assert_eq!(s.most, 28);
    let c = find(&s.states[0], Kinds::Upper, Dir::Front);
    near(c.need, 58.27);
    near(c.wall, 25.0);
    assert_eq!((c.z, c.members[0].mu), (1_050, 0.30));
    assert_eq!(run(semi(L), &two, &Options { mats: Mats::Floor, ..Options::default() }).most, 28);
    // With mats in between the wall is enough forwards; tilting to the side is left.
    let all = run(semi(L), &two, &Options { mats: Mats::All, ..Options::default() });
    assert_eq!((all.most, all.states[0].by), (11, Reason::TiltSide));
}

/// The worked example of the research: 24 t, 400 daN, 75 degrees, test load 27 t.
#[test]
fn worked_example_of_24_tonnes() {
    let n = |c: f64, fs: f64, wall: f64| {
        [0.20, 0.45, 0.60].map(|mu| {
            let a = Acc { c, cz: 1.0 };
            whole(topover_count(24.0, wall.min(24.0 * slip(mu, a).max(0.0)), mu, a, topover_grip(2.0 / fs, mu, 75.0, 4.0)))
        })
    };
    assert_eq!(n(0.8, 1.25, 0.0), [115, 30, 13]);
    assert_eq!(n(0.8, 1.25, wall_force(0.4, 27.0, Some(50.0))), [74, 12, 0]);
    assert_eq!(n(0.8, 1.25, wall_force(0.5, 27.0, None)), [8, 0, 0]);
    assert_eq!(n(0.5, 1.1, 0.0), [51, 4, 0]);
}

// ------------------------------------------------------------------ sections

/// A machine of 6 t alone: 20.6 kN forwards, sin 77.6° · 1.8 = 1.758 kN each: 11.7. Instead
/// four diagonal lashings of 27.2 / (2 · (0.5 + 0.3375 · 0.707)) = 18.4 kN, or a loop around
/// the front, which holds 22.6 kN.
#[test]
fn unit_that_stands_free() {
    let machine = [(Kind::Crate, 6_000.0, 0, [5_000, 440, 0], [3_000, 1_600, 2_000], [1, 1, 1])];
    let s = run(semi(L), &machine, &Options::default());
    let st = &s.states[0];
    assert_eq!((s.most, st.by, st.front.why), (12, Reason::Front, Why::Gap));
    near(st.sections[0].alpha, 77.57);
    near(st.cross[0].lc, 1_842.7);
    assert_eq!((st.cross[0].dir, st.cross[0].tilts), (Dir::Front, false));
    let s = run(semi(L), &machine, &Options { loops: 1, ..Options::default() });
    let c = find(&s.states[0], Kinds::Slide, Dir::Front);
    near(c.wall, 22.63);
    // Two at least on goods that stand free.
    assert_eq!((c.by, s.most, s.states[0].by), (By::Loops, 2, Reason::Side));
    assert_eq!(s.states[0].loops[0].path[1], [5_000, 440, 2_000]);
    // Friction alone would do with mats, the rule of two stays.
    let mats = Options { mats: Mats::Floor, loops: 1, ..Options::default() };
    let s = run(semi(L), &machine, &mats);
    assert_eq!((s.most, count(&s.states[0], Reason::Side), count(&s.states[0], Reason::Pair)), (2, 0, 2));
}

/// Two blocks of 10.8 t, 37.1 kN each. With 500 mm between them the wall holds only the first
/// one: 37.1 / 1.80 = 20.6. With 100 mm it holds 50 of 74.2 kN: 13.4.
#[test]
fn a_wide_gap_takes_the_wall_away() {
    let at = |x: i32| {
        let one = |x| (Kind::Pallet, 720.0, 0, [x, 40, 0], [1_200, 800, 2_100], [5, 3, 1]);
        [one(0), one(x)]
    };
    let apart = run(semi(L), &at(6_500), &Options::default());
    assert_eq!(apart.states[0].sections.iter().map(|k| (k.from, k.count)).collect::<Vec<_>>(), [(0, 5), (6_500, 21)]);
    let close = run(semi(L), &at(6_100), &Options::default());
    assert_eq!((close.states[0].count, close.states[0].by), (14, Reason::Front));
    assert_eq!(close.states[0].sections.len(), 2);
}

/// Behind a lower stretch the upper tier leans on nothing: 3.24 t · 9.81 · 0.5 / 1.2 = 13.2.
#[test]
fn a_step_in_height_leaves_the_upper_tier_to_the_straps() {
    let tier = |x, rows, tiers| (Kind::Pallet, 360.0, 0, [x, 40, 0], [1_200, 800, 1_050], [rows, 3, tiers]);
    let s = run(semi(L), &[tier(0, 3, 2), tier(3_600, 3, 1), tier(7_200, 3, 2)], &Options::default());
    let st = &s.states[0];
    assert_eq!(st.sections.iter().map(|k| (k.from, k.top)).collect::<Vec<_>>(), [(0, 2_100), (3_600, 1_050), (7_200, 2_100)]);
    let alone =
        st.checks.iter().find(|c| c.kind == Kinds::Upper && c.dir == Dir::Front && c.by == By::None && c.members[0].section == 2).unwrap();
    assert_eq!((alone.count, alone.members[0].kg, alone.z), (14, 3_240.0, 1_050));
    assert!(st.sections[2].count >= 14 && st.sections[1].count < 14);
}

/// A last row with one pallet instead of three is a section of its own. Nothing holds that
/// pallet to the side, and behind the full rows two thirds of the width are open: 22.3 t
/// push backwards with 10.95 kN, 10.95 / 2.045 = 5.4.
#[test]
fn a_single_pallet_behind_full_rows() {
    let row = |x, rows, side| (Kind::Pallet, 720.0, 0, [x, 40, 0], [1_200, 800, 2_100], [rows, side, 1]);
    let s = run(semi(XL), &[row(0, 10, 3), row(12_000, 1, 1)], &Options { fill_rear: true, ..Options::default() });
    let last = &s.states[0].sections[1];
    assert_eq!((last.from, last.side.why, last.enclosed), (12_000, Why::Gap, false));
    assert_eq!((s.states[0].sections[0].enclosed, s.states[0].sections[0].count, last.count), (false, 5, 1));
    assert_eq!(count(&s.states[0], Reason::Rear), 6);
}

/// Bars behind the goods hold what the open tail does not: 11.65 kN are 1,200 daN.
#[test]
fn bars_behind_the_goods() {
    let s = run(semi(XL), &pallets(2_100), &Options::default());
    assert_eq!(s.states[0].bar, 1_200.0);
    let advice = s.advice.iter().find(|a| a.id == Measure::Bar).unwrap();
    assert_eq!((advice.value, advice.most), (1_200.0, 0));
    let s = run(semi(XL), &pallets(2_100), &Options { bar: 1_200.0, ..Options::default() });
    assert_eq!((s.most, find(&s.states[0], Kinds::Slide, Dir::Rear).by), (0, By::Bar));
    // Too weak ones are not made to look strong enough.
    assert!(run(semi(XL), &pallets(2_100), &Options { bar: 1_100.0, ..Options::default() }).most > 0);
}

// ------------------------------------------------------------------ stops

/// After the first stop half of the load is left. The tail that was full is open then.
#[test]
fn every_stop_is_calculated_again() {
    let block = |x, stop| (Kind::Pallet, 720.0, stop, [x, 40, 0], [1_200, 800, 2_100], [5, 3, 1]);
    let s = run(semi(XL), &[block(0, 1), block(6_000, 0)], &Options { fill_rear: true, ..Options::default() });
    assert_eq!(s.states.iter().map(|st| (st.after, st.groups.clone())).collect::<Vec<_>>(), [(0, vec![0, 1]), (1, vec![0])]);
    // 1.6 m to the doors cannot be filled, so the tail is open from the start: 21.6 t / 4 t.
    assert_eq!((s.states[0].count, s.states[1].count), (6, 3));
    assert_eq!((s.states[1].rear.gap, s.states[1].rear.why), (7_600, Why::Gap));
    near(s.states[1].kg, 10_800.0);
    assert_eq!(s.most, 6);
}

// ------------------------------------------------------------------ other rule sets

/// Container on road and open sea after the CTU Code: walls by the height in contact.
#[test]
fn full_container_after_the_ctu_code() {
    let v = vehicle("container", [5_898, 2_352, 2_393], 28_200.0, 2_200.0, [0.4, 0.6, 0.4, 0.3]);
    let cartons = [(Kind::Carton, 40.0, 0, [0, 0, 0], [589, 392, 400], [10, 6, 5])];
    let s = run(v, &cartons, &Options::default());
    let st = &s.states[0];
    assert_eq!((s.rules, s.legs.as_slice()), (RuleSet::Ctu, [Leg::Road, Leg::SeaC].as_slice()));
    near(st.front.force, 92.48);
    near(st.sections[0].side.force, 138.5);
    // Tilting to the side at 0.8 g on the open sea pushes harder than sliding.
    let tilt = find(st, Kinds::Tilt, Dir::Side);
    assert_eq!((tilt.leg, tilt.c), (Leg::SeaC, 0.8));
    near(tilt.need, 71.1);
    assert_eq!((s.most, st.enclosed), (0, true));
    // Nobody has published a friction factor for cartons on a plywood floor.
    assert!(st.notes.iter().any(|n| n.code == NoteCode::Assumed));
}

/// Van up to 3.5 t after VDI 2700: 0.8 g forwards, 0.6 g to the side, 1.8 instead of 2 / fs
/// and the friction of moving goods, 0.25 for wood on plywood where EN 12195-1 has 0.45.
/// Forwards 0.6 t · 9.81 · (0.8 − 0.25) = 3.24 kN; a strap holds 1.8 · 0.25 · 0.784 · 2.5 kN
/// = 0.882 kN: 3.7 straps. Tilting to the side is asked with 0.7 g: 0.7 · 1.5 > 1.
#[test]
fn van_after_vdi_2700() {
    let v = || vehicle("van", [4_300, 1_750, 1_900], 1_200.0, 2_100.0, [0.0, 0.0, 0.0, 0.3]);
    let pallet = [(Kind::Pallet, 600.0, 0, [0, 0, 0], [1_200, 800, 1_200], [1, 1, 1])];
    let s = run(v(), &pallet, &Options::default());
    let (front, side) = (find(&s.states[0], Kinds::Slide, Dir::Front), find(&s.states[0], Kinds::Tilt, Dir::Side));
    assert_eq!((s.rules, s.point, front.fs, front.transfer), (RuleSet::Vdi, 500.0, None, 1.8));
    near(front.need, 3.237);
    near(front.members[0].grip, 0.882);
    assert_eq!((s.most, find(&s.states[0], Kinds::Slide, Dir::Side).c), (4, 0.6));
    near(side.need, 0.6 * 9.81 * (0.7 - 1.0 / 1.5));

    // The partition behind the driver after DIN 75410-3 holds half of the payload. It counts
    // by the part the pallet touches, 0.5 · 1.2 t · 9.81 · 1200/1900 · 1200/(1750 − 150)
    // = 2.79 kN, and not at all behind less than half of the width.
    let van = Options { walls: "van".into(), ..Options::default() };
    let across = run(v(), &[(Kind::Pallet, 600.0, 0, [0, 0, 0], [800, 1_200, 1_200], [1, 1, 1])], &van);
    near(across.states[0].front.force, 2.788);
    assert_eq!(find(&across.states[0], Kinds::Slide, Dir::Front).count, 1);
    let along = run(v(), &pallet, &van);
    assert_eq!((along.states[0].front.why, along.states[0].front.gap, along.most), (Why::Narrow, 0, 4));

    // Cartons on plywood are in no list of sliding friction: its lowest figure, and a note.
    let s = run(v(), &[(Kind::Carton, 10.0, 0, [0, 0, 0], [400, 400, 400], [4, 4, 2])], &Options::default());
    let note = s.states[0].notes.iter().find(|n| n.code == NoteCode::Assumed).unwrap();
    assert_eq!((note.value, s.states[0].sections[0].mu), (0.2, 0.2));
    // Four diagonals hold with the friction as it is, a second factor of 0.75 would be wrong.
    assert_eq!((RuleSet::Vdi.moving_mu(false), RuleSet::En.moving_mu(false), RuleSet::En.moving_mu(true)), (1.0, 0.75, 1.0));
}

/// The choices count for a whole fleet. What was said about the trailer gives the van beside
/// it no walls, no test load of 27 t and no lashing points of 2,000 daN.
#[test]
fn choices_for_another_vehicle_of_the_fleet() {
    let o = Options { walls: "xl".into(), test_load: 27_000.0, point: 4_000.0, lc: 5_000.0, ..Options::default() };
    let pallet = [(Kind::Pallet, 600.0, 0, [0, 0, 0], [800, 1_200, 1_200], [1, 1, 1])];
    let van = run(vehicle("van", [4_300, 1_750, 1_900], 1_200.0, 2_100.0, [0.5, 0.0, 0.0, 0.3]), &pallet, &o);
    assert_eq!((van.walls.id.as_str(), van.test_load, van.point, van.half), ("van", 1_200.0, 1_000.0, 1_000.0));
    let trailer = run(semi(L), &pallet, &o);
    assert_eq!((trailer.walls.id.as_str(), trailer.test_load, trailer.point, trailer.half), ("xl", 27_000.0, 4_000.0, 2_500.0));
    let container = run(vehicle("container", [12_025, 2_348, 2_385], 26_000.0, 3_700.0, [0.4, 0.6, 0.4, 0.3]), &pallet, &o);
    assert_eq!((container.walls.id.as_str(), container.test_load, container.point), ("container", 26_000.0, 2_000.0));
}

/// Two rows of pallets 2.4 m high in the middle of the floor, straps at 79°: an inclined
/// strap presses the rows together with 1 − cos 79° of its tension only.
#[test]
fn friction_between_rows_under_an_inclined_strap() {
    let rows = |kind| run(semi([0.0; 4]), &[(kind, 500.0, 0, [2_000, 440, 0], [1_200, 800, 2_400], [1, 2, 1])], &Options::default());
    let s = rows(Kind::Pallet);
    let m = find(&s.states[0], Kinds::Tilt, Dir::Side).members[0];
    let a = m.alpha.to_radians();
    assert!((78.0..80.0).contains(&m.alpha) && m.rows == 2, "{m:?}");
    near(m.grip, 2.0 / 1.1 * 2.5 * (a.sin() + 0.25 * (1.0 - a.cos())) / 3.0);
    // Loose cartons keep no shape under pressure: no friction between them counts.
    assert_eq!(find(&rows(Kind::Carton).states[0], Kinds::Tilt, Dir::Side).members[0].rows, 1);
}

// ------------------------------------------------------------------ goods that give way

#[test]
fn cartons_that_do_not_bear_straps() {
    let (mut l, plan) = load(semi(L), &[(Kind::Carton, 10.0, 0, [0, 40, 0], [600, 400, 400], [20, 6, 6])]);
    l.items[0].top_load = Some(50.0);
    let s = secure(&l, &plan, &Options::default()).unwrap();
    // 20 cartons along each edge bear 50 kg each, a strap presses with 255 kg: 3 straps.
    assert_eq!((s.states[0].sections[0].bear, s.states[0].bearable), (Some(3), false));
    assert!(s.states[0].count > 3);
    assert!(s.states[0].notes.iter().any(|n| n.code == NoteCode::Crush));
    // Edge profiles that spread one strap over six cartons.
    assert_eq!(s.states[0].sections[0].profile, 3_600);
    // A stronger ratchet presses harder, so it is no way out.
    assert!(!s.advice.iter().any(|a| a.bearable && a.id == Measure::Ratchet));
}

// ------------------------------------------------------------------ straps and odd input

#[test]
fn straps_lie_in_the_middle_of_blocks() {
    let s = run(semi(L), &pallets(2_100), &Options::default());
    let x: Vec<i32> = s.states[0].straps.iter().map(|k| k.x).collect();
    assert!(x.windows(2).all(|w| w[1] - w[0] >= 500), "{x:?}");
    assert!(x.iter().all(|x| (100..=1_100).contains(&(x % 1_200))), "{x:?}");
    // Six straps: first and last row, and no two rows in between without one.
    let six = run(semi(XL), &pallets(2_100), &Options::default());
    assert_eq!(six.states[0].straps.iter().map(|k| (k.x - 600) / 1_200).collect::<Vec<_>>(), [0, 2, 4, 6, 8, 10]);
    assert_eq!(six.states[0].sections[0].profile, 2_200);
    // Rows of cartons between two straps need the profile just as much.
    let cartons = run(semi(L), &[(Kind::Carton, 10.0, 0, [0, 40, 0], [600, 400, 400], [20, 6, 2])], &Options::default());
    let k = &cartons.states[0].sections[0];
    assert!((2..20).contains(&k.count), "{k:?}");
    assert_eq!(k.profile, 12_000 / k.count as i32);
}

#[test]
fn odd_options_do_no_harm() {
    let o: Options = serde_json::from_str("{}").unwrap();
    assert_eq!(o, Options::default());
    for bad in [
        json!({ "stf": 0, "lc": 0, "point": -5, "bar": -100 }),
        json!({ "mu": 1e9, "pair": "own", "testLoad": 1e12 }),
        json!({ "mu": -3, "pair": "own", "walls": "own", "front": -1, "side": 1e9 }),
        json!({ "walls": "nonsense", "pair": "cardboard__cardboard", "loops": 4_000_000_000u32, "legs": ["seaC", "seaC"] }),
    ] {
        let s = run(semi(L), &pallets(2_100), &serde_json::from_value(bad).unwrap());
        assert!(s.states[0].checks.iter().all(|c| c.need.is_finite() && c.hold.is_finite()));
    }
    // A pair that is only in the CTU Code does not enter a calculation after EN 12195-1.
    let s = run(semi(L), &pallets(2_100), &Options { pair: "cardboard__cardboard".into(), ..Options::default() });
    assert_eq!(s.states[0].sections[0].mu, 0.45);
    let (l, mut plan) = load(semi(L), &pallets(2_100));
    plan.groups[0].item = 7;
    assert!(secure(&l, &plan, &Options::default()).is_none());
    plan.groups.clear();
    assert!(secure(&l, &plan, &Options::default()).unwrap().states.is_empty());
}

/// Rows of blocks with random sizes, tiers, gaps and stops.
fn rows() -> impl Strategy<Value = Vec<Block>> {
    let kind = prop_oneof![Just(Kind::Pallet), Just(Kind::Carton), Just(Kind::Crate), Just(Kind::Drum)];
    let one = (kind, 20.0..900.0f64, 0u32..3, 300..1_300i32, 300..1_200i32, 250..1_300i32, 1u32..4, 0..400i32);
    prop::collection::vec(one, 1..9).prop_map(|all| {
        let mut x = 0;
        let mut out = Vec::new();
        for (kind, kg, stop, l, w, h, n, gap) in all {
            let (x0, tiers) = (x + if gap > 200 { gap } else { 0 }, (2_600 / h).clamp(1, 3) as u32);
            if x0 + l * n as i32 > 13_600 {
                break;
            }
            out.push((kind, kg, stop, [x0, 0, 0], [l, w, h], [n, (2_480 / w) as u32, tiers]));
            x = x0 + l * n as i32;
        }
        out
    })
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 64, failure_persistence: None, ..ProptestConfig::default() })]

    /// `run` follows every answer on its own; better equipment never asks for more straps.
    #[test]
    fn better_means_never_more_straps(blocks in rows()) {
        prop_assume!(!blocks.is_empty());
        let most = |o: &Options| {
            let s = run(semi(L), &blocks, o);
            s.states.iter().map(|s| s.count).max().unwrap()
        };
        let own = |mu: f64| Options { pair: "own".into(), mu, ..Options::default() };
        let walls = |id: &str| Options { walls: id.into(), ..own(0.3) };
        let base = most(&own(0.3));
        for (name, o) in [("friction", own(0.45)), ("ratchet", Options { stf: 500.0, lc: 2_500.0, ..own(0.3) }), ("walls", walls("xl"))] {
            let n = most(&o);
            prop_assert!(n <= base, "{} straps with better {}, {} without", n, name, base);
        }
        let bare = most(&walls("none"));
        prop_assert!(bare >= base, "{} straps without walls, {} with them", bare, base);
    }
}

/// Goods too low for straps over the top get no advice that only changes their number.
#[test]
fn advice_makes_the_load_hold() {
    let low = (Kind::Crate, 900.0, 0, [2_000, 640, 0], [1_200, 1_200, 200], [3, 1, 1]);
    let (load, plan) = load(semi(L), &[low]);
    let s = secure(&load, &plan, &Options::default()).unwrap();
    assert!(s.states[0].notes.iter().any(|n| n.code == NoteCode::Flat));
    assert!(s.advice.iter().all(|a| a.most == 0), "{:?}", s.advice);
}

// ------------------------------------------------------------------ for the web app

/// Arrangements that need every kind of line in the printed calculation.
fn samples() -> Vec<(&'static str, Vehicle, Vec<Block>, Options)> {
    let pallet = |kg, stop, x, y, h, n| (Kind::Pallet, kg, stop, [x, y, 0], [1_200, 800, h], n);
    let o = Options::default;
    vec![
        ("trailer", semi(L), vec![pallet(720.0, 1, 0, 40, 2_100, [6, 3, 1]), pallet(450.0, 0, 7_200, 40, 1_500, [5, 3, 1])], o()),
        ("dirty", semi(XL), vec![pallet(720.0, 0, 0, 40, 2_100, [11, 3, 1])], Options { clean: false, ..o() }),
        ("tight", semi(XL), vec![pallet(720.0, 0, 0, 40, 2_100, [11, 3, 1])], Options { fill_rear: true, ..o() }),
        ("tall", semi(L), vec![pallet(500.0, 0, 2_000, 440, 2_400, [2, 2, 1])], o()),
        ("tiers", semi(L), vec![pallet(400.0, 0, 0, 40, 1_100, [8, 3, 2])], Options { mats: Mats::Floor, ..o() }),
        (
            "machine",
            semi(L),
            vec![(Kind::Crate, 3_000.0, 0, [3_000, 240, 0], [3_000, 2_000, 1_800], [1, 1, 1])],
            Options { loops: 1, ..o() },
        ),
        ("bar", semi(L), vec![pallet(600.0, 0, 0, 40, 2_100, [6, 3, 1])], Options { bar: 800.0, ..o() }),
        ("cartons", semi(L), vec![(Kind::Carton, 10.0, 0, [0, 40, 0], [600, 400, 400], [20, 6, 6])], o()),
        (
            "container",
            vehicle("container", [12_025, 2_348, 2_385], 26_840.0, 3_640.0, [0.4, 0.6, 0.4, 0.3]),
            vec![pallet(500.0, 0, 0, 0, 1_600, [8, 2, 1])],
            o(),
        ),
        ("van", vehicle("van", [4_300, 1_750, 1_900], 1_200.0, 2_100.0, [0.0; 4]), vec![pallet(400.0, 0, 0, 0, 1_600, [2, 1, 1])], o()),
    ]
}

/// The web app prints these answers line by line and its tests recalculate every line. When
/// the engine answers differently on purpose:
///     LOADPLAN_WRITE=1 cargo test -p loadplan-core --test secure_load web_app
#[test]
fn answers_for_the_web_app() {
    let all: Vec<_> = samples()
        .into_iter()
        .map(|(name, v, blocks, o)| {
            let (mut load, plan) = load(v, &blocks);
            if name == "cartons" {
                load.items[0].top_load = Some(50.0);
            }
            let answer = secure(&load, &plan, &o).unwrap();
            json!({ "name": name, "inner": load.fleet[0].vehicle.inner, "groups": plan.groups, "options": o, "answer": answer })
        })
        .collect();
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/test/lashing.json");
    let now = rounded(json!(all));
    if std::env::var_os("LOADPLAN_WRITE").is_some() {
        std::fs::write(path, serde_json::to_string(&now).unwrap() + "\n").unwrap();
    }
    // The crate also builds without the web app beside it.
    let Ok(kept) = std::fs::read_to_string(path) else { return };
    let kept: serde_json::Value = serde_json::from_str(&kept).unwrap();
    assert!(same(&kept, &now), "web/test/lashing.json is older than the engine, see above");
}

fn rounded(v: serde_json::Value) -> serde_json::Value {
    use serde_json::Value::*;
    match v {
        Number(n) if n.is_f64() => json!((n.as_f64().unwrap() * 1e6).round() / 1e6),
        Array(a) => a.into_iter().map(rounded).collect(),
        Object(o) => Object(o.into_iter().map(|(k, v)| (k, rounded(v))).collect()),
        v => v,
    }
}

fn same(a: &serde_json::Value, b: &serde_json::Value) -> bool {
    use serde_json::Value::*;
    match (a, b) {
        (Number(x), Number(y)) => (x.as_f64().unwrap() - y.as_f64().unwrap()).abs() < 1e-5,
        (Array(x), Array(y)) => x.len() == y.len() && x.iter().zip(y).all(|(x, y)| same(x, y)),
        (Object(x), Object(y)) => x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| same(v, w))),
        _ => a == b,
    }
}

/// A curtain trailer: body of code L, its side walls hold nothing, points of 2,000 daN.
fn curtain() -> Vehicle {
    vehicle("semi", [13_610, 2_480, 2_600], 24_750.0, 15_250.0, [0.4, 0.0, 0.25, 0.3])
}

/// One piece in the middle of the trailer.
fn one(kg: f64, size: [i32; 3]) -> Vec<Block> {
    vec![(Kind::Crate, kg, 0, [(13_610 - size[0]) / 2, (2_480 - size[1]) / 2, 0], size, [1, 1, 1])]
}

fn friction(mu: f64) -> Options {
    Options { pair: "own".into(), mu, ..Options::default() }
}

/// Diagonal lashings never ask more of one than a lashing point holds: 2,000 daN.
#[test]
fn diagonal_lashings_respect_the_lashing_point() {
    let cross = |kg| run(curtain(), &one(kg, [3_600, 2_000, 2_000]), &friction(0.45)).states[0].cross[0].clone();
    // Two of four lashings at 45 and 45 degrees hold cos 45 cos 45 + 0.75 mu sin 45 each.
    let each = |t: f64, mu: f64| {
        let (cos, sin) = (std::f64::consts::FRAC_1_SQRT_2, std::f64::consts::FRAC_1_SQRT_2);
        t * 9.81 * (0.8 - 0.75 * mu) / (2.0 * (cos * cos + 0.75 * mu * sin)) * 100.0
    };
    // 5 t: four lashings will do.
    let x = cross(5_000.0);
    assert_eq!(x.lashings, 4);
    near(x.lc, each(5.0, 0.45));
    // 10 t ask 3,070 daN of each of four: eight lashings with half of that.
    let x = cross(10_000.0);
    assert!(each(10.0, 0.45) > 2_000.0);
    assert_eq!(x.lashings, 8);
    near(x.lc, each(10.0, 0.45) / 2.0);
    // 20 t ask more than 2,000 daN even of eight.
    let x = cross(20_000.0);
    assert_eq!(x.lashings, 0);
    near(x.lc, each(20.0, 0.45));
}

/// Straps over a short load can only go to the points beside it, however many the vehicle has.
#[test]
fn straps_need_points_beside_the_load() {
    for (kg, size, straps) in [(8_000.0, [2_400, 2_000, 1_500], 16), (5_000.0, [1_200, 800, 2_400], 11)] {
        let s = run(curtain(), &one(kg, size), &Options::default());
        let st = &s.states[0];
        assert_eq!(st.count, straps);
        assert!(st.count <= s.pairs);
        let note = st.notes.iter().find(|n| n.code == NoteCode::Beside).unwrap();
        // Points 13,610 / 16 = 851 mm apart, and half of that before and behind the piece.
        assert_eq!(note.value, ((size[0] as f64 + 850.625) / 850.625).floor() + 1.0);
    }
    // 33 euro pallets fill the trailer: the points along all of it serve them.
    let s = run(semi(XL), &pallets(1_500), &Options::default());
    assert!(s.states[0].notes.iter().all(|n| n.code != NoteCode::Beside), "{}", s.states[0].count);
}

/// A perforated side frame has a hole wherever a strap wants one, but no more than three straps
/// a metre hang on it: the number of straps stays, only the points beside the goods change.
#[test]
fn a_side_frame_takes_three_straps_a_metre() {
    let frame = Options { frame: true, ..Options::default() };
    let beside = |v: Vehicle, kg: f64, length: i32, o: &Options| {
        let s = run(v, &one(kg, [length, 2_000, 1_500]), o);
        let st = &s.states[0];
        (st.count, s.pairs, st.notes.iter().find(|n| n.code == NoteCode::Beside).map(|n| n.value as u32))
    };
    // 5 t on 3.6 m: 10 straps, 6 pairs of rings beside it. A frame takes 10.8, so ten whole ones.
    assert_eq!(beside(curtain(), 5_000.0, 3_600, &Options::default()), (10, 16, Some(6)));
    assert_eq!(beside(curtain(), 5_000.0, 3_600, &frame), (10, 40, None));
    // On 1.2 m the frame takes three, the same load needs more.
    let (count, _, have) = beside(curtain(), 5_000.0, 1_200, &frame);
    assert!(count > 3 && have == Some(3), "{count} {have:?}");
    // A short piece still takes three, as many as the metre around it holds.
    let (count, _, have) = beside(curtain(), 1_200.0, 800, &frame);
    assert_eq!((count, have), (3, None));
    // Containers have no such frame.
    let c = vehicle("container", [12_025, 2_350, 2_690], 26_000.0, 3_900.0, [0.4, 0.6, 0.4, 0.3]);
    assert!(!run(c, &one(5_000.0, [3_600, 2_000, 1_500]), &frame).frame);
}

/// A heavy short piece takes most of the straps of the section it shares with a long light one
/// that touches it. The points beside the whole section are not all beside that piece.
#[test]
fn a_heavy_piece_needs_its_points_beside_itself() {
    let both = vec![
        (Kind::Crate, 2_560.0, 0, [512, 790, 0], [800, 900, 1_100], [1, 1, 1]),
        (Kind::Crate, 1_357.0, 0, [1_312, 490, 0], [8_000, 1_500, 600], [1, 1, 1]),
    ];
    // Ten straps over 8.8 m, which the whole length could take: seven of them go over the 0.8 m
    // of the heavy piece, and only three holes of a frame, or two pairs of rings, lie beside it.
    for (frame, have) in [(true, 3), (false, 2)] {
        let s = run(curtain(), &both, &Options { frame, ..Options::default() });
        let st = &s.states[0];
        assert_eq!((st.sections.len(), st.count), (1, 10));
        assert_eq!(st.straps.iter().filter(|k| k.x < 1_312).count(), 7);
        let note = st.notes.iter().find(|n| n.code == NoteCode::Beside).unwrap();
        assert_eq!((note.need, note.value), (7, have as f64), "frame {frame}");
    }
}

/// One hole of the frame holds 2,000 daN, however strong the points were said to be.
#[test]
fn a_hole_of_a_side_frame_holds_2000_dan() {
    let o = Options { frame: true, point: 4_000.0, ..Options::default() };
    assert_eq!(run(curtain(), &one(2_000.0, [3_600, 2_000, 1_500]), &o).point, 2_000.0);
    assert_eq!(run(curtain(), &one(2_000.0, [3_600, 2_000, 1_500]), &Options { frame: false, ..o }).point, 4_000.0);
}
