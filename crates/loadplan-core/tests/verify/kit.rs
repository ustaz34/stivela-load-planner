//! Small building blocks shared by the tests.

use loadplan_core::model::*;
use loadplan_core::planner::{Phase, Planner, Progress};
use loadplan_core::verify;
use proptest::prelude::ProptestConfig;
use proptest::test_runner::RngSeed;

/// Settings for random cases. They are the same in every run; `LOADPLAN_CASES=50` runs fifty
/// times as many and `LOADPLAN_SEED=2` runs others.
pub fn cases(n: u32) -> ProptestConfig {
    let var = |name: &str| std::env::var(name).ok().and_then(|v| v.parse::<u32>().ok()).unwrap_or(1);
    ProptestConfig {
        cases: n * var("LOADPLAN_CASES"),
        rng_seed: RngSeed::Fixed(var("LOADPLAN_SEED") as u64),
        failure_persistence: None,
        ..ProptestConfig::default()
    }
}

pub fn vehicle(inner: [i32; 3]) -> Vehicle {
    Vehicle {
        id: "v".into(),
        name: "v".into(),
        kind: VehicleKind::Rigid,
        inner,
        door: None,
        payload: 1e9,
        tare: 0.0,
        blocked: vec![],
        axles: Axles::None,
        body: Body::default(),
    }
}

/// The 13.6 m semi-trailer most examples use.
pub fn semi() -> Vehicle {
    Vehicle {
        kind: VehicleKind::Semi,
        payload: 25_000.0,
        axles: Axles::Semi {
            kingpin: 1_600.0,
            group: 9_300.0,
            wheelbase: 3_800.0,
            fifth: 600.0,
            tare_steer: 5_300.0,
            tare_drive: 4_300.0,
            tare_group: 4_900.0,
            max_steer: 8_000.0,
            max_drive: 11_500.0,
            max_group: 24_000.0,
            tare_kingpin: 0.0,
            max_kingpin: None,
            max_gross: 40_000.0,
            group_axles: 3,
            drive_axles: 1,
            least_drive: 0.25,
        },
        ..vehicle([13_600, 2_480, 2_700])
    }
}

/// A trailer whose axles take 17.7 t of goods at most, well below its payload.
pub fn weak_axles() -> Vehicle {
    let mut v = semi();
    let Axles::Semi { max_drive, max_group, .. } = &mut v.axles else { unreachable!() };
    (*max_drive, *max_group) = (9_000.0, 17_000.0);
    v
}

pub fn item(size: [i32; 3], weight: f64, qty: u32) -> Item {
    Item {
        id: String::new(),
        name: "box".into(),
        size,
        weight,
        qty,
        turn: Turn::Any,
        top_load: None,
        floor_only: false,
        stop: 0,
        kind: Kind::Carton,
    }
}

pub fn load(items: Vec<Item>, v: Vehicle) -> Load {
    let stops = items.iter().map(|i| i.stop + 1).max().unwrap_or(1);
    Load {
        name: String::new(),
        items,
        stops: (0..stops).map(|i| Stop { name: i.to_string() }).collect(),
        fleet: vec![FleetEntry { vehicle: v, count: None, cost: 0.0 }],
        rules: Rules::default(),
    }
}

pub fn group(item: u32, pos: [i32; 3], unit: [i32; 3], n: [u32; 3]) -> Group {
    Group { item, pos, unit, n }
}

pub fn plan(groups: Vec<Group>) -> VehiclePlan {
    VehiclePlan { fleet: 0, groups, stats: Stats::default() }
}

pub fn check(load: &Load, groups: &[Group]) -> Vec<Issue> {
    verify::check(load, &plan(groups.to_vec()))
}

/// Code, severity, groups, value and limit of all issues except the lateral balance, which
/// small examples never care about.
pub fn found(load: &Load, groups: &[Group]) -> Vec<(IssueCode, Severity, Vec<u32>, f64, f64)> {
    let all = check(load, groups).into_iter().filter(|i| i.code != IssueCode::SideBalance);
    all.map(|i| (i.code, i.severity, i.groups, i.value, i.limit)).collect()
}

/// Runs the planner for a fixed amount of work, or a little longer when there is no plan by
/// then, and returns the best plan.
pub fn planned(load: &Load, seed: u64, steps: u32) -> Plan {
    planned_around(load, &[], seed, steps)
}

/// The same around goods that were loaded by hand.
pub fn planned_around(load: &Load, loaded: &[Loaded], seed: u64, steps: u32) -> Plan {
    let mut p = Planner::with_loaded(load.clone(), loaded.to_vec(), seed).expect("a valid load");
    let mut rounds = 0;
    while rounds == 0 || p.plan().is_none() {
        run(&mut p, steps);
        rounds += 1;
        assert!(rounds < 1_000, "no plan after {} steps", rounds * steps);
    }
    p.plan().expect("a plan").clone()
}

pub fn run(p: &mut Planner, steps: u32) -> Progress {
    let mut n = 0;
    p.step(|| {
        n += 1;
        n >= steps
    })
}

/// Steps until the planner has nothing left to do. Panics when it does not get there.
pub fn run_to_the_end(p: &mut Planner, most: u32) -> Plan {
    let r = run(p, most);
    assert_eq!(r.phase, Phase::Done, "still busy after {most} steps: {r:?}");
    p.plan().expect("a plan").clone()
}

/// Fails with all details when a plan has an error of any kind.
pub fn must_be_ok(load: &Load, plan: &Plan) {
    let report = verify::check_plan(load, plan);
    assert!(report.is_ok(), "{:#?}\n{:#?}", report.errors().collect::<Vec<_>>(), report.faults);
}

pub fn loaded(plan: &Plan) -> u32 {
    plan.vehicles.iter().flat_map(|v| &v.groups).map(|g| g.count()).sum()
}

/// The same load and vehicle, left and right exchanged.
pub fn mirrored(load: &Load, plan: &VehiclePlan) -> (Load, VehiclePlan) {
    let (mut l, mut p) = (load.clone(), plan.clone());
    let v = &mut l.fleet[plan.fleet as usize].vehicle;
    v.blocked.iter_mut().for_each(|b| b[1] = v.inner[1] - b[1] - b[4]);
    p.groups.iter_mut().for_each(|g| g.pos[1] = v.inner[1] + load.rules.gap - g.pos[1] - g.dim()[1]);
    (l, p)
}

/// The same load and vehicle with all lengths `k` times as long.
pub fn scaled(load: &Load, plan: &VehiclePlan, k: i32) -> (Load, VehiclePlan) {
    let (mut l, mut p) = (load.clone(), plan.clone());
    l.rules.gap *= k;
    l.rules.level *= k;
    l.items.iter_mut().for_each(|i| i.size = i.size.map(|d| d * k));
    let v = &mut l.fleet[plan.fleet as usize].vehicle;
    v.inner = v.inner.map(|d| d * k);
    v.door = v.door.map(|d| d.map(|d| d * k));
    v.blocked.iter_mut().for_each(|b| *b = b.map(|d| d * k));
    let far = k as f64;
    match &mut v.axles {
        Axles::None => {}
        Axles::Semi { kingpin, group, wheelbase, fifth, .. } => [kingpin, group, wheelbase, fifth].into_iter().for_each(|x| *x *= far),
        Axles::Rigid { front, rear, .. } => [front, rear].into_iter().for_each(|x| *x *= far),
    }
    for g in &mut p.groups {
        (g.pos, g.unit) = (g.pos.map(|d| d * k), g.unit.map(|d| d * k));
    }
    (l, p)
}
