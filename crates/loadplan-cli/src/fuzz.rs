//! `loadplan fuzz`: puts the planner on trial with random loads.
//!
//! Every plan it shows on the way is judged by the independent checker, every run is done
//! twice, and the same load is planned mirrored and scaled. Some vehicles have been started
//! by hand, and every plan is handed to another planner, whole and damaged. What goes wrong
//! is reduced to a load that is small enough to look at. Leaves with 1 when anything went
//! wrong.
//!
//! Build it with `cargo build --profile fuzz -p loadplan-cli`: only there are overflows
//! noticed and panics survived.

mod loads;
mod shrink;
mod trial;
mod views;

use cpu_time::ProcessTime;
use loadplan_core::model::*;
use loads::Rng;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const USAGE: &str = "usage: loadplan fuzz [--seconds 60] [--seed 1] [--from 0] [--loads N] [--threads 1] [--effort 1] [--show 10] [--print]
       loadplan fuzz --load task.json [--planner 0] [--steps 200]";

/// A load and the vehicles that somebody has started by hand, in the format of the app.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
struct Task {
    #[serde(flatten)]
    load: Load,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    loaded: Vec<Loaded>,
}

/// A load counts as stuck when the program has used up this much processor time since it
/// came up. What else runs on the machine does not matter then.
const HANG: Duration = Duration::from_secs(150);
/// Processor time spent on making one failing load smaller.
const PATIENCE: Duration = Duration::from_secs(12);

/// How a load is run. The same run gives the same result every time.
#[derive(Clone, Copy)]
struct Run {
    /// Seed of the planner.
    seed: u64,
    /// Units of work, see [`Planner::step`].
    steps: u32,
}

#[derive(Default)]
struct Tally {
    loads: u32,
    refused: u32,
    /// Loads with goods in place, and how many pieces that were.
    by_hand: u32,
    held: u64,
    /// Damaged plans handed to a planner, and how many of them were still good enough.
    handed: u32,
    taken: u32,
    vehicles: u32,
    pieces: u64,
    /// Final plans by the issues they still have. The goods may be to blame for these.
    issues: BTreeMap<String, u32>,
}

impl Tally {
    fn add(&mut self, o: &Tally) {
        self.loads += o.loads;
        self.refused += o.refused;
        self.by_hand += o.by_hand;
        self.held += o.held;
        self.handed += o.handed;
        self.taken += o.taken;
        self.vehicles += o.vehicles;
        self.pieces += o.pieces;
        o.issues.iter().for_each(|(k, n)| *self.issues.entry(k.clone()).or_default() += n);
    }
}

pub fn run(args: &[String]) {
    let opt = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1));
    let number = |name: &str, or: u64| match opt(name) {
        Some(v) => v.parse().unwrap_or_else(|_| usage()),
        None => or,
    };
    if args.iter().any(|a| a == "--help") {
        usage();
    }
    if let Some(path) = opt("--load") {
        let text = std::fs::read_to_string(path).unwrap_or_else(|e| crate::plan::fail(&format!("{path}: {e}")));
        let task: Task = serde_json::from_str(&text).unwrap_or_else(|e| crate::plan::fail(&format!("{path}: {e}")));
        match trial::judge(&task, Run { seed: number("--planner", 0), steps: number("--steps", 200) as u32 }) {
            Ok(_) => println!("nothing wrong"),
            Err(f) => {
                println!("{}: {}", f.kind, f.text);
                std::process::exit(1);
            }
        }
        return;
    }
    if !cfg!(panic = "unwind") {
        eprintln!("This build ends at the first panic and does not notice overflows; see `cargo build --profile fuzz`.");
    }
    let from = number("--from", 0);
    // A number of loads instead of a time makes the result the same on every machine.
    let loads = opt("--loads").map(|_| number("--loads", 0));
    let c = Campaign {
        until: Instant::now() + Duration::from_secs(if loads.is_some() { 1 << 30 } else { number("--seconds", 60) }),
        end: loads.map_or(u64::MAX, |n| from.saturating_add(n)),
        seed: number("--seed", 1),
        effort: number("--effort", 1).max(1) as u32,
        show: number("--show", 10) as usize,
        print: args.iter().any(|a| a == "--print"),
        next: AtomicU64::new(from),
        books: Mutex::default(),
    };
    std::process::exit(c.run(number("--threads", 1)) as i32);
}

fn usage() -> ! {
    eprintln!("{USAGE}");
    std::process::exit(2)
}

struct Campaign {
    until: Instant,
    /// Number of the first load that is not looked at.
    end: u64,
    seed: u64,
    /// Multiplies the work spent on every load.
    effort: u32,
    show: usize,
    /// Every task is printed before it is tried.
    print: bool,
    next: AtomicU64,
    books: Mutex<Books>,
}

#[derive(Default)]
struct Books {
    tally: Tally,
    /// How often each kind of failure came up, and the first load that showed it.
    found: BTreeMap<String, (u32, u64)>,
}

impl Campaign {
    /// Returns whether anything failed.
    fn run(&self, threads: u64) -> bool {
        let t = Instant::now();
        // Panics are reported together with the load that caused them.
        std::panic::set_hook(Box::new(|p| {
            trial::WHERE.set(p.location().map(|l| format!("{}:{}", l.file(), l.line())).unwrap_or_default());
        }));
        std::thread::scope(|s| (0..threads.max(1)).for_each(|_| drop(s.spawn(|| self.work()))));
        let books = self.books.lock().unwrap();
        let k = &books.tally;
        println!(
            "\n{} loads in {:.0} s, {} refused as invalid; {} vehicles with {} pieces in the final plans",
            k.loads,
            t.elapsed().as_secs_f64(),
            k.refused,
            k.vehicles,
            k.pieces
        );
        println!(
            "{} loads were started by hand with {} pieces; {} of {} damaged plans were good enough to go on",
            k.by_hand, k.held, k.taken, k.handed
        );
        for (what, n) in &k.issues {
            println!("  {n} final plans with {what}");
        }
        for (kind, (n, first)) in &books.found {
            println!("  FAILED {n} times: {kind}, first in case {first}");
        }
        !books.found.is_empty()
    }

    fn work(&self) {
        let current: Arc<Mutex<Option<(ProcessTime, String)>>> = Arc::default();
        watch(current.clone());
        let busy_with = |what: Option<String>| *current.lock().unwrap() = what.map(|w| (ProcessTime::now(), w));
        while Instant::now() < self.until {
            let case = self.next.fetch_add(1, Ordering::Relaxed);
            if case >= self.end {
                break;
            }
            let mut rng = Rng::new(self.seed, case);
            let load = loads::random(&mut rng);
            let run = Run { seed: rng.int(0, 7) as u64, steps: steps(&load, &mut rng) * self.effort };
            let loaded = loads::by_hand(&mut rng, &load);
            let task = Task { load, loaded };
            if self.print {
                println!("case {case}: --planner {} --steps {}\n  {}", run.seed, run.steps, json(&task));
            }
            busy_with(Some(format!("--seed {} --from {case}: {}", self.seed, json(&task))));
            let verdict = trial::judge(&task, run);
            busy_with(None);
            let first = {
                let mut books = self.books.lock().unwrap();
                match &verdict {
                    Ok(t) => {
                        books.tally.add(t);
                        false
                    }
                    Err(f) => {
                        books.tally.loads += 1;
                        let seen = books.found.entry(f.kind.clone()).or_insert((0, case));
                        seen.0 += 1;
                        seen.0 == 1 && books.found.len() <= self.show
                    }
                }
            };
            if let (Err(f), true) = (verdict, first) {
                let fails = |t: &Task| trial::judge(t, run).is_err_and(|e| e.kind == f.kind);
                let small = shrink::shrink(&task, PATIENCE, fails);
                let text = trial::judge(&small, run).err().map_or(f.text, |e| e.text);
                println!("\ncase {case}: {}\n  {text}\n  --planner {} --steps {}\n  {}", f.kind, run.seed, run.steps, json(&small));
            }
        }
    }
}

fn is_small(load: &Load) -> bool {
    load.items.iter().map(|i| i.qty as u64).sum::<u64>() < 100
}

/// Large loads cost milliseconds per step, small ones can afford to run to the end.
fn steps(load: &Load, rng: &mut Rng) -> u32 {
    rng.pick(if is_small(load) { &[50, 300, 1_500] } else { &[20, 60, 200] })
}

/// Ends the program with the load at hand when it takes forever.
fn watch(current: Arc<Mutex<Option<(ProcessTime, String)>>>) {
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_secs(1));
            if let Some((since, what)) = &*current.lock().unwrap()
                && since.elapsed() > HANG
            {
                println!("\nstill busy after {} s of processor time: {what}", HANG.as_secs());
                std::process::exit(1);
            }
        }
    });
}

fn json(task: &Task) -> String {
    // Values JSON cannot express show up as null, which is good enough to see them.
    serde_json::to_string(task).unwrap_or_default()
}
