//! The 47 multi container problems of Ivancic, Mathur and Mohanty (1989): load everything into
//! as few equal containers as possible.
//!
//! The containers are filled one after the other. Each pass over a problem values the goods
//! that ended up in badly filled containers a little higher than the one before, so that they
//! go in while there is still choice, and gives every container more effort. A pattern is
//! repeated as long as there are goods for it.

use crate::bench::{check, opt, tuned};
use cpu_time::ThreadTime;
use loadplan_core::bench::{Problem, parse_imm};
use loadplan_core::engine::{EngineInput, EngineItem, Growth, Params, Placement, Solver, Support};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

/// Fewest containers known for each problem, without and with full support. Collected in
/// Kurpel, Scarpin, Pécora Junior, Schenekemberg and Coelho, CIRRELT-2018-26, Tables 4 and 5.
const KNOWN: [[u32; 47]; 2] = [
    [
        25, 9, 19, 26, 51, 10, 16, 4, 19, 55, 16, 53, 25, 27, 11, 26, 7, 2, 3, 5, 20, 8, 19, 5, 5, 3, 4, 9, 16, 22, 12, 4, 4, 8, 2, 14, 23,
        45, 15, 8, 15, 4, 3, 3, 3, 2, 3,
    ],
    [
        25, 10, 19, 26, 51, 10, 16, 4, 19, 55, 16, 53, 25, 27, 11, 26, 7, 2, 3, 5, 20, 8, 20, 5, 5, 3, 4, 9, 17, 22, 12, 4, 4, 8, 2, 14,
        23, 45, 15, 8, 15, 4, 3, 3, 3, 2, 3,
    ],
];

#[derive(Clone, Copy, Default)]
struct Outcome {
    containers: u32,
    /// No plan can do with fewer than the volume needs.
    least: u32,
    passes: u32,
    /// Processor seconds until the result was found.
    found: f64,
}

pub fn run(args: &[String]) {
    let secs: f64 = opt(args, "--time").unwrap_or("5").parse().expect("--time");
    let threads: usize = opt(args, "--threads").unwrap_or("2").parse().expect("--threads");
    let skip: usize = opt(args, "--skip").unwrap_or("0").parse().expect("--skip");
    let limit: usize = opt(args, "--limit").unwrap_or("47").parse().expect("--limit");
    let dir = opt(args, "--data").unwrap_or("bench/data");
    let full = args.iter().any(|a| a == "--support");
    let path = format!("{dir}/thpack9.txt");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{path}: {e}"));
    let problems: Vec<Problem> = parse_imm(&text).into_iter().skip(skip).take(limit).collect();

    let next = AtomicUsize::new(0);
    let results = Mutex::new(vec![Outcome::default(); problems.len()]);
    std::thread::scope(|s| {
        for _ in 0..threads.max(1) {
            s.spawn(|| {
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    let Some(p) = problems.get(i) else { break };
                    let r = solve(p, secs, full, args);
                    results.lock().unwrap()[i] = r;
                }
            });
        }
    });
    let results = results.into_inner().unwrap();
    println!("problem  containers  best known  volume bound  passes  found after");
    let known = |p: &Problem| KNOWN[full as usize][p.id as usize - 1];
    for (p, r) in problems.iter().zip(&results) {
        println!("{:>7}{:>12}{:>12}{:>14}{:>8}{:>11.2} s", p.id, r.containers, known(p), r.least, r.passes, r.found);
    }
    let sum = |f: &dyn Fn(&Problem, &Outcome) -> u32| problems.iter().zip(&results).map(|(p, r)| f(p, r)).sum::<u32>();
    println!(
        "{} problems: {} containers, best known {}, volume bound {}",
        problems.len(),
        sum(&|_, r| r.containers),
        sum(&|p, _| known(p)),
        sum(&|_, r| r.least)
    );
}

fn solve(p: &Problem, secs: f64, full: bool, args: &[String]) -> Outcome {
    let t = ThreadTime::now();
    let spent = || t.elapsed().as_secs_f64();
    let hold = p.volume() as f64;
    let volume: Vec<f64> = p.items.iter().map(|i| i.value).collect();
    let all: Vec<u32> = p.items.iter().map(|i| i.count).collect();
    let bulk = |left: &[u32]| left.iter().zip(&volume).map(|(&n, v)| n as f64 * v).sum::<f64>();
    let least = (bulk(&all) / hold - 1e-9).ceil() as u32;
    let mut best = Outcome { containers: u32::MAX, least, passes: 0, found: 0.0 };
    let mut worth = vec![1.0f64; p.items.len()];
    let mut budget = 16.0f64;
    while best.containers > least && (best.passes == 0 || spent() < secs) {
        let params = tuned(args, variant(best.passes));
        let mut left = all.clone();
        let mut plan: Vec<(Vec<Placement>, u32)> = Vec::new();
        let mut used = 0;
        let mut short = vec![0.0f64; p.items.len()];
        while left.iter().any(|&n| n > 0) {
            if best.passes > 0 && (used + (bulk(&left) / hold - 1e-9).ceil() as u32 >= best.containers || spent() >= secs) {
                break;
            }
            let items: Vec<EngineItem> = p
                .items
                .iter()
                .enumerate()
                .map(|(i, it)| EngineItem { count: left[i], value: volume[i] * worth[i], ..it.clone() })
                .collect();
            let input = EngineInput {
                door: None,
                size: p.size,
                blocked: vec![],
                fixed: vec![],
                items,
                max_weight: f64::INFINITY,
                support: if full { Support::Full } else { Support::None },
                level: 0,
                growth: Growth::Corners,
                limits: vec![],
                spare_length: 0,
            };
            let mut s = Solver::new(input, params);
            // The clock may run out between the look at it above and here, and there is no
            // load before the first rollout.
            s.step(|r| r as f64 >= budget || (r > 0 && best.passes > 0 && spent() >= secs));
            let found = s.best();
            let mut n = vec![0u32; p.items.len()];
            found.placements.iter().for_each(|b| n[b.item as usize] += 1);
            let times = n.iter().zip(&left).filter(|c| *c.0 > 0).map(|(&c, &l)| l / c).min().expect("every box fits an empty container");
            let empty = 1.0 - bulk(&n) / hold;
            for i in 0..n.len() {
                left[i] -= n[i] * times;
                short[i] += empty * (n[i] * times) as f64 / all[i] as f64;
            }
            used += times;
            plan.push((found.placements, times));
        }
        best.passes += 1;
        if left.iter().all(|&n| n == 0) && used < best.containers {
            verify(p, &plan, &all, full);
            best.containers = used;
            best.found = spent();
        }
        // What was left over, or had to share a container with a lot of air, comes earlier.
        for i in 0..worth.len() {
            worth[i] *= 1.0 + 0.5 * short[i] + 0.2 * left[i] as f64 / all[i] as f64;
        }
        let mean = worth.iter().sum::<f64>() / worth.len() as f64;
        worth.iter_mut().for_each(|w| *w = (*w / mean).clamp(0.5, 2.0));
        budget *= 1.1;
    }
    best
}

/// Search settings of a pass. Different settings see different patterns.
fn variant(pass: u32) -> Params {
    let base = Params { seed: pass as u64, max_blocks: 4_000, ..Params::default() };
    match pass % 4 {
        0 => base,
        1 => Params { alpha: 2.0, ..base },
        2 => Params { gamma: 0.0, ..base },
        _ => Params { alpha: 6.0, gamma: 0.1, ..base },
    }
}

/// Every container holds what it says it does, and together they hold everything.
fn verify(p: &Problem, plan: &[(Vec<Placement>, u32)], all: &[u32], full: bool) {
    let mut loaded = vec![0u32; all.len()];
    for (places, times) in plan {
        check(p, places, full);
        places.iter().for_each(|b| loaded[b.item as usize] += times);
    }
    assert_eq!(loaded, all, "goods missing");
}
