//! Speed of the engine without the noise of time limits: processor time of one thread for
//! preparing a problem and for a fixed number of rollouts.
//!
//! `cargo run --release -p loadplan-speed -- --set BR7,CARTONS --limit 5 --rolls 1000 --support`

#[cfg(not(target_arch = "wasm32"))]
fn main() {
    use cpu_time::ThreadTime;
    use loadplan_speed::{GENERATED, Run, problem};

    let args: Vec<String> = std::env::args().skip(1).collect();
    let opt = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).map(String::as_str);
    let number = |name: &str, default: usize| opt(name).map_or(default, |v| v.parse().unwrap_or_else(|_| panic!("{name} needs a number")));
    let sets = opt("--set").unwrap_or("BR1,BR7,BR15,CARTONS,TRAILER,STOPS");
    let (skip, limit, rolls) = (number("--skip", 0), number("--limit", 5), number("--rolls", 300));
    let dir = opt("--data").unwrap_or("bench/data");
    let full = args.iter().any(|a| a == "--support");
    let each = args.iter().any(|a| a == "--each");

    for set in sets.split(',') {
        let file = if GENERATED.contains(&set) {
            String::new()
        } else {
            let k: u32 = set.strip_prefix("BR").and_then(|k| k.parse().ok()).unwrap_or_else(|| panic!("no set {set}"));
            let path = if k <= 7 { format!("{dir}/thpack{k}.txt") } else { format!("{dir}/BR{k}.txt") };
            std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{path}: {e}"))
        };
        let (mut n, mut setup, mut longest, mut search, mut done, mut fill, mut code) = (0, 0.0, 0.0f64, 0.0, 0, 0.0, 0u32);
        for i in skip..skip + limit {
            let Some(input) = problem(set, &file, i, full) else { break };
            let t = ThreadTime::now();
            let mut run = Run::new(input);
            let a = t.elapsed().as_secs_f64();
            let t = ThreadTime::now();
            let r = run.roll(rolls as u64);
            let b = t.elapsed().as_secs_f64();
            if each {
                println!(
                    "  {set} {:<3} blocks {:>5}  setup {:>6.1} ms  {:>8.0} rollouts/s  fill {:.4} %  plan {:08x}",
                    i + 1,
                    run.blocks(),
                    a * 1e3,
                    r as f64 / b,
                    run.fill(),
                    run.plan_code()
                );
            }
            n += 1;
            setup += a;
            longest = longest.max(a);
            search += b;
            done += r;
            fill += run.fill();
            code = code.rotate_left(5) ^ run.plan_code();
        }
        let k = n.max(1) as f64;
        println!(
            "{set:<8} n={n:<3} setup {:>6.1} ms, at most {:>6.1}   {:>8.0} rollouts/s   fill {:.4} %   plans {code:08x}",
            setup * 1e3 / k,
            longest * 1e3,
            done as f64 / search.max(1e-9),
            fill / k
        );
    }
}

#[cfg(target_arch = "wasm32")]
fn main() {}
