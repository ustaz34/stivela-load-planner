//! Measures the planner on realistic loads (see `loadplan_core::real`).
//!
//! Every load is planned for the same processor time on one thread. `--workers` plans it with
//! several differently tuned planners and keeps the best, as the browser does with its
//! workers; they run one after the other, so the clock of the slowest still counts.

use cpu_time::ThreadTime;
use loadplan_core::engine::{Solver, excess};
use loadplan_core::model::{Load, Plan};
use loadplan_core::planner::{Phase, Planner, variant};
use loadplan_core::{axle, real};
use serde::Serialize;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

fn opt<'a>(args: &'a [String], name: &str) -> Option<&'a str> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).map(String::as_str)
}

/// What came out for one load.
#[derive(Clone, Debug, Default, Serialize)]
struct Row {
    name: String,
    kinds: usize,
    pieces: u32,
    /// Volume loaded, as a fraction of the volume ordered.
    share: f64,
    vehicles: usize,
    cost: f64,
    /// Loading metres of the last vehicle.
    last: f64,
    /// Loading metres of all vehicles, the last one up to its last piece and the others whole.
    metres: f64,
    /// See [`quality`].
    quality: f64,
    groups: usize,
    /// Distance of the centre of gravity from the centre line in millimetres, worst vehicle.
    side: f64,
    /// How far the worst axle group is over its limit, as a fraction of the limit.
    axle: f64,
    /// Seconds until there was a first plan, and one within 1 % of the final quality.
    first: f64,
    settled: f64,
    /// Quality at each moment of `MOMENTS`, zero before the first plan.
    course: [f64; MOMENTS.len()],
    passes: u32,
    rollouts: u64,
    problems: Vec<String>,
}

/// Moments (seconds of processor time) at which the quality is noted.
const MOMENTS: [f64; 6] = [0.05, 0.1, 0.3, 1.0, 3.0, 10.0];

struct Setup<'a> {
    /// Command line, for search settings that differ from the planner's own.
    args: &'a [String],
    secs: f64,
    rolls: u64,
    seed: u64,
    workers: u64,
    /// Measure the engine alone; see `fill`.
    fill: bool,
}

pub fn run(args: &[String]) {
    let threads: usize = opt(args, "--threads").unwrap_or("2").parse().expect("--threads");
    let set: u64 = opt(args, "--set").unwrap_or("1").parse().expect("--set");
    let setup = Setup {
        args,
        secs: opt(args, "--time").unwrap_or(if args.iter().any(|a| a == "--rolls") { "600" } else { "3" }).parse().expect("--time"),
        rolls: opt(args, "--rolls").map_or(u64::MAX, |v| v.parse().expect("--rolls")),
        seed: opt(args, "--seed").unwrap_or("0").parse().expect("--seed"),
        workers: opt(args, "--workers").unwrap_or("1").parse().expect("--workers"),
        fill: args.iter().any(|a| a == "--engine"),
    };
    let only: Option<Vec<&str>> = opt(args, "--only").map(|v| v.split(',').collect());
    let mut loads: Vec<Load> =
        real::loads(set).into_iter().filter(|l| only.as_ref().is_none_or(|o| o.iter().any(|p| l.name.starts_with(p)))).collect();
    for l in &mut loads {
        l.rules.support = opt(args, "--support").map_or(l.rules.support, |v| v.parse().expect("--support"));
        l.rules.level = opt(args, "--level").map_or(l.rules.level, |v| v.parse().expect("--level"));
    }

    let next = AtomicUsize::new(0);
    let results = Mutex::new(vec![(Row::default(), Plan::default()); loads.len()]);
    std::thread::scope(|s| {
        for _ in 0..threads.max(1) {
            s.spawn(|| {
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    let Some(l) = loads.get(i) else { break };
                    let r = if setup.fill { (fill(l, &setup), Plan::default()) } else { plan(l, &setup) };
                    results.lock().unwrap()[i] = r;
                }
            });
        }
    });
    let results = results.into_inner().unwrap();
    let rows: Vec<Row> = results.iter().map(|r| r.0.clone()).collect();

    if setup.fill {
        for r in rows.iter().filter(|_| !args.iter().any(|a| a == "--brief")) {
            println!(
                "{:<12}{:>4} kinds{:>6} pieces{:>7.2} m  fill {:.2} %  groups {:>4}  rollouts {}",
                r.name,
                r.kinds,
                r.pieces,
                r.metres,
                r.quality * 100.0,
                r.groups,
                r.rollouts
            );
        }
        let n = rows.len().max(1) as f64;
        println!(
            "fill {:.3} %  groups {:.1}  rollouts {:.0}",
            rows.iter().map(|r| r.quality).sum::<f64>() / n * 100.0,
            rows.iter().map(|r| r.groups as f64).sum::<f64>() / n,
            rows.iter().map(|r| r.rollouts as f64).sum::<f64>() / n
        );
        for (i, m) in MOMENTS.iter().enumerate().filter(|(_, m)| **m <= setup.secs * 1.01) {
            print!(" {m} s {:.3} ", rows.iter().map(|r| r.course[i]).sum::<f64>() / n * 100.0);
        }
        println!();
        if let Some(path) = opt(args, "--out") {
            std::fs::write(path, serde_json::to_string_pretty(&rows).unwrap()).expect("--out");
        }
        return;
    }
    if !args.iter().any(|a| a == "--brief") {
        table(&rows);
    }
    summary(&rows, setup.secs);
    if let Some(path) = opt(args, "--out") {
        std::fs::write(path, serde_json::to_string_pretty(&rows).unwrap()).expect("--out");
    }
    if let Some(dir) = opt(args, "--plans") {
        std::fs::create_dir_all(dir).expect("--plans");
        for (l, r) in loads.iter().zip(&results) {
            let text = serde_json::json!({ "load": l, "plan": r.1 }).to_string();
            std::fs::write(format!("{dir}/{}.json", l.name), text).expect("--plans");
        }
    }
    let bad: Vec<&Row> = rows.iter().filter(|r| !r.problems.is_empty()).collect();
    for r in &bad {
        eprintln!("{}: {} problems, first: {}", r.name, r.problems.len(), r.problems[0]);
    }
    if !bad.is_empty() {
        std::process::exit(1);
    }
}

/// The best plan at some moment.
struct Event {
    at: f64,
    score: [f64; 4],
    quality: f64,
}

fn plan(load: &Load, setup: &Setup) -> (Row, Plan) {
    let mut found: Vec<([f64; 4], Plan)> = Vec::new();
    let mut events: Vec<Event> = Vec::new();
    let (mut passes, mut rollouts) = (0, 0);
    for k in 0..setup.workers.max(1) {
        let t = ThreadTime::now();
        let seed = setup.seed + k;
        // Left alone, the planner changes its settings from job to job.
        let planner = if crate::bench::is_tuned(setup.args) {
            Planner::with_params(load.clone(), seed, crate::bench::tuned(setup.args, variant(seed)))
        } else {
            Planner::new(load.clone(), seed)
        };
        let mut p = planner.expect("realistic loads are valid");
        loop {
            // Counting calls instead of looking at the clock keeps a run with a fixed number of
            // rollouts the same every time.
            let mut calls = 0u32;
            let r = p.step(|| {
                calls += 1;
                calls >= 16
            });
            let at = t.elapsed().as_secs_f64();
            if r.improved {
                let score = p.score().unwrap();
                events.push(Event { at, score, quality: quality(load, p.plan().unwrap()) });
            }
            if r.phase == Phase::Done || at >= setup.secs || r.rollouts >= setup.rolls {
                passes += r.passes;
                rollouts += r.rollouts;
                break;
            }
        }
        found.push((p.score().unwrap_or([f64::MAX; 4]), p.plan().cloned().unwrap_or_default()));
    }
    let best = (0..found.len()).min_by(|&a, &b| found[a].0.partial_cmp(&found[b].0).unwrap()).unwrap();
    let plan = found.swap_remove(best).1;

    // Side by side workers: at every moment the best plan of all of them counts.
    events.sort_by(|a, b| a.at.total_cmp(&b.at));
    let last = quality(load, &plan);
    // Without any plan the whole time limit was spent waiting.
    let first = events.first().map_or(setup.secs, |e| e.at);
    let mut settled = None;
    let mut course = [0.0; MOMENTS.len()];
    let mut now: Option<([f64; 4], f64)> = None;
    for e in &events {
        if now.as_ref().is_none_or(|n| e.score < n.0) {
            now = Some((e.score, e.quality));
        }
        let q = now.as_ref().unwrap().1;
        if settled.is_none() && q >= 0.99 * last {
            settled = Some(e.at);
        }
        for (c, m) in course.iter_mut().zip(MOMENTS) {
            if e.at <= m {
                *c = q;
            }
        }
    }

    let whole: f64 = load.items.iter().map(|i| i.volume_m3() * i.qty as f64).sum();
    let left: f64 = plan.left.iter().map(|l| load.items[l.item as usize].volume_m3() * l.qty as f64).sum();
    let hold = |v: &loadplan_core::model::VehiclePlan| &load.fleet[v.fleet as usize].vehicle;
    let tail = plan.vehicles.last().map_or(0.0, |v| v.stats.length as f64 / 1000.0);
    let row = Row {
        name: load.name.clone(),
        kinds: load.items.len(),
        pieces: load.items.iter().map(|i| i.qty).sum(),
        share: if plan.vehicles.is_empty() { 0.0 } else { 1.0 - left / whole },
        vehicles: plan.vehicles.len(),
        cost: plan.vehicles.iter().map(|v| load.fleet[v.fleet as usize].cost).sum(),
        last: tail,
        metres: tail + plan.vehicles.iter().rev().skip(1).map(|v| hold(v).inner[0] as f64 / 1000.0).sum::<f64>(),
        quality: last,
        groups: plan.vehicles.iter().map(|v| v.groups.len()).sum(),
        side: plan.vehicles.iter().map(|v| (v.stats.cog[1] - hold(v).inner[1] as f64 / 2.0).abs()).fold(0.0, f64::max),
        axle: plan
            .vehicles
            .iter()
            .map(|v| excess(&axle::limits(hold(v)), v.stats.weight, v.stats.weight * v.stats.cog[0], 0.0))
            .fold(0.0, f64::max),
        first,
        settled: settled.unwrap_or(setup.secs),
        course,
        passes,
        rollouts,
        problems: if plan.vehicles.is_empty() { vec!["no plan in time".into()] } else { real::faults(load, &plan) },
    };
    (row, plan)
}

/// How full the engine gets one hold with these goods. The hold is cut to the length the goods
/// would need without any gap, so a load that is too small for a vehicle is a test as well.
/// This is a steadier measure than whole plans, where one box more or less can mean another
/// vehicle.
fn fill(load: &Load, setup: &Setup) -> Row {
    let p = Planner::new(load.clone(), setup.seed).expect("realistic loads are valid");
    let kind = load.fleet.len() - 1;
    let v = &load.fleet[kind].vehicle;
    let goods: f64 = load.items.iter().map(|i| i.volume_m3() * i.qty as f64).sum();
    let longest = load.items.iter().map(|i| i.orientations().iter().map(|o| o[0]).min().unwrap_or(0)).max().unwrap_or(0);
    let length = ((goods / v.volume_m3() * v.inner[0] as f64) as i32).max(longest).min(v.inner[0]);
    // With `--cut 1.05` the hold is five per cent longer than that, what does not fit goes
    // into the room behind it, and the measure is how far the whole load reaches.
    let cut: Option<f64> = opt(setup.args, "--cut").map(|c| c.parse().expect("--cut"));
    let target = ((length as f64 * cut.unwrap_or(1.0)) as i32).max(longest);
    let mut input = p.engine_input(kind, Some(target));
    input.limits.clear();
    input.spare_length = if cut.is_some() { (3 * length - target).max(0) } else { 0 };
    let t = ThreadTime::now();
    let mut s = Solver::new(input, crate::bench::tuned(setup.args, variant(setup.seed)));
    let mut first = f64::NAN;
    let mut course = [0.0; MOMENTS.len()];
    let room = goods.min(length as f64 / v.inner[0] as f64 * v.volume_m3());
    let share = |s: &Solver| match cut {
        Some(_) => length as f64 / s.shortest_length().map_or(f64::INFINITY, |l| l as f64),
        None => s.best().placements.iter().map(|b| load.items[b.item as usize].volume_m3()).sum::<f64>() / room,
    };
    loop {
        let from = s.rollouts();
        let info = s.step(|r| r > from + 8);
        let at = t.elapsed().as_secs_f64();
        if first.is_nan() {
            first = at;
        }
        if info.improved || info.shorter {
            let q = share(&s);
            course.iter_mut().zip(MOMENTS).filter(|(_, m)| at <= *m).for_each(|(c, _)| *c = q);
        }
        if info.finished || at >= setup.secs || info.rollouts >= setup.rolls {
            break;
        }
    }
    Row {
        name: load.name.clone(),
        kinds: load.items.len(),
        pieces: load.items.iter().map(|i| i.qty).sum(),
        quality: share(&s),
        groups: s.best_groups().len(),
        vehicles: 1,
        metres: length as f64 / 1000.0,
        first,
        course,
        rollouts: s.rollouts(),
        ..Row::default()
    }
}

/// One figure for a plan: what the goods would cost by volume or by weight, whichever is more,
/// divided by what the plan costs. The last vehicle is charged by the metre, because the rest
/// of it can be sold, and goods that stay behind are charged twice their share of a vehicle.
///
/// It serves to compare plans of the same load. Goods that fill their vehicles without a gap
/// reach 1, heavy goods that need only a few metres get beyond that.
fn quality(load: &Load, plan: &Plan) -> f64 {
    if plan.vehicles.is_empty() {
        return 0.0;
    }
    let (vol, weight) = load.items.iter().fold((0.0, 0.0), |(v, w), i| (v + i.volume_m3() * i.qty as f64, w + i.weight * i.qty as f64));
    let share = |f: &loadplan_core::model::FleetEntry, vol: f64, weight: f64| (vol / f.vehicle.volume_m3()).max(weight / f.vehicle.payload);
    let least = load.fleet.iter().map(|f| f.cost * share(f, vol, weight)).fold(f64::INFINITY, f64::min);
    let mut cost = 0.0;
    for (i, v) in plan.vehicles.iter().enumerate() {
        let f = &load.fleet[v.fleet as usize];
        let part = if i + 1 < plan.vehicles.len() { 1.0 } else { v.stats.length as f64 / f.vehicle.inner[0] as f64 };
        cost += f.cost * part;
    }
    let (lv, lw) = plan.left.iter().fold((0.0, 0.0), |(v, w), l| {
        let i = &load.items[l.item as usize];
        (v + i.volume_m3() * l.qty as f64, w + i.weight * l.qty as f64)
    });
    let behind = load.fleet.iter().map(|f| f.cost * share(f, lv, lw)).fold(f64::INFINITY, f64::min);
    least / (cost + 2.0 * behind).max(1e-9)
}

fn table(rows: &[Row]) {
    println!(
        "{:<12}{:>6}{:>7}{:>9}{:>5}{:>8}{:>8}{:>8}{:>9}{:>8}{:>7}{:>8}{:>8}{:>8}{:>9}",
        "load",
        "kinds",
        "pieces",
        "loaded %",
        "veh",
        "cost",
        "last m",
        "all m",
        "quality",
        "groups",
        "side",
        "axle %",
        "first s",
        "99 % s",
        "rollouts"
    );
    for r in rows {
        println!(
            "{:<12}{:>6}{:>7}{:>9.2}{:>5}{:>8.0}{:>8.2}{:>8.2}{:>9.4}{:>8}{:>7.0}{:>8.2}{:>8.3}{:>8.2}{:>9}",
            r.name,
            r.kinds,
            r.pieces,
            r.share * 100.0,
            r.vehicles,
            r.cost,
            r.last,
            r.metres,
            r.quality,
            r.groups,
            r.side,
            r.axle * 100.0,
            r.first,
            r.settled,
            r.rollouts
        );
    }
}

fn summary(rows: &[Row], secs: f64) {
    let n = rows.len().max(1) as f64;
    let mean = |f: &dyn Fn(&Row) -> f64| rows.iter().map(f).sum::<f64>() / n;
    let sum = |f: &dyn Fn(&Row) -> f64| rows.iter().map(f).sum::<f64>();
    let most = |f: &dyn Fn(&Row) -> f64| rows.iter().map(f).fold(0.0, f64::max);
    println!("loads                     {}", rows.len());
    println!(
        "goods loaded              {:.3} % on average, everything on {} loads",
        mean(&|r| r.share) * 100.0,
        rows.iter().filter(|r| r.share > 1.0 - 1e-9).count()
    );
    println!("vehicles                  {}   cost {:.0}", rows.iter().map(|r| r.vehicles).sum::<usize>(), sum(&|r| r.cost));
    println!(
        "loading metres            {:.2} in the last vehicle on average, {:.1} in all vehicles together",
        mean(&|r| r.last),
        sum(&|r| r.metres)
    );
    println!("quality                   {:.4} (cost by volume or weight / cost with the last vehicle by the metre)", mean(&|r| r.quality));
    println!("groups                    {:.1} per vehicle", sum(&|r| r.groups as f64) / sum(&|r| r.vehicles as f64).max(1.0));
    println!("left to right             {:.0} mm off centre on average, {:.0} mm at worst", mean(&|r| r.side), most(&|r| r.side));
    println!(
        "axle excess               {:.2} % on average, {:.2} % at worst, {} loads over a limit",
        mean(&|r| r.axle) * 100.0,
        most(&|r| r.axle) * 100.0,
        rows.iter().filter(|r| r.axle > 1e-3).count()
    );
    println!("first plan                {:.3} s on average, {:.3} s at worst", mean(&|r| r.first), most(&|r| r.first));
    println!("within 1 % of the result  {:.2} s on average", mean(&|r| r.settled));
    print!("quality after            ");
    for (i, m) in MOMENTS.iter().enumerate().filter(|(_, m)| **m <= secs * 1.01) {
        print!(" {m} s {:.4} ", mean(&|r| r.course[i]));
    }
    println!();
    println!("rollouts                  {:.0} on average", mean(&|r| r.rollouts as f64));
    let bad = rows.iter().filter(|r| !r.problems.is_empty()).count();
    println!("plans with a fault        {bad}");
}
