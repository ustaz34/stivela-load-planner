//! The rules of a legal load, checked piece by piece. For tests only: it shares no code
//! with the searches, so that a mistake in one of them cannot hide.

use super::Room;
use crate::engine::{self, Limit};
use crate::geom::Cuboid;
use crate::model::*;
use proptest::prelude::*;
use proptest::test_runner::{Config, RngSeed};

pub fn item(size: [i32; 3], weight: f64) -> Item {
    Item {
        id: String::new(),
        name: String::new(),
        size,
        weight,
        qty: 1,
        turn: Turn::Upright,
        top_load: None,
        floor_only: false,
        stop: 0,
        kind: Kind::Carton,
    }
}

/// Property tests that try the same cases every time.
pub fn cases(cases: u32) -> Config {
    Config { cases, rng_seed: RngSeed::Fixed(7), failure_persistence: None, ..Config::default() }
}

struct Piece {
    item: usize,
    a: [i32; 3],
    b: [i32; 3],
}

impl Piece {
    fn shares(&self, o: &Piece, axis: usize) -> i64 {
        (self.b[axis].min(o.b[axis]) - self.a[axis].max(o.a[axis])).max(0) as i64
    }

    fn above(&self, o: &Piece) -> bool {
        self.a[2] >= o.b[2] && self.shares(o, 0) > 0 && self.shares(o, 1) > 0
    }
}

pub fn count(groups: &[Group]) -> u32 {
    groups.iter().map(|g| g.count()).sum()
}

/// Every rule a load has to keep. `stage` is the loading stage of an item: higher stages
/// are unloaded first.
pub fn check(room: &Room, items: &[Item], stage: &dyn Fn(u32) -> u8, groups: &[Group]) -> Result<(), String> {
    let hold = [room.size[0] + room.gap, room.size[1] + room.gap, room.size[2]];
    let mut v: Vec<Piece> = Vec::new();
    let (mut weight, mut moment) = (0.0, 0.0);
    for g in groups {
        let it = &items[g.item as usize];
        let own = [g.unit[0] - room.gap, g.unit[1] - room.gap, g.unit[2]];
        if !it.orientations().contains(&own) {
            return Err(format!("{g:?} lies on a wrong side"));
        }
        if room.door.is_some_and(|d| own[2] > d[1] || own[0].min(own[1]) > d[0]) {
            return Err(format!("{g:?} does not pass the door"));
        }
        if g.n.contains(&0) {
            return Err(format!("{g:?} is empty"));
        }
        for a in g.pieces() {
            v.push(Piece { item: g.item as usize, a, b: [a[0] + g.unit[0], a[1] + g.unit[1], a[2] + g.unit[2]] });
            weight += it.weight;
            moment += it.weight * (a[0] as f64 + own[0] as f64 / 2.0);
        }
    }
    if weight > room.payload * 1.000_001 {
        return Err(format!("{weight} kg on board, {} allowed", room.payload));
    }
    if engine::excess(&room.limits, weight, moment, 0.0) > 1e-6 {
        return Err(format!("axles: {weight} kg at {}", moment / weight));
    }
    v.sort_by_key(|p| p.a[0]);
    for (n, p) in v.iter().enumerate() {
        if (0..3).any(|k| p.a[k] < 0 || p.b[k] > hold[k]) {
            return Err(format!("{:?} to {:?} sticks out", p.a, p.b));
        }
        if room.blocked.iter().any(|c| (0..3).all(|k| p.a[k] < c.b[k] && c.a[k] < p.b[k])) {
            return Err(format!("{:?} to {:?} stands in a blocked part", p.a, p.b));
        }
        for o in v[n + 1..].iter().take_while(|o| o.a[0] < p.b[0]) {
            if (0..3).all(|k| p.shares(o, k) > 0) {
                return Err(format!("{:?} overlaps {:?}", p.a, o.a));
            }
        }
        let it = &items[p.item];
        let foot = (p.b[0] - p.a[0]) as i64 * (p.b[1] - p.a[1]) as i64;
        if p.a[2] > 0 {
            if it.floor_only {
                return Err(format!("{:?} has to stand on the floor", p.a));
            }
            let held: i64 = v.iter().filter(|o| o.b[2] == p.a[2]).map(|o| p.shares(o, 0) * p.shares(o, 1)).sum();
            if held != foot {
                return Err(format!("{:?} is held on {held} of {foot}", p.a));
            }
        }
        let own = stage(p.item as u32);
        for o in &v {
            let later = stage(o.item as u32) < own;
            if later && o.above(p) {
                return Err(format!("{:?} leaves later but stands on {:?}", o.a, p.a));
            }
            if later && o.a[0] >= p.b[0] && p.shares(o, 1) > 0 && p.shares(o, 2) > 0 {
                return Err(format!("{:?} leaves later but blocks {:?}", o.a, p.a));
            }
        }
        if let Some(top) = it.top_load {
            // Weight goes straight down, spread evenly over the base of each piece.
            let share = |o: &&Piece| (p.shares(o, 0) * p.shares(o, 1)) as f64 / ((o.b[0] - o.a[0]) as f64 * (o.b[1] - o.a[1]) as f64);
            let kg: f64 = v.iter().filter(|o| o.above(p)).map(|o| items[o.item].weight * share(&o)).sum();
            if kg > top * 1.000_1 {
                return Err(format!("{:?} carries {kg} kg, {top} allowed", p.a));
            }
        }
    }
    Ok(())
}

/// Random loads for one small vehicle: up to four kinds of goods, two stops, wheel arches,
/// a low door, axle limits, a gap.
pub fn loads() -> impl Strategy<Value = Load> {
    let turn = prop_oneof![Just(Turn::Any), Just(Turn::Upright), Just(Turn::Fixed)];
    let size = [200..900i32, 200..700i32, 150..800i32];
    let goods = (size, 1.0..80.0f64, 1..25u32, turn, prop::option::weighted(0.3, 0.0..200.0f64), 0..20u32, 0..2u32);
    let goods = goods.prop_map(|(size, weight, qty, turn, top_load, floor, stop)| Item {
        qty,
        turn,
        top_load,
        floor_only: floor == 0,
        stop,
        ..item(size, weight)
    });
    let rules = (prop_oneof![2 => Just(0), 1 => 3..20i32], any::<bool>(), any::<bool>());
    let rules = rules.prop_map(|(gap, keep_order, use_axles)| Rules { gap, keep_order, use_axles, ..Rules::default() });
    let vehicle = (0..3usize, any::<bool>(), any::<bool>(), 500.0..4_000.0f64);
    (prop::collection::vec(goods, 1..5), vehicle, rules).prop_map(|(items, (size, arches, door, payload), rules)| {
        let mut v = van([[3_200, 1_750, 1_900], [4_200, 2_100, 2_200], [5_898, 2_352, 2_393]][size], payload);
        if arches {
            v.blocked = vec![[1_500, 0, 0, 900, 180, 300], [1_500, v.inner[1] - 180, 0, 900, 180, 300]];
        }
        if door {
            v.door = Some([v.inner[1] - 200, v.inner[2] - 150]);
        }
        let stops = vec![Stop { name: "A".into() }, Stop { name: "B".into() }];
        Load { name: String::new(), items, stops, fleet: vec![FleetEntry { vehicle: v, count: Some(1), cost: 0.0 }], rules }
    })
}

/// A van whose rear axle is easily overloaded.
pub fn van(inner: [i32; 3], payload: f64) -> Vehicle {
    let rear = inner[0] as f64 * 0.6;
    let axles = Axles::Rigid {
        front: rear - 3_600.0,
        rear,
        tare_front: 1_300.0,
        tare_rear: 900.0,
        max_front: 1_300.0 + payload * 0.5,
        max_rear: 900.0 + payload * 0.75,
        max_gross: 2_200.0 + payload,
        front_axles: 1,
        rear_axles: 1,
        least_drive: 0.0,
    };
    Vehicle {
        id: "van".into(),
        name: "Van".into(),
        kind: VehicleKind::Rigid,
        inner,
        door: None,
        payload,
        tare: 2_200.0,
        blocked: vec![],
        axles,
        body: Body::default(),
    }
}

/// One rule broken at a time: a check that lets everything pass proves nothing.
mod tests {
    use super::*;

    fn verdict(room: &Room, items: &[Item], groups: &[Group]) -> Result<(), String> {
        check(room, items, &|i| 1 - items[i as usize].stop as u8, groups)
    }

    fn one(item: u32, pos: [i32; 3], unit: [i32; 3]) -> Group {
        Group { item, pos, unit, n: [1, 1, 1] }
    }

    #[test]
    fn every_rule_is_noticed() {
        let room = Room::new([1000, 1000, 1000], 100.0);
        let a = item([400, 300, 200], 10.0);
        let unit = a.size;
        let fails = |room: &Room, items: &[Item], groups: &[Group], word: &str| {
            let e = verdict(room, items, groups).expect_err(word);
            assert!(e.contains(word), "{e}");
        };
        let goods = [a.clone()];
        let tower = Group { item: 0, pos: [0; 3], unit, n: [2, 2, 2] };
        assert_eq!(verdict(&room, &goods, &[tower]), Ok(()));
        fails(&room, &goods, &[one(0, [0; 3], [200, 300, 400])], "wrong side");
        fails(&room, &goods, &[one(0, [601, 0, 0], unit)], "sticks out");
        fails(&room, &goods, &[one(0, [0; 3], unit), one(0, [399, 0, 0], unit)], "overlaps");
        fails(&room, &goods, &[one(0, [0; 3], unit), one(0, [1, 0, 200], unit)], "held on");
        fails(&room, &goods, &[one(0, [0, 0, 1], unit)], "held on");
        fails(&Room { payload: 79.0, ..room.clone() }, &goods, &[tower], "kg on board");
        fails(&Room { door: Some([1000, 199]), ..room.clone() }, &goods, &[tower], "door");
        let arch = Cuboid::new([700, 0, 0], [900, 100, 100]);
        fails(&Room { blocked: vec![arch], ..room.clone() }, &goods, &[tower], "blocked part");
        let limits = vec![Limit { base: 0.0, per_kg: 0.0, per_moment: 1.0, max: 10_000.0 }];
        fails(&Room { limits, ..room.clone() }, &goods, &[tower], "axles");
        fails(&room, &[Item { floor_only: true, ..a.clone() }], &[tower], "on the floor");
        fails(&room, &[Item { top_load: Some(9.9), ..a.clone() }], &[tower], "carries");
        let stops = [Item { stop: 1, ..a.clone() }, a.clone()];
        let (last, first) = (one(0, [0; 3], unit), one(1, [400, 0, 0], unit));
        assert_eq!(verdict(&room, &stops, &[last, first]), Ok(()));
        fails(&room, &stops, &[one(1, [0; 3], unit), one(0, [400, 0, 0], unit)], "blocks");
        fails(&room, &stops, &[one(1, [0; 3], unit), one(0, [0, 0, 200], unit)], "stands on");
    }

    #[test]
    fn load_on_top_is_all_that_stands_there() {
        // Two boxes share the top of a third one: one of them alone, the other with a third
        // on its back. The searches are stricter: they take the heavy half for the whole top.
        let room = Room::new([1000, 1000, 1000], 1000.0);
        let wide = Item { top_load: Some(29.0), ..item([400, 300, 200], 10.0) };
        let half = item([200, 300, 200], 10.0);
        let g = [
            one(0, [0; 3], [400, 300, 200]),
            one(1, [0, 0, 200], half.size),
            one(1, [200, 0, 200], half.size),
            one(1, [0, 0, 400], half.size),
        ];
        assert!(verdict(&room, &[wide.clone(), half.clone()], &g).is_err());
        assert!(verdict(&room, &[Item { top_load: Some(30.0), ..wide }, half], &g).is_ok());
    }
}
