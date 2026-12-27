//! Measures the engine on the public test problems. Time limits are processor time of a
//! single thread per problem, the same convention the literature uses.

use cpu_time::ThreadTime;
use loadplan_core::bench::{Problem, parse_br};
use loadplan_core::engine::{EngineInput, Growth, Params, Solver, Support};
use loadplan_core::geom::Cuboid;
use std::sync::atomic::{AtomicUsize, Ordering};

pub fn opt<'a>(args: &'a [String], name: &str) -> Option<&'a str> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).map(String::as_str)
}

/// Command line flags that change a search setting.
const FLAGS: [&str; 10] =
    ["--alpha", "--beta", "--gamma", "--delta", "--touch", "--fill", "--blocks", "--grow", "--repair-every", "--near"];

/// Whether the command line asks for search settings of its own.
pub fn is_tuned(args: &[String]) -> bool {
    args.iter().any(|a| FLAGS.contains(&a.as_str()))
}

/// Search settings from the command line on top of `base`.
pub fn tuned(args: &[String], base: Params) -> Params {
    let mut p = base;
    if let Some(v) = opt(args, "--alpha") {
        p.alpha = v.parse().unwrap();
    }
    if let Some(v) = opt(args, "--beta") {
        p.beta = v.parse().unwrap();
    }
    if let Some(v) = opt(args, "--gamma") {
        p.gamma = v.parse().unwrap();
    }
    if let Some(v) = opt(args, "--delta") {
        p.delta = v.parse().unwrap();
    }
    if let Some(v) = opt(args, "--touch") {
        p.touch = v.parse().unwrap();
    }
    if let Some(v) = opt(args, "--fill") {
        p.min_fill = v.parse().unwrap();
    }
    if let Some(v) = opt(args, "--blocks") {
        p.max_blocks = v.parse().unwrap();
    }
    if let Some(v) = opt(args, "--grow") {
        p.grow = v.parse().unwrap();
    }
    if let Some(v) = opt(args, "--repair-every") {
        p.polish_every = v.parse().unwrap();
    }
    if args.iter().any(|a| a == "--no-repair") {
        p.polish_pool = 0;
    }
    if let Some(v) = opt(args, "--near") {
        let w: Vec<f32> = v.split(',').map(|x| x.parse().expect("--near x,y,z")).collect();
        p.near = [w[0], w[1], w[2]];
    }
    p
}

const HELP: &str = "\
loadplan bench [--set BR1,BR7] [--time 5] [--threads 4] [--skip 0] [--limit 100] [--support] [--out results.json]
loadplan bench --imm [--time 5] [--threads 4] [--support]

  --set      problem sets, BR1 to BR15 or `all`
  --time     processor time for each problem, seconds
  --support  every box stands on its whole base
  --out      every problem's result and the places of its boxes; `bench/check.py` goes through them
  --data     folder with the problems, bench/data";

fn give_up(msg: &str) -> ! {
    eprintln!("{msg}");
    std::process::exit(2)
}

pub fn run(args: &[String]) {
    if args.iter().any(|a| a == "--help") {
        return println!("{HELP}");
    }
    if args.iter().any(|a| a == "--imm") {
        return crate::imm::run(args);
    }
    let sets = opt(args, "--set").unwrap_or("BR1,BR2,BR3,BR4,BR5,BR6,BR7");
    let secs: f64 = opt(args, "--time").unwrap_or("5").parse().expect("--time");
    let limit: usize = opt(args, "--limit").unwrap_or("100").parse().expect("--limit");
    let skip: usize = opt(args, "--skip").unwrap_or("0").parse().expect("--skip");
    let threads: usize = opt(args, "--threads").unwrap_or("4").parse().expect("--threads");
    let rolls_max: u64 = opt(args, "--rolls").map(|v| v.parse().expect("--rolls")).unwrap_or(u64::MAX);
    let dir = opt(args, "--data").unwrap_or("bench/data");
    let full = args.iter().any(|a| a == "--support");
    let params = tuned(args, if full { Params::supported() } else { Params::default() });

    let every = (1..=15).map(|k| format!("BR{k}")).collect::<Vec<_>>().join(",");
    let sets = if sets == "all" { &every } else { sets };

    let mut all = Vec::new();
    let mut rows: Vec<serde_json::Value> = Vec::new();
    for set in sets.split(',') {
        let k: u32 = set
            .trim_start_matches("BR")
            .parse()
            .ok()
            .filter(|k| (1..=15).contains(k))
            .unwrap_or_else(|| give_up(&format!("no set {set}\n{HELP}")));
        let path = if k <= 7 { format!("{dir}/thpack{k}.txt") } else { format!("{dir}/BR{k}.txt") };
        let text = std::fs::read_to_string(&path)
            .unwrap_or_else(|e| give_up(&format!("{path}: {e}\nRun it in the folder of the program or name the problems with --data.")));
        let problems: Vec<Problem> = parse_br(&text).into_iter().skip(skip).take(limit).collect();
        let next = AtomicUsize::new(0);
        let results = std::sync::Mutex::new(vec![Outcome::default(); problems.len()]);
        std::thread::scope(|s| {
            for _ in 0..threads {
                s.spawn(|| {
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        let Some(p) = problems.get(i) else { break };
                        let r = solve(p, secs, rolls_max, full, params);
                        results.lock().unwrap()[i] = r;
                    }
                });
            }
        });
        let r = results.into_inner().unwrap();
        rows.extend(r.iter().enumerate().map(
            |(i, x)| serde_json::json!({ "set": set, "problem": skip + i + 1, "fill": x.fill, "rollouts": x.rollouts, "boxes": x.boxes }),
        ));
        let n = r.len() as f64;
        let mean = r.iter().map(|x| x.fill).sum::<f64>() / n;
        let rolls = r.iter().map(|x| x.rollouts as f64).sum::<f64>() / n;
        let blocks = r.iter().map(|x| x.blocks as f64).sum::<f64>() / n;
        let width = r.iter().map(|x| x.width as f64).sum::<f64>() / n;
        let setup = r.iter().map(|x| x.setup).sum::<f64>() / n;
        println!(
            "{set:>5}  n={:>3}  fill {mean:.3} %   rollouts {rolls:.0}  blocks {blocks:.0}  width {width:.1}  setup {:.0} ms",
            r.len(),
            setup * 1e3
        );
        all.push(mean);
    }
    println!("  avg  {:.3} %", all.iter().sum::<f64>() / all.len() as f64);
    if let Some(path) = opt(args, "--out") {
        let doc = serde_json::json!({ "seconds": secs, "support": full, "problems": rows });
        std::fs::write(path, doc.to_string()).unwrap_or_else(|e| panic!("{path}: {e}"));
    }
}

#[derive(Clone, Default)]
struct Outcome {
    /// Per cent of the container.
    fill: f64,
    rollouts: u64,
    blocks: usize,
    width: u32,
    /// Seconds until the search could begin.
    setup: f64,
    /// Kind, place and size of every box.
    boxes: Vec<[i32; 7]>,
}

fn solve(p: &Problem, secs: f64, rolls_max: u64, full: bool, params: Params) -> Outcome {
    let input = EngineInput {
        door: None,
        size: p.size,
        blocked: vec![],
        fixed: vec![],
        items: p.items.clone(),
        max_weight: f64::INFINITY,
        support: if full { Support::Full } else { Support::None },
        level: 0,
        growth: Growth::Corners,
        limits: vec![],
        spare_length: 0,
    };
    // Processor time of this thread, so other work on the machine does not disturb the result.
    let t = ThreadTime::now();
    let mut s = Solver::new(input, params);
    let setup = t.elapsed().as_secs_f64();
    let info = s.step(|r| r >= rolls_max || t.elapsed().as_secs_f64() >= secs);
    let best = s.best();
    check(p, &best.placements, full);
    Outcome {
        fill: 100.0 * best.volume() as f64 / p.volume() as f64,
        rollouts: s.rollouts(),
        blocks: s.block_count(),
        width: info.width,
        setup,
        boxes: best.placements.iter().map(|b| [b.item as i32, b.pos[0], b.pos[1], b.pos[2], b.dim[0], b.dim[1], b.dim[2]]).collect(),
    }
}

/// Independent check of the result: inside, no overlap, counts respected, supported.
pub fn check(p: &Problem, places: &[loadplan_core::engine::Placement], full: bool) {
    let hold = Cuboid::new([0; 3], p.size);
    let boxes: Vec<Cuboid> = places.iter().map(|b| Cuboid::at(b.pos, b.dim)).collect();
    let mut used = vec![0u32; p.items.len()];
    for (b, c) in places.iter().zip(&boxes) {
        assert!(hold.contains(c), "box outside the hold");
        assert!(p.items[b.item as usize].orients.contains(&b.dim), "orientation not allowed");
        used[b.item as usize] += 1;
    }
    for (u, it) in used.iter().zip(&p.items) {
        assert!(*u <= it.count, "more boxes than available");
    }
    for i in 0..boxes.len() {
        for j in 0..i {
            assert!(!boxes[i].intersects(&boxes[j]), "boxes overlap");
        }
        if full {
            assert!(loadplan_core::engine::search::supported(&boxes[i], &boxes), "box not supported");
        }
    }
}
