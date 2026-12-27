//! Goods on pallets as the checker sees them: every pallet by itself, with its deck as a
//! small vehicle, and whole vehicles of pallets down to the planks and the single carton.

use crate::kit::{self, cases, group, item, loaded, must_be_ok, planned, vehicle};
use loadplan_core::model::*;
use loadplan_core::pallet::{Build, Origin, PalletRules, PalletType, Palletized, Unusable, palletize};
use loadplan_core::planner::Invalid;
use proptest::prelude::*;

fn euro() -> PalletType {
    PalletType::common().remove(0)
}

fn rules(height: i32) -> PalletRules {
    PalletRules::new(euro(), height)
}

fn goods(size: [i32; 3], weight: f64, qty: u32) -> Item {
    Item { turn: Turn::Upright, ..item(size, weight, qty) }
}

fn load(items: Vec<Item>) -> Load {
    kit::load(items, vehicle([13_600, 2_480, 2_700]))
}

/// What is wrong with a vehicle plan, apart from the order in which its goods are listed:
/// people walk around a pallet, so it is not loaded from the doors. Nor does it matter here
/// where the weight lies.
fn faults(load: &Load, groups: Vec<Group>) -> Vec<Issue> {
    let all = kit::check(load, &groups).into_iter();
    all.filter(|i| !matches!(i.code, IssueCode::LoadOrder | IssueCode::SideBalance)).collect()
}

/// The load with the goods that stand on pallets as strong as they are there.
fn weakened(load: &Load, rules: &PalletRules, p: &Palletized) -> Load {
    let mut l = load.clone();
    let on_pallets = |i: usize| p.builds.iter().any(|b| b.contents().iter().any(|c| c.0 as usize == i));
    for (_, it) in l.items.iter_mut().enumerate().filter(|(i, _)| on_pallets(*i)) {
        it.top_load = it.top_load.map(|t| t * rules.strength);
    }
    l
}

/// What the checker says about one pallet by itself: its deck is the floor of a small
/// vehicle. With `board` that many kilograms lie on the goods, as wide as the pallet.
fn on_deck(load: &Load, rules: &PalletRules, p: &Palletized, b: &Build, board: Option<f64>) -> Vec<Issue> {
    let [l, w, h] = rules.pallet.size;
    let mut deck = weakened(load, rules, p);
    deck.rules = Rules { gap: rules.gap, ..Rules::default() };
    deck.fleet[0].vehicle = vehicle([b.size[0], b.size[1], rules.height - h]);
    deck.fleet[0].vehicle.payload = rules.pallet.rated;
    let mut groups: Vec<Group> = b.groups.iter().map(|g| Group { pos: [g.pos[0], g.pos[1], g.pos[2] - h], ..*g }).collect();
    if let Some(kg) = board {
        let v = &mut deck.fleet[0].vehicle;
        (v.inner[2], v.payload) = (v.inner[2] + 20, f64::INFINITY);
        groups.push(group(deck.items.len() as u32, [b.deck[0], b.deck[1], b.size[2] - h], [l + b.gap, w + b.gap, 20], [1, 1, 1]));
        deck.items.push(Item { stop: b.stop, ..goods([l, w, 20], kg, 1) });
    }
    faults(&deck, groups)
}

/// Everything a result has to keep, worked out again from the original load.
fn must_hold(load: &Load, rules: &PalletRules, p: &Palletized) {
    let mut pieces = vec![0; load.items.len()];
    assert_eq!(p.origin.len(), p.load.items.len());
    for (o, it) in p.origin.iter().zip(&p.load.items) {
        match *o {
            Origin::Item(i) => {
                assert_eq!(*it, load.items[i as usize], "loose goods are unchanged");
                pieces[i as usize] += it.qty;
            }
            Origin::Build(b) => {
                let b = &p.builds[b as usize];
                assert_eq!((it.kind, it.size, it.qty), (Kind::Pallet, b.size, b.count));
                assert_eq!((it.weight, it.top_load, it.stop), (b.gross, Some(b.top_load), b.stop));
                for (i, n) in b.contents() {
                    pieces[i as usize] += n * b.count;
                    assert_eq!(load.items[i as usize].stop, b.stop, "one stop per pallet");
                }
            }
        }
    }
    assert!(pieces.iter().zip(&load.items).all(|(n, it)| *n == it.qty), "{pieces:?} pieces are still there");
    let mut ids: Vec<&str> =
        p.load.items.iter().filter(|it| it.kind == Kind::Pallet && !it.id.is_empty()).map(|it| it.id.as_str()).collect();
    ids.sort_unstable();
    assert!(ids.windows(2).all(|w| w[0] != w[1]), "{ids:?}");

    let [l, w, _] = rules.pallet.size;
    for b in &p.builds {
        let wrong = on_deck(load, rules, p, b, None);
        assert!(wrong.is_empty(), "{wrong:#?} on {b:#?}");
        if b.top_load > 0.0 {
            // A board where the next pallet would stand, just as heavy as is allowed.
            let wrong = on_deck(load, rules, p, b, Some(b.top_load));
            assert!(wrong.iter().all(|i| i.severity != Severity::Error), "{wrong:#?} under {} kg on {b:#?}", b.top_load);
        }
        let weight: f64 = b.contents().iter().map(|&(i, n)| load.items[i as usize].weight * n as f64).sum();
        assert!((b.gross - weight - rules.pallet.weight).abs() < 1e-6);
        assert_eq!(b.size[2], b.groups.iter().map(|g| g.pos[2] + g.dim()[2]).max().unwrap());
        for (k, own) in [l, w].into_iter().enumerate() {
            let over = b.size[k] - own;
            assert!((0..=2 * rules.overhang).contains(&over) && b.deck[k] == over / 2, "overhang on both sides: {b:#?}");
        }
        assert!(b.count > 0 && b.groups.windows(2).all(|g| g[0].pos[2] <= g[1].pos[2]), "from the bottom up");
        // Given in tenths of a kilogram.
        assert!(b.top_load >= 0.0 && b.top_load <= rules.stack.unwrap_or(0.0) + 1e-3);
    }
}

/// Errors in a vehicle of pallets with every plank and every carton in its real place.
///
/// Weight is no matter here. A pallet spreads what stands on it, while the checker lets it
/// pass straight through the wood; [`must_hold`] looks at what goods carry on every deck.
fn down_to_the_carton(load: &Load, rules: &PalletRules, p: &Palletized, plan: &VehiclePlan) -> Vec<Issue> {
    let mut real = load.clone();
    // What has to stand on the floor stands on the deck. Its pallet then has to stand on the
    // floor, which the plan of pallets is checked for.
    real.items.iter_mut().for_each(|it| (it.floor_only, it.top_load) = (false, None));
    let mut whole = p.clone();
    for b in &mut whole.builds {
        let wood = Item { stop: b.stop, ..goods(rules.pallet.size, rules.pallet.weight, b.count) };
        let room = [wood.size[0] + b.gap, wood.size[1] + b.gap, wood.size[2]];
        b.groups.insert(0, group(real.items.len() as u32, [b.deck[0], b.deck[1], 0], room, [1, 1, 1]));
        real.items.push(wood);
    }
    let all = whole.unpack(&plan.groups);
    // Loose goods may stand above a hole in the top of a pallet, as `Build::top_load` says.
    let loose = |g: u32| p.origin.contains(&Origin::Item(all[g as usize].item));
    let known = |i: &Issue| i.code == IssueCode::Support && loose(i.groups[0]);
    let errors = faults(&real, all.clone()).into_iter().filter(|i| i.severity == Severity::Error);
    errors.filter(|i| !known(i)).collect()
}

#[test]
fn full_pallets_first_and_the_rest_on_a_low_one() {
    let l = load(vec![goods([400, 300, 250], 5.0, 100)]);
    let p = palletize(&l, &rules(1_450), 100).unwrap();
    must_hold(&l, &rules(1_450), &p);
    let builds: Vec<_> = p.builds.iter().map(|b| (b.pieces(), b.count, b.size, b.gross)).collect();
    assert_eq!(builds, [(40, 2, [1200, 800, 144 + 5 * 250], 225.0), (20, 1, [1200, 800, 144 + 3 * 250], 125.0)]);
    assert_eq!((p.pallets(), p.left.len()), (3, 0));
    // Nothing is said about stacking, so nothing is stacked.
    assert!(p.load.items.iter().all(|it| it.floor_only && it.top_load == Some(0.0)));
}

/// Three fruit pallets from the packing lists of exporters: cartons on a pallet, height and
/// gross weight.
#[test]
fn published_fruit_pallets() {
    for (size, weight, height, n, gross) in
        [([600, 400, 180], 16.8, 1_944, 40, 697.0), ([400, 300, 180], 10.5, 1_584, 64, 697.0), ([500, 300, 130], 5.0, 1_834, 78, 415.0)]
    {
        let l = load(vec![goods(size, weight, n * 3)]);
        let p = palletize(&l, &rules(height), 0).unwrap();
        must_hold(&l, &rules(height), &p);
        let b = &p.builds[0];
        assert_eq!((p.builds.len(), b.pieces(), b.count, b.size[2], b.gross.round()), (1, n, 3, height, gross));
    }
}

#[test]
fn a_rated_load_is_never_exceeded() {
    let l = load(vec![goods([400, 300, 200], 40.0, 100)]);
    let r = PalletRules { pallet: PalletType { rated: 500.0, ..euro() }, ..rules(1_800) };
    let p = palletize(&l, &r, 50).unwrap();
    must_hold(&l, &r, &p);
    assert_eq!((p.builds[0].pieces(), p.pallets()), (12, 9));
    // Eight on the deck and four on top of them, not a tower.
    assert_eq!(p.builds[0].size[2], 144 + 400);
}

#[test]
fn overhang_is_the_same_on_both_sides() {
    // Two cartons of 610 stick out by 10 on either end.
    let l = load(vec![goods([610, 400, 300], 8.0, 8)]);
    let none = palletize(&l, &rules(1_000), 50).unwrap();
    must_hold(&l, &rules(1_000), &none);
    assert!(none.builds.iter().all(|b| b.size[..2] == [1200, 800] && b.pieces() < 8));
    let r = PalletRules { overhang: 10, ..rules(1_000) };
    let p = palletize(&l, &r, 50).unwrap();
    must_hold(&l, &r, &p);
    assert_eq!((p.builds[0].pieces(), p.builds[0].size, p.builds[0].deck), (8, [1220, 800, 744], [10, 0]));
}

/// The engine takes the overhang for solid ground.
#[test]
fn nothing_small_hangs_over_the_edge() {
    let small = load(vec![goods([82, 100, 107], 1.0, 400)]);
    let r = PalletRules { overhang: 41, ..rules(600) };
    let p = palletize(&small, &r, 50).unwrap();
    must_hold(&small, &r, &p);
    let [l, w, _] = r.pallet.size;
    for b in &p.builds {
        for g in &b.groups {
            for at in g.pieces() {
                let on = |k: usize, len: i32| (at[k] + g.unit[k]).min(b.deck[k] + len) - at[k].max(b.deck[k]);
                assert!(4 * on(0, l) >= 3 * g.unit[0] && 4 * on(1, w) >= 3 * g.unit[1], "{g:?} on {b:#?}");
            }
        }
    }
    // Laths that need the overhang along the pallet, others that need it across, and boxes
    // too small for either: everything finds a pallet.
    let across = Item { turn: Turn::Fixed, ..goods([60, 840, 60], 1.0, 9) };
    let laths = load(vec![goods([1_240, 60, 60], 1.0, 9), across, goods([80, 70, 60], 1.0, 9)]);
    let r = PalletRules { overhang: 20, ..r };
    let p = palletize(&laths, &r, 50).unwrap();
    must_hold(&laths, &r, &p);
    assert_eq!((p.left.len(), p.pallets()), (0, 3));
}

#[test]
fn every_stop_gets_pallets_of_its_own() {
    let cartons = |stop: u32| Item { stop, ..goods([400, 300, 250], 5.0, 10) };
    let l = load(vec![cartons(1), cartons(0), cartons(0)]);
    let p = palletize(&l, &rules(1_450), 50).unwrap();
    must_hold(&l, &rules(1_450), &p);
    assert_eq!(p.builds.iter().map(|b| (b.stop, b.contents())).collect::<Vec<_>>(), [(0, vec![(1, 10), (2, 10)]), (1, vec![(0, 10)])]);
    // Stops that are not on the list mean the last one, for pallets as for vehicles.
    let one = Load { stops: vec![], ..l };
    assert_eq!(palletize(&one, &rules(1_450), 50).unwrap().pallets(), 1);
}

#[test]
fn goods_that_fit_on_no_pallet_say_why_and_stay_in_the_load() {
    let l = load(vec![
        goods([400, 300, 250], 5.0, 40),
        goods([2_000, 1_000, 500], 100.0, 2),
        goods([300, 200, 200], 1_600.0, 1),
        Item { kind: Kind::Pallet, ..goods([1200, 800, 1_000], 300.0, 4) },
        goods([300, 200, 200], 1.0, 0),
    ]);
    let p = palletize(&l, &rules(1_450), 50).unwrap();
    must_hold(&l, &rules(1_450), &p);
    let why = |item, qty, reason| Leftover { item, qty, reason };
    assert_eq!(p.left, [why(1, 2, LeftReason::TooBig), why(2, 1, LeftReason::TooHeavy)]);
    // Finished pallets and rows without a quantity were never asked for.
    assert_eq!(p.origin, [Origin::Build(0), Origin::Item(1), Origin::Item(2), Origin::Item(3), Origin::Item(4)]);
    // Only what is asked for goes on a pallet, and that says nothing about the others.
    let only = palletize(&l, &PalletRules { items: Some(vec![1]), ..rules(1_450) }, 50).unwrap();
    assert_eq!((only.builds.len(), only.left.len()), (0, 1));
    assert_eq!(only.load.items, l.items);
}

#[test]
fn pallets_have_names_and_numbers_of_their_own() {
    let mut items: Vec<Item> = (0..5).map(|k| Item { stop: 0, ..goods([400, 300, 200], 5.0, 5 - k) }).collect();
    items[0].name = "Bolts".into();
    items[1].name = " ".into();
    items.push(Item { id: "P1".into(), kind: Kind::Pallet, stop: 1, ..goods([1200, 800, 1_000], 300.0, 4) });
    items.push(Item { name: "Nuts".into(), stop: 1, ..goods([400, 300, 200], 5.0, 7) });
    let l = load(items);
    let p = palletize(&l, &rules(1_450), 50).unwrap();
    must_hold(&l, &rules(1_450), &p);
    let labels: Vec<_> = p.load.items.iter().map(|it| (it.id.as_str(), it.name.as_str())).collect();
    assert_eq!(labels, [("P2", "P2: 5 × Bolts + 4 × 400 × 300 × 200 + 3 × box + …"), ("P3", "P3: 7 × Nuts"), ("P1", "box")]);
}

#[test]
fn a_pallet_carries_what_its_weakest_carton_has_left() {
    // Eight columns of five; the lowest cartons have four on top of them already.
    let carton = Item { top_load: Some(36.0), ..goods([400, 300, 250], 5.0, 40) };
    let r = PalletRules { stack: Some(500.0), ..rules(1_450) };
    let one = |it: &Item, r: &PalletRules| {
        let l = load(vec![it.clone()]);
        let p = palletize(&l, r, 50).unwrap();
        must_hold(&l, r, &p);
        (p.builds[0].top_load, p.load.items[0].floor_only)
    };
    assert_eq!(one(&carton, &r), (8.0 * (36.0 - 4.0 * 5.0), false));
    assert_eq!(one(&carton, &PalletRules { strength: 0.75, ..r.clone() }), (8.0 * (27.0 - 20.0), false));
    // Without a known limit the word of the user counts, as far as the pallet itself holds.
    let strong = Item { top_load: None, ..carton.clone() };
    assert_eq!(one(&strong, &r), (500.0, false));
    let weak = PalletType { stacked: Some(400.0), ..euro() };
    assert_eq!(one(&strong, &PalletRules { pallet: weak, ..r.clone() }), (400.0 - 200.0, false));
    // One carton missing in the top layer: whatever comes on top would tip into the corner.
    assert_eq!(one(&Item { qty: 39, ..strong.clone() }, &r).0, 0.0);
    // Complete layers of a carton that leaves a margin all around are level enough.
    assert_eq!(one(&goods([500, 400, 250], 5.0, 20), &r), (500.0, false));
    // Goods that belong on the floor keep their pallet there.
    assert_eq!(one(&Item { floor_only: true, ..goods([1_200, 800, 500], 80.0, 1) }, &r), (0.0, true));
}

/// `must_hold` shows that the limit is not too high. It is not much too low either.
#[test]
fn the_checker_agrees_on_what_a_pallet_carries() {
    for (size, qty) in [([400, 300, 250], 40), ([600, 400, 300], 16), ([390, 290, 250], 40), ([500, 400, 250], 20)] {
        let l = load(vec![Item { top_load: Some(36.0), ..goods(size, 5.0, qty) }]);
        let r = PalletRules { stack: Some(1e6), ..rules(1_450) };
        let p = palletize(&l, &r, 50).unwrap();
        must_hold(&l, &r, &p);
        let b = &p.builds[0];
        assert!(b.top_load > 2.0 * euro().weight, "{b:#?}");
        let wrong = on_deck(&l, &r, &p, b, Some(b.top_load * 1.1));
        assert!(wrong.iter().any(|i| i.code == IssueCode::Crushed), "{size:?} could carry more than {}", b.top_load);
    }
}

#[test]
fn a_turned_pallet_turns_its_goods_with_it() {
    // Two rows with 10 mm between the pieces, and a corner that stays empty.
    let build = Build {
        groups: vec![group(3, [0, 0, 144], [600, 400, 200], [2, 1, 1]), group(1, [0, 400, 144], [300, 200, 100], [1, 2, 3])],
        gap: 10,
        size: [1190, 790, 444],
        deck: [0, 0],
        gross: 100.0,
        top_load: 0.0,
        count: 2,
        stop: 0,
    };
    let mut l = load(vec![goods([1190, 790, 444], 100.0, 2)]);
    l.rules.gap = 10;
    let mut p = Palletized { builds: vec![build], left: vec![], load: l, origin: vec![Origin::Build(0)] };
    let straight = p.unpack(&[group(0, [1000, 0, 0], [1200, 800, 444], [1, 1, 1])]);
    assert_eq!(straight[1].pos, [1000, 400, 144]);
    let turned = p.unpack(&[group(0, [1000, 0, 0], [800, 1200, 444], [1, 2, 1])]);
    // What stood along the left long side now lies along the front.
    assert_eq!(turned[..2], [group(3, [1000, 0, 144], [400, 600, 200], [1, 2, 1]), group(1, [1400, 900, 144], [200, 300, 100], [2, 1, 3])]);
    assert_eq!((turned.len(), turned[2].pos), (4, [1000, 1200, 144]));

    // In a vehicle that asks for no gap the pieces keep their places, but no longer their rows.
    p.load.rules.gap = 0;
    let bodies = |groups: &[Group], gap: i32| {
        let each = |g: &Group| (g.item, [g.unit[0] - gap, g.unit[1] - gap, g.unit[2]]);
        let mut all: Vec<_> = groups.iter().flat_map(|g| g.pieces().map(move |at| (each(g), at))).collect();
        all.sort_unstable();
        all
    };
    let bare = p.unpack(&[group(0, [1000, 0, 0], [790, 1190, 444], [1, 1, 1])]);
    let first: Vec<_> = bodies(&turned, 10).into_iter().filter(|(_, at)| at[1] < 1200).collect();
    assert_eq!(bodies(&bare, 0), first);
}

#[test]
fn nonsense_is_refused() {
    let l = load(vec![goods([400, 300, 250], 5.0, 10), goods([0, 300, 250], 5.0, 10)]);
    let refused = |f: &dyn Fn(&mut PalletRules)| {
        let mut r = PalletRules { items: Some(vec![0]), ..rules(1_500) };
        f(&mut r);
        palletize(&l, &r, 10).unwrap_err()
    };
    assert_eq!(refused(&|r| r.pallet.size[0] = 0), Unusable::Pallet);
    assert_eq!(refused(&|r| r.pallet.rated = f64::NAN), Unusable::Pallet);
    assert_eq!(refused(&|r| r.pallet.weight = -1.0), Unusable::Pallet);
    assert_eq!(refused(&|r| r.pallet.stacked = Some(f64::NAN)), Unusable::Pallet);
    assert_eq!(refused(&|r| r.height = 144), Unusable::Height);
    assert_eq!(refused(&|r| r.overhang = -1), Unusable::Rules);
    assert_eq!(refused(&|r| r.gap = i32::MAX), Unusable::Rules);
    assert_eq!(refused(&|r| r.strength = 80.0), Unusable::Rules);
    assert_eq!(refused(&|r| r.stack = Some(-1.0)), Unusable::Rules);
    // The goods are named by their place in the load, not among those that were asked for.
    assert_eq!(refused(&|r| r.items = Some(vec![1])), Unusable::Goods(Invalid::Item(1)));
    assert_eq!(refused(&|r| r.items = Some(vec![0, 7])), Unusable::Goods(Invalid::Item(7)));
    assert_eq!(refused(&|r| r.items = None), Unusable::Goods(Invalid::Item(1)));
    // Asking for nothing changes nothing.
    let nothing = palletize(&l, &PalletRules { items: Some(vec![]), ..rules(1_500) }, 10).unwrap();
    assert_eq!((nothing.pallets(), nothing.load), (0, l.clone()));
}

#[test]
fn the_same_question_gets_the_same_answer() {
    let items = (0..12).map(|k| goods([600 - 23 * k, 400 - 11 * k, 180 + 17 * k], 4.0 + k as f64, 5 + 3 * k as u32)).collect();
    let l = load(items);
    assert_eq!(palletize(&l, &rules(1_800), 200), palletize(&l, &rules(1_800), 200));
}

fn any_goods() -> impl Strategy<Value = Item> {
    let turn = prop_oneof![Just(Turn::Any), Just(Turn::Upright), Just(Turn::Fixed)];
    let size = [100..700i32, 80..500i32, 60..600i32];
    (size, 0.0..60.0f64, 1..90u32, turn, prop::option::weighted(0.5, 0.0..400.0f64), 0..12u32, 0..2u32).prop_map(
        |(size, weight, qty, turn, top_load, odd, stop)| Item {
            turn,
            top_load,
            floor_only: odd == 0,
            kind: if odd == 1 { Kind::Pallet } else { Kind::Carton },
            stop,
            ..item(size, weight, qty)
        },
    )
}

/// The figures in the program are those of the research file, so that a corrected figure
/// there cannot be forgotten here.
#[test]
fn the_pallets_in_common_use_carry_the_researched_figures() {
    let file = include_str!("../../../../research/araclar.json");
    let research: serde_json::Value = serde_json::from_str(file).unwrap();
    let known = research["pallets"].as_array().unwrap();
    let names = [
        ("EPAL 1", "pal-eur1"),
        ("EPAL 2", "pal-eur2"),
        ("EPAL 3", "pal-eur3"),
        ("EPAL 6", "pal-half-epal6"),
        ("EPAL 7", "pal-half-epal7"),
        ("CHEP 1200x1000", "pal-chep-1210"),
        ("CHEP 1200x800", "pal-chep-1208"),
        ("CHEP 800x600", "pal-chep-0806"),
        ("CHEP 48x40", "pal-chep-4840"),
        ("GMA 48x40", "pal-us-gma"),
    ];
    let types = PalletType::common();
    assert_eq!(types.len(), names.len());
    for (t, (name, id)) in types.iter().zip(names) {
        assert_eq!(t.name, name);
        let k = known.iter().find(|k| k["id"] == id).unwrap();
        let figure = |key: &str| k[key].as_f64();
        assert_eq!(t.size.map(|v| Some(f64::from(v))), ["l_mm", "w_mm", "h_mm"].map(figure), "{name}");
        assert_eq!((Some(t.weight), Some(t.rated)), (figure("weight_kg"), figure("rated_load_kg")), "{name}");
        assert_eq!(t.stacked, figure("max_load_on_bottom_pallet_kg"), "{name}");
    }
}

proptest! {
    #![proptest_config(cases(60))]

    /// No piece is lost, every pallet is legal, and so is a vehicle full of them, whether one
    /// looks at the pallets or at the cartons on them.
    #[test]
    fn any_goods_make_legal_pallets(
        items in prop::collection::vec(any_goods(), 1..6),
        kind in 0..10usize,
        height in 600..2_200i32,
        overhang in prop_oneof![Just(0), 1..50i32],
        gap in prop_oneof![3 => Just(0), 1 => 1..15i32],
        strength in prop_oneof![Just(1.0), 0.5..1.0f64],
        stack in prop::option::of(100.0..2_000.0f64),
        beside in prop_oneof![2 => Just(None), 1 => (0..30i32).prop_map(Some)],
    ) {
        let mut l = load(items);
        l.rules = Rules { gap: beside.unwrap_or(gap), ..l.rules };
        let r = PalletRules { overhang, gap, strength, stack, ..PalletRules::new(PalletType::common().remove(kind), height) };
        let p = palletize(&l, &r, 40).unwrap();
        must_hold(&l, &r, &p);
        let plan = planned(&p.load, 1, 60);
        must_be_ok(&p.load, &plan);
        for v in &plan.vehicles {
            let wrong = down_to_the_carton(&l, &r, &p, v);
            prop_assert!(wrong.is_empty(), "{wrong:#?}");
        }
        let cartons: u32 = plan.vehicles.iter().flat_map(|v| p.unpack(&v.groups)).map(|g| g.count()).sum();
        let left: u32 = plan.left.iter().map(|k| k.qty * match p.origin[k.item as usize] {
            Origin::Item(_) => 1,
            Origin::Build(b) => p.builds[b as usize].pieces(),
        }).sum();
        prop_assert_eq!(cartons + left, l.items.iter().map(|it| it.qty).sum::<u32>());
        prop_assert!(loaded(&plan) <= p.load.items.iter().map(|it| it.qty).sum::<u32>());
    }
}
