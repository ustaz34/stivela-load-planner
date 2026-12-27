//! The planner hands control back when asked to, whatever the size of the job.

use loadplan_core::model::*;
use loadplan_core::planner::Planner;
use loadplan_core::real;
use std::time::{Duration, Instant};

/// How long the shortest possible first step takes with a fleet of this many kinds, at best.
fn first_step(kinds: i32) -> Duration {
    // One kind of carton in large numbers: the search lists all its blocks in advance,
    // which is the most costly way to set up.
    let item = Item {
        id: String::new(),
        name: "carton".into(),
        size: [200, 150, 100],
        weight: 1.0,
        qty: 60_000,
        turn: Turn::Upright,
        top_load: None,
        floor_only: false,
        stop: 0,
        kind: Kind::Carton,
    };
    let fleet = (0..kinds)
        .map(|k| {
            let mut vehicle = real::semi();
            vehicle.inner[0] -= 100 * k;
            FleetEntry { vehicle, count: None, cost: 1.0 }
        })
        .collect();
    let load = Load { name: String::new(), items: vec![item], stops: vec![], fleet, rules: Rules { use_axles: false, ..Rules::default() } };
    (0..3)
        .map(|_| {
            let mut planner = Planner::new(load.clone(), 1).unwrap();
            let start = Instant::now();
            planner.step(|| true);
            start.elapsed()
        })
        .min()
        .unwrap()
}

/// Every kind of vehicle is tried on the goods, but not all of them before the first look at
/// the clock.
#[test]
fn a_long_fleet_does_not_hold_up_a_step() {
    let (one, many) = (first_step(1), first_step(24));
    assert!(many < 4 * one + Duration::from_millis(50), "{one:?} with one kind of vehicle, {many:?} with 24");
}

/// A vehicle that was loaded by hand far beyond its payload: by weight the goods would
/// need billions of vehicles, and they must not be counted one by one.
#[test]
fn a_hopeless_weight_does_not_hold_up_a_step() {
    let vehicle = serde_json::json!({ "id": "v", "name": "v", "kind": "rigid", "inner": [2000, 1000, 1000], "payload": 0.001 });
    let load: Load = serde_json::from_value(serde_json::json!({
        "items": [
            { "name": "anvil", "size": [500, 500, 500], "weight": 1e9, "qty": 1 },
            { "name": "feather", "size": [500, 500, 500], "weight": 0.0, "qty": 40 },
        ],
        "fleet": [{ "vehicle": vehicle }],
        "rules": { "useAxles": false },
    }))
    .unwrap();
    let anvil = Group { item: 0, pos: [0; 3], unit: [500; 3], n: [1; 3] };
    let mut planner = Planner::with_loaded(load, vec![Loaded { fleet: 0, groups: vec![anvil] }], 1).unwrap();
    let start = Instant::now();
    for _ in 0..20 {
        let mut calls = 0;
        planner.step(|| {
            calls += 1;
            calls >= 50
        });
    }
    assert!(start.elapsed() < Duration::from_secs(5), "{:?}", start.elapsed());
}
