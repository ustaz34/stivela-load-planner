//! `loadplan plan load.json`: plans a load from the command line.

use crate::options::Options;
use loadplan_core::model::{Load, Plan};
use loadplan_core::planner::{Phase, Planner};
use std::time::Instant;

pub const USAGE: &str = "loadplan plan load.json [--time 5] [--threads 4] [--out plan.json]";

pub fn run(args: &[String]) {
    let o = Options::read(args, USAGE, &["--time", "--threads", "--out"], &[]);
    let secs: f64 = o.number("--time").unwrap_or(5.0);
    let threads: u64 = o.number("--threads").unwrap_or(4);
    let load = o.load();
    let plan = solve(&load, secs, threads);
    summary(&load, &plan);
    if let Some(out) = o.text("--out") {
        std::fs::write(out, serde_json::to_string(&plan).unwrap()).unwrap_or_else(|e| fail(&format!("{out}: {e}")));
    }
}

pub fn fail(msg: &str) -> ! {
    eprintln!("{msg}");
    std::process::exit(1)
}

/// Runs differently tuned planners side by side and returns the best plan.
pub fn solve(load: &Load, secs: f64, threads: u64) -> Plan {
    let t = Instant::now();
    let mut found: Vec<([f64; 4], Plan)> = std::thread::scope(|s| {
        let jobs: Vec<_> = (0..threads.max(1))
            .map(|seed| {
                s.spawn(move || {
                    let mut p = Planner::new(load.clone(), seed).unwrap_or_else(|e| fail(&format!("{e:?}")));
                    loop {
                        let r = p.step(|| t.elapsed().as_secs_f64() >= secs);
                        if r.phase == Phase::Done || t.elapsed().as_secs_f64() >= secs {
                            break;
                        }
                    }
                    (p.score().unwrap_or([f64::MAX; 4]), p.plan().cloned().unwrap_or_default())
                })
            })
            .collect();
        jobs.into_iter().map(|j| j.join().unwrap()).collect()
    });
    found.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
    found.swap_remove(0).1
}

fn summary(load: &Load, plan: &Plan) {
    for (i, v) in plan.vehicles.iter().enumerate() {
        let s = &v.stats;
        println!(
            "{}. {}: {} pieces, {:.2} m3 ({:.1} %), {:.0} kg ({:.1} %), length {:.2} m, {} groups, centre of gravity {:.2} m / {:+.0} mm",
            i + 1,
            load.fleet[v.fleet as usize].vehicle.name,
            s.pieces,
            s.volume,
            s.fill * 100.0,
            s.weight,
            s.weight_fill * 100.0,
            s.length as f64 / 1000.0,
            v.groups.len(),
            s.cog[0] / 1000.0,
            s.cog[1] - load.fleet[v.fleet as usize].vehicle.inner[1] as f64 / 2.0,
        );
        for a in &s.axles {
            println!("     {:?}: {:.0} of {:.0} kg", a.group, a.load, a.max);
        }
    }
    for l in &plan.left {
        println!("left behind: {} x {} ({:?})", l.qty, load.items[l.item as usize].name, l.reason);
    }
}
