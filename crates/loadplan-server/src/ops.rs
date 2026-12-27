//! What the interface can do: one function per address. It gets the request already read
//! from JSON and gives back what is sent as JSON. It runs away from the network threads, so
//! it may take its time as long as it stops when `job.over()` says so.

use crate::VERSION;
use crate::fault::Fault;
use crate::limits::{self, Limits};
use loadplan_core::advise::{self, Capacity, Carton, Cell, Change, Extra, Room, Share, Sweep, Vacancy};
use loadplan_core::model::{Group, Leftover, Load, Loaded, Plan, Rules, Stats, Vehicle, VehiclePlan};
use loadplan_core::planner::{Invalid, Phase, Planner};
use loadplan_core::secure::looks::Looks;
use loadplan_core::secure::{self, Options, Securing};
use loadplan_core::stats;
use loadplan_core::verify::{self, PlanReport};
use serde::de::IgnoredAny;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed};
use std::time::{Duration, Instant};

pub struct Job<'a> {
    pub limits: &'a Limits,
    /// Threads of one place: planners side by side, or the parts of a question.
    pub threads: u64,
    /// The request as it came. The web app writes things into a load that the engine does
    /// not know.
    pub text: &'a [u8],
    /// The client hung up.
    pub gone: &'a AtomicBool,
    /// The server is told to stop.
    pub stopping: &'a AtomicBool,
}

impl Job<'_> {
    pub fn over(&self) -> bool {
        self.gone.load(Relaxed) || self.stopping.load(Relaxed)
    }
}

/// Works on the parts of a question with all threads of a place. Nothing interrupts a part,
/// so each has to be short; and there is an answer to all of them or none.
fn parts<T: Send>(job: &Job, n: usize, advice: &str, work: impl Fn(usize) -> T + Sync) -> Result<Vec<T>, Fault> {
    let last = Instant::now() + Duration::from_secs_f64(job.limits.seconds);
    let next = AtomicUsize::new(0);
    let some = || {
        let mut done = Vec::new();
        loop {
            let i = next.fetch_add(1, Relaxed);
            if i >= n {
                return Some(done);
            }
            if job.over() || Instant::now() >= last {
                return None;
            }
            done.push((i, work(i)));
        }
    };
    let ends: Vec<_> = std::thread::scope(|s| {
        let runs: Vec<_> = (0..job.threads.min(n as u64)).map(|_| s.spawn(some)).collect();
        runs.into_iter().map(|r| r.join()).collect()
    });
    let mut all = Vec::with_capacity(n);
    for end in ends {
        match end {
            Ok(Some(done)) => all.extend(done),
            Ok(None) if job.stopping.load(Relaxed) => return Err(Fault::leaving()),
            Ok(None) => return Err(Fault::unfinished(advice)),
            Err(_) => return Err(Fault::internal()),
        }
    }
    all.sort_unstable_by_key(|part| part.0);
    Ok(all.into_iter().map(|part| part.1).collect())
}

// ------------------------------------------------------------------ plan

#[derive(Deserialize)]
pub struct PlanAsk {
    load: Load,
    /// Vehicles that are loaded already, completely or in part: the first ones of the plan.
    #[serde(default)]
    loaded: Vec<Loaded>,
    /// How long to search once there is a plan.
    #[serde(default = "usual")]
    seconds: f64,
}

fn usual() -> f64 {
    5.0
}

#[derive(Serialize)]
pub struct Planned {
    plan: Plan,
    search: Search,
    engine: &'static str,
}

#[derive(Serialize)]
struct Search {
    seconds: f64,
    /// Every planner ran out of ideas before the time was up.
    finished: bool,
    rollouts: u64,
    threads: u64,
}

/// How often a planner tells the others that it has a plan.
const SLICE: Duration = Duration::from_millis(50);

struct Found {
    score: [f64; 4],
    plan: Plan,
    done: bool,
    rollouts: u64,
}

/// Runs differently tuned planners side by side and answers with the best plan.
pub fn plan(job: &Job, ask: PlanAsk) -> Result<Planned, Fault> {
    if ask.seconds.is_nan() || ask.seconds <= 0.0 {
        return Err(Fault::input("seconds", "must be greater than 0"));
    }
    limits::plan(&ask.load, &ask.loaded, job.limits)?;
    let begun = Instant::now();
    let (end, last) =
        (begun + Duration::from_secs_f64(ask.seconds.min(job.limits.seconds)), begun + Duration::from_secs_f64(job.limits.seconds));
    // The time asked for is over when it is up and there is a plan. A large load may need
    // longer for its first one; then the limit of the server counts.
    let any = AtomicBool::new(false);
    let over = || {
        let now = Instant::now();
        now >= last || now >= end && any.load(Relaxed) || job.over()
    };
    let planner = |seed| Planner::with_loaded(ask.load.clone(), ask.loaded.clone(), seed).map_err(refused);
    let planners = (0..job.threads).map(planner).collect::<Result<Vec<_>, _>>()?;
    let search = |mut planner: Planner| -> Option<Found> {
        loop {
            let slice = Instant::now() + SLICE;
            let step = planner.step(|| Instant::now() >= slice || over());
            any.fetch_or(planner.plan().is_some(), Relaxed);
            let done = step.phase == Phase::Done;
            if done || over() {
                return Some(Found { score: planner.score()?, plan: planner.plan()?.clone(), done, rollouts: step.rollouts });
            }
        }
    };
    // A planner that fails takes nothing but its own thread down.
    let found: Vec<Found> = std::thread::scope(|s| {
        let runs: Vec<_> = planners.into_iter().map(|p| s.spawn(move || search(p))).collect();
        let ends: Vec<_> = runs.into_iter().map(|r| r.join()).collect();
        if ends.iter().all(Result::is_err) {
            Err(Fault::internal())
        } else {
            Ok(ends.into_iter().filter_map(|e| e.ok().flatten()).collect())
        }
    })?;
    let (rollouts, finished) = (found.iter().map(|f| f.rollouts).sum(), found.iter().all(|f| f.done));
    let Some(best) = found.into_iter().min_by(|a, b| a.score.partial_cmp(&b.score).unwrap_or(Ordering::Equal)) else {
        return Err(if job.stopping.load(Relaxed) { Fault::leaving() } else { Fault::unfinished("Split the load.") });
    };
    let seconds = (begun.elapsed().as_secs_f64() * 1000.0).round() / 1000.0;
    Ok(Planned { plan: best.plan, search: Search { seconds, finished, rollouts, threads: job.threads }, engine: VERSION })
}

/// What the engine does not take although it is within the limits of the server.
fn refused(e: Invalid) -> Fault {
    let (path, what) = match e {
        Invalid::NoItems | Invalid::TooMany => ("load.items".into(), "goods"),
        Invalid::NoVehicles => ("load.fleet".into(), "fleet"),
        Invalid::Item(i) => (format!("load.items[{i}]"), "size, weight or quantity"),
        Invalid::Vehicle(i) => (format!("load.fleet[{i}].vehicle"), "size, payload or axles"),
        Invalid::Loaded(i) => (format!("loaded[{i}]"), "blocks"),
        Invalid::Gap => ("load.rules.gap".into(), "gap"),
    };
    Fault::input(path, format!("the engine cannot work with this: {what}"))
}

// ------------------------------------------------------------------ a finished plan

#[derive(Deserialize)]
pub struct CheckAsk {
    load: Load,
    plan: Candidate,
}

#[derive(Deserialize)]
struct Candidate {
    vehicles: Vec<Carried>,
    #[serde(default)]
    left: Vec<Leftover>,
}

#[derive(Deserialize)]
struct Carried {
    fleet: u32,
    groups: Vec<Group>,
    /// Figures to compare with the goods. Without them there is nothing to compare.
    #[serde(default)]
    stats: Option<Stats>,
}

#[derive(Serialize)]
pub struct Checked {
    /// No errors. Warnings and notes are allowed.
    ok: bool,
    #[serde(flatten)]
    report: PlanReport,
    engine: &'static str,
}

/// Judges a plan without trusting whoever made it, this server included.
pub fn check(job: &Job, CheckAsk { load, plan }: CheckAsk) -> Result<Checked, Fault> {
    limits::finished(&load, plan.vehicles.iter().map(|v| (v.fleet, &v.groups[..])), &plan.left, job.limits)?;
    let vehicles = plan.vehicles.into_iter().map(|Carried { fleet, groups, stats }| {
        let mut v = VehiclePlan { fleet, groups, stats: Stats::default() };
        v.stats = stats.unwrap_or_else(|| verify::measure(&load, &v));
        v
    });
    let report = verify::check_plan(&load, &Plan { vehicles: vehicles.collect(), left: plan.left });
    Ok(Checked { ok: report.is_ok(), report, engine: VERSION })
}

// ------------------------------------------------------------------ one loaded vehicle

/// A vehicle of a plan, as `plan` returned it or changed since. Its old figures are ignored.
#[derive(Deserialize)]
pub struct VehicleAsk {
    load: Load,
    vehicle: Arrangement,
}

#[derive(Deserialize)]
struct Arrangement {
    fleet: u32,
    groups: Vec<Group>,
}

impl From<Arrangement> for VehiclePlan {
    fn from(a: Arrangement) -> Self {
        Self { fleet: a.fleet, groups: a.groups, stats: Stats::default() }
    }
}

/// Weight, room, centre of gravity and axle loads, and everything the checker finds.
pub fn figures(job: &Job, VehicleAsk { load, vehicle }: VehicleAsk) -> Result<Stats, Fault> {
    limits::vehicle_of(&load, vehicle.fleet, &vehicle.groups, job.limits)?;
    let v = VehiclePlan::from(vehicle);
    let figures = stats::of(&load.items, &load.fleet[v.fleet as usize].vehicle, &v.groups, load.rules.gap.max(0));
    Ok(Stats { issues: verify::check(&load, &v), ..figures })
}

/// The same blocks in an order in which they can be loaded, with their figures.
pub fn arrange(job: &Job, VehicleAsk { load, vehicle }: VehicleAsk) -> Result<VehiclePlan, Fault> {
    limits::vehicle_of(&load, vehicle.fleet, &vehicle.groups, job.limits)?;
    let mut v = advise::with_extras(&load, &vehicle.into(), &[]);
    v.stats.issues = verify::check(&load, &v);
    Ok(v)
}

#[derive(Serialize)]
pub struct Filled {
    /// Most pieces of each kind that fit in addition, one kind at a time.
    kinds: Vec<Extra>,
    /// The largest volume of all kinds together.
    mixed: Vec<Extra>,
    engine: &'static str,
}

/// Tries of the packing engine per kind of goods, as many as in the web app.
const TRIES: u64 = 300;

/// What still fits. Nothing that is loaded moves.
pub fn fill_up(job: &Job, VehicleAsk { load, vehicle }: VehicleAsk) -> Result<Filled, Fault> {
    limits::filling(&load, vehicle.fleet, &vehicle.groups, job.limits)?;
    let vacancy = Vacancy::new(&load, &vehicle.into());
    let mut kinds = parts(job, load.items.len(), "Send fewer kinds of goods.", |i| vacancy.of_kind(i as u32, TRIES))?;
    kinds.retain(|e| e.qty > 0);
    let mixed = if kinds.is_empty() { vec![] } else { vacancy.mixed(&kinds, TRIES) };
    Ok(Filled { kinds, mixed, engine: VERSION })
}

#[derive(Deserialize)]
pub struct SecureAsk {
    load: Load,
    vehicle: Arrangement,
    #[serde(default)]
    options: Options,
}

/// What a request for securing says besides: whether it names a floor, and vehicles whose
/// looks tell theirs.
#[derive(Deserialize)]
struct Said {
    load: Looks,
    #[serde(default)]
    options: Named,
}

#[derive(Default, Deserialize)]
struct Named {
    floor: Option<IgnoredAny>,
}

/// What the walls hold, how many straps the rest needs and where, as loaded and after every stop.
pub fn secure(job: &Job, SecureAsk { load, vehicle, mut options }: SecureAsk) -> Result<Securing, Fault> {
    limits::vehicle_of(&load, vehicle.fleet, &vehicle.groups, job.limits)?;
    limits::securing(&options, vehicle.groups.len(), load.stops.len())?;
    let said: Said = serde_json::from_slice(job.text).map_err(|e| Fault::input("load.fleet", e.to_string()))?;
    if said.options.floor.is_none() {
        options.floor = said.load.floor(vehicle.fleet);
    }
    options.frame &= !said.load.closed(vehicle.fleet);
    secure::secure(&load, &vehicle.into(), &options).ok_or_else(Fault::internal)
}

// ------------------------------------------------------------------ cartons

/// A carton and the vehicle it goes into.
#[derive(Deserialize)]
pub struct CartonAsk {
    vehicle: Vehicle,
    #[serde(default)]
    rules: Rules,
    carton: Carton,
    /// Other sizes to look at.
    #[serde(default)]
    sweep: Sweep,
    /// Most changes to name.
    #[serde(default = "few")]
    top: usize,
}

fn few() -> usize {
    6
}

impl CartonAsk {
    fn room(&self) -> Result<Room, Fault> {
        limits::carton(&self.vehicle, &self.rules, &self.carton, &self.sweep)?;
        Ok(Room::of(&self.vehicle, &self.rules))
    }
}

/// How many cartons of one kind fill the vehicle, and how they lie.
pub fn capacity(_: &Job, ask: CartonAsk) -> Result<Capacity, Fault> {
    Ok(advise::capacity_in(&ask.room()?, &ask.carton))
}

#[derive(Serialize)]
pub struct CartonMap {
    side: usize,
    cells: Vec<Cell>,
    engine: &'static str,
}

const FEWER: &str = "Look at fewer sizes: a smaller range or a larger step.";

/// Cartons per vehicle for every combination of a new length and a new width.
pub fn carton_map(job: &Job, ask: CartonAsk) -> Result<CartonMap, Fault> {
    const SOME: usize = 8;
    let (room, sweep) = (ask.room()?, &ask.sweep);
    let some = |i| advise::carton_map(&room, &ask.carton, sweep, i * SOME..(i + 1) * SOME);
    let cells = parts(job, sweep.cells().div_ceil(SOME), FEWER, some)?.concat();
    Ok(CartonMap { side: sweep.side(), cells, engine: VERSION })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Changes {
    /// Cartons of the present size per vehicle.
    count: u32,
    limited_by_weight: bool,
    changes: Vec<Change>,
    engine: &'static str,
}

/// Shares the work is cut into. The list depends on their number, which is the same in the
/// web app, so that both give the same advice.
const SHARES: usize = 24;

/// The changes of the carton that bring most. Where the weight sets the limit none does.
pub fn best_changes(job: &Job, ask: CartonAsk) -> Result<Changes, Fault> {
    let (room, top) = (ask.room()?, ask.top);
    limits::top(top)?;
    let Capacity { count, limited_by_weight, .. } = advise::capacity_in(&room, &ask.carton);
    let shares = if count == 0 || limited_by_weight { 0 } else { SHARES };
    let found =
        parts(job, shares, FEWER, |index| advise::best_changes(&room, &ask.carton, &ask.sweep, 2 * top, Share { index, of: SHARES }))?;
    Ok(Changes { count, limited_by_weight, changes: advise::merge_changes(found.concat(), top), engine: VERSION })
}
