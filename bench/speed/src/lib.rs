//! The same problems for the native and the WebAssembly speed check.
//!
//! Both hosts run a fixed number of rollouts per problem, so they do the same work and must
//! arrive at the same plans. [`Run::plan_code`] makes that visible: a change that is only
//! meant to be faster has to leave the codes alone, natively and in the browser.

use loadplan_core::bench::parse_br;
use loadplan_core::engine::{EngineInput, EngineItem, Growth, Limit, Params, Solver, Support};

/// Sets that are generated here instead of read from a file.
///
/// * `CARTONS`: a trailer and 40 kinds of cartons, up to 500 of each. Many times more than
///   fits, as when a planner picks from a whole warehouse.
/// * `TRAILER`: 40 kinds with up to 60 of each, about one load.
/// * `STOPS`: the same with four unloading stops.
pub const GENERATED: [&str; 3] = ["CARTONS", "TRAILER", "STOPS"];

/// The problem number `index` of a set. Public sets need the text of their file.
pub fn problem(set: &str, file: &str, index: usize, full: bool) -> Option<EngineInput> {
    let seed = 1000 + index as u64;
    match set {
        "CARTONS" => Some(cartons(seed, 500, 1, full)),
        "TRAILER" => Some(cartons(seed, 60, 1, full)),
        "STOPS" => Some(cartons(seed, 60, 4, full)),
        _ => {
            let p = parse_br(file).into_iter().nth(index)?;
            Some(EngineInput {
                size: p.size,
                door: None,
                blocked: vec![],
                fixed: vec![],
                items: p.items,
                max_weight: f64::INFINITY,
                support: support(full),
                level: 0,
                growth: Growth::Corners,
                limits: vec![],
                spare_length: 0,
            })
        }
    }
}

fn support(full: bool) -> Support {
    if full { Support::Full } else { Support::None }
}

/// The generator SplitMix64. Everything random is seeded.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut x = self.0;
        x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        x ^ (x >> 31)
    }

    fn range(&mut self, lo: i32, hi: i32) -> i32 {
        lo + (self.next() % (hi - lo + 1) as u64) as i32
    }
}

/// Cartons as they stand on a loading dock, for a 13.6 m trailer with its axle limits.
fn cartons(seed: u64, most: i32, stops: u8, full: bool) -> EngineInput {
    let mut r = Rng(seed);
    let size = [13_600, 2_480, 2_700];
    let hold: f64 = size.iter().map(|&d| d as f64).product();
    let items = (0..40)
        .map(|i| {
            let (l, w, h) = (r.range(24, 80) * 10, r.range(20, 60) * 10, r.range(15, 60) * 10);
            let volume = l as f64 * w as f64 * h as f64;
            let weight = (volume / 1e9 * r.range(80, 350) as f64) as f32;
            // One kind in four may lie on any side.
            let turns: &[[i32; 3]] = if r.range(0, 3) == 0 {
                &[[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]]
            } else {
                &[[l, w, h], [w, l, h]]
            };
            let mut orients: Vec<[i32; 3]> = Vec::new();
            for &t in turns {
                if !orients.contains(&t) {
                    orients.push(t);
                }
            }
            EngineItem {
                orients,
                count: r.range(1, most) as u32,
                value: volume / hold,
                weight,
                top_load: if r.range(0, 2) == 0 { f32::INFINITY } else { weight * r.range(2, 8) as f32 },
                floor_only: r.range(0, 19) == 0,
                stage: i % stops,
                pallet: false,
            }
        })
        .collect();
    EngineInput {
        size,
        door: None,
        blocked: vec![],
        fixed: vec![],
        items,
        max_weight: 24_000.0,
        support: support(full),
        level: 0,
        growth: Growth::FrontWall,
        limits: axles(),
        spare_length: 0,
    }
}

/// Limits of a common articulated lorry: two axles of the tractor and the bogie.
fn axles() -> Vec<Limit> {
    // Distances from the front wall in millimetres, weights in kilograms.
    let (pin, bogie, wheelbase, fifth_wheel) = (1_600.0, 9_300.0, 3_800.0, 600.0);
    let span: f64 = bogie - pin;
    let (per_kg, per_moment) = (bogie / span, -1.0 / span);
    let front = fifth_wheel / wheelbase;
    vec![
        Limit { base: 5_300.0, per_kg: per_kg * front, per_moment: per_moment * front, max: 8_000.0 },
        Limit { base: 4_300.0, per_kg: per_kg * (1.0 - front), per_moment: per_moment * (1.0 - front), max: 11_500.0 },
        Limit { base: 4_900.0, per_kg: -pin / span, per_moment: 1.0 / span, max: 24_000.0 },
    ]
}

/// One problem being solved.
pub struct Run {
    solver: Solver,
    hold: f64,
}

impl Run {
    pub fn new(input: EngineInput) -> Self {
        let hold = input.size.iter().map(|&d| d as f64).product();
        Self { solver: Solver::new(input, Params::default()), hold }
    }

    pub fn blocks(&self) -> usize {
        self.solver.block_count()
    }

    /// Searches until this many rollouts are done and returns how many there were.
    pub fn roll(&mut self, rollouts: u64) -> u64 {
        self.solver.step(|r| r >= rollouts);
        self.solver.rollouts()
    }

    /// Share of the hold that is filled, in percent.
    pub fn fill(&self) -> f64 {
        100.0 * self.solver.best().volume() as f64 / self.hold
    }

    /// A number that stands for the best plan: its value and the place of every box.
    pub fn plan_code(&self) -> u32 {
        let best = self.solver.best();
        let boxes = best.placements.iter().flat_map(|p| [[p.item as i32, 0, 0], p.pos, p.dim]);
        let value = self.solver.best_value().to_bits();
        let code = [value].into_iter().chain(boxes.flatten().map(|v| v as u64));
        code.fold(0x811c_9dc5, |h, v| {
            // FNV-1a over both halves.
            [v as u32, (v >> 32) as u32].iter().fold(h, |h: u32, x| (h ^ x).wrapping_mul(0x0100_0193))
        })
    }
}

/// Plain functions for the script `speed.mjs`.
#[cfg(target_arch = "wasm32")]
mod exports {
    use super::{GENERATED, Run, problem};
    use std::cell::RefCell;

    thread_local! {
        static FILE: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
        static RUN: RefCell<Option<Run>> = const { RefCell::new(None) };
        static NEXT: RefCell<Option<loadplan_core::engine::EngineInput>> = const { RefCell::new(None) };
    }

    /// Makes room for a problem file. The caller writes it to the returned address.
    #[unsafe(no_mangle)]
    pub extern "C" fn file_buffer(bytes: usize) -> *mut u8 {
        FILE.with_borrow_mut(|f| {
            f.clear();
            f.resize(bytes, 0);
            f.as_mut_ptr()
        })
    }

    /// Picks a problem: from the file, or of the generated set with this number counted
    /// from one. Returns 0 when there is none.
    #[unsafe(no_mangle)]
    pub extern "C" fn pick(generated: u32, index: u32, full: u32) -> u32 {
        let set = generated.checked_sub(1).map_or("", |g| GENERATED[g as usize]);
        let input = FILE.with_borrow(|f| problem(set, &String::from_utf8_lossy(f), index as usize, full != 0));
        let found = input.is_some() as u32;
        NEXT.set(input);
        RUN.set(None);
        found
    }

    /// Prepares the search and returns the number of blocks.
    #[unsafe(no_mangle)]
    pub extern "C" fn set_up() -> u32 {
        let run = NEXT.take().map(Run::new);
        let blocks = run.as_ref().map_or(0, Run::blocks);
        RUN.set(run);
        blocks as u32
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn roll(rollouts: u32) -> u32 {
        RUN.with_borrow_mut(|r| r.as_mut().map_or(0, |r| r.roll(rollouts as u64))) as u32
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn fill() -> f64 {
        RUN.with_borrow(|r| r.as_ref().map_or(0.0, Run::fill))
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn plan_code() -> u32 {
        RUN.with_borrow(|r| r.as_ref().map_or(0, Run::plan_code))
    }
}
