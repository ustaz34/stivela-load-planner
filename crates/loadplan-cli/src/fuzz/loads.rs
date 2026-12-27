//! Random loads of all shapes, from sensible to silly, and vehicles started by hand.

use loadplan_core::geom::Cuboid;
use loadplan_core::model::*;
use loadplan_core::planner::Planner;
use std::panic::{AssertUnwindSafe, catch_unwind};

/// SplitMix64. Small, fast, and the same on every machine.
pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64, case: u64) -> Self {
        let mut r = Self(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ case.wrapping_mul(0xD1B5_4A32_D192_ED03));
        r.next();
        r
    }

    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// A whole number from `lo` to `hi`, both included.
    pub fn int(&mut self, lo: i32, hi: i32) -> i32 {
        lo + (self.next() % (hi as i64 - lo as i64 + 1).max(1) as u64) as i32
    }

    pub fn chance(&mut self, percent: i32) -> bool {
        self.int(1, 100) <= percent
    }

    pub fn pick<T: Copy>(&mut self, from: &[T]) -> T {
        from[self.int(0, from.len() as i32 - 1) as usize]
    }

    /// Weight that is as often light as heavy.
    fn weight(&mut self, most: f64) -> f64 {
        let part = self.int(1, 1000) as f64 / 1000.0;
        (most * part.powi(3) * 100.0).round() / 100.0
    }
}

/// What the load is meant to look like.
#[derive(Clone, Copy, Debug)]
enum Shape {
    /// A hold of a few millimetres, where every rounding shows.
    Tiny,
    /// One piece as large as the hold, or nearly.
    Huge,
    /// Thousands of small boxes.
    Many,
    /// A dozen kinds of cartons in a truck.
    Mixed,
    /// Heavy pallets, some of which stay on the floor.
    Pallets,
    /// Parcels in a van with narrow doors and wheel arches.
    Van,
    /// Containers with doors.
    Container,
    /// Everything of its own kind.
    Single,
    /// Input nobody should send, but somebody will.
    Silly,
}

pub fn random(r: &mut Rng) -> Load {
    use Shape::*;
    // Thousands of pieces take seconds each, so they come up once in a hundred.
    let many = if r.chance(20) { Many } else { Mixed };
    let shape = r.pick(&[
        Tiny, Tiny, Tiny, Tiny, Tiny, Huge, Mixed, Mixed, Pallets, Pallets, Pallets, Van, Van, Van, Container, Container, Single, Single,
        Silly, many,
    ]);
    // Most loads are small: they take a hundredth of the time and break the same things.
    let ample = r.chance(8);
    let stops = if r.chance(55) { 1 } else { r.int(2, 5) };
    let first = vehicle(r, shape);
    let mut fleet = vec![entry(r, first)];
    while fleet.len() < 3 && r.chance(25) {
        let other = r.pick(&[shape, Mixed, Van, Container]);
        let v = vehicle(r, if matches!(shape, Tiny) { Tiny } else { other });
        fleet.push(entry(r, v));
    }
    let kinds = match shape {
        Huge => r.int(1, 3),
        Many => r.int(1, 2),
        Single => r.int(4, 20),
        _ if ample => r.int(4, 15),
        _ => r.int(1, 5),
    };
    let inner = fleet[0].vehicle.inner;
    let mut items: Vec<Item> = (0..kinds).map(|k| item(r, shape, inner, k == 0)).collect();
    for it in &mut items {
        if !ample && !matches!(shape, Many | Silly) {
            it.qty = it.qty.div_ceil(5);
        }
        it.stop = r.int(0, stops - 1) as u32;
        if r.chance(45) {
            it.top_load = Some((it.weight * r.int(0, 60) as f64 / 10.0 * 100.0).round() / 100.0);
        }
        it.floor_only = r.chance(if matches!(shape, Pallets) { 30 } else { 6 });
        it.turn = r.pick(&[Turn::Any, Turn::Any, Turn::Upright, Turn::Upright, Turn::Fixed]);
    }
    let mut load = Load {
        name: format!("{shape:?}"),
        items,
        stops: if stops == 1 && r.chance(50) { vec![] } else { (0..stops).map(|i| Stop { name: format!("stop {i}") }).collect() },
        fleet,
        rules: Rules {
            gap: if r.chance(60) {
                0
            } else if matches!(shape, Tiny) {
                r.int(1, 3)
            } else {
                r.pick(&[1, 5, 10, 20, 50])
            },
            keep_order: r.chance(85),
            use_axles: r.chance(80),
            support: if r.chance(50) { 1.0 } else { r.pick(&[0.5, 0.6, 0.75, 0.9]) },
            level: if r.chance(50) { 0 } else { r.pick(&[1, 4, 10, 30]) },
        },
    };
    if matches!(shape, Silly) {
        spoil(r, &mut load);
    }
    load
}

fn entry(r: &mut Rng, vehicle: Vehicle) -> FleetEntry {
    let count = if r.chance(35) { None } else { Some(r.int(1, 3) as u32) };
    FleetEntry { vehicle, count, cost: if r.chance(40) { 0.0 } else { r.int(1, 30) as f64 * 100.0 } }
}

fn vehicle(r: &mut Rng, shape: Shape) -> Vehicle {
    let round = |v: i32| v / 10 * 10;
    let (kind, inner, payload) = match shape {
        // Not a container: with whole millimetres its centre of gravity could not be met.
        Shape::Tiny => (r.pick(&[VehicleKind::Van, VehicleKind::Rigid]), [r.int(1, 40), r.int(1, 25), r.int(1, 25)], 1_000.0),
        Shape::Van => (VehicleKind::Van, [r.int(1_800, 4_300), r.int(1_400, 1_900), r.int(1_200, 2_100)], r.int(400, 1_500) as f64),
        Shape::Container => {
            let inner = r.pick(&[[5_898, 2_352, 2_393], [12_032, 2_352, 2_393], [12_032, 2_352, 2_698], [13_556, 2_352, 2_698]]);
            (VehicleKind::Container, inner, 26_500.0)
        }
        Shape::Silly => {
            let far = |r: &mut Rng| r.pick(&[1, 2, 500, 9_999, 131_071, 999_999]);
            (VehicleKind::Rigid, [far(r), far(r), far(r)], r.pick(&[0.001, 1.0, 1e6, 1e300]))
        }
        Shape::Huge | Shape::Single if r.chance(50) => (
            VehicleKind::Rigid,
            [round(r.int(3_000, 8_000)), round(r.int(1_800, 2_480)), round(r.int(1_800, 2_600))],
            r.int(1_000, 12_000) as f64,
        ),
        _ => (VehicleKind::Semi, [13_600, 2_480, r.pick(&[2_600, 2_700, 3_000])], 25_000.0),
    };
    let mut v = Vehicle {
        id: "v".into(),
        name: format!("{kind:?} {}x{}x{}", inner[0], inner[1], inner[2]),
        kind,
        inner,
        door: None,
        payload,
        tare: 0.0,
        blocked: vec![],
        axles: Axles::None,
        body: Body::default(),
    };
    if r.chance(match shape {
        Shape::Container | Shape::Van => 80,
        _ => 10,
    }) {
        v.door = Some([inner[1] - inner[1] * r.int(0, 20) / 100, inner[2] - inner[2] * r.int(0, 15) / 100]);
    }
    if matches!(shape, Shape::Van) && r.chance(70) {
        // Wheel arches on both sides.
        let (x, l, w, h) = (r.int(0, inner[0] / 2), r.int(500, 900), r.int(100, 250), r.int(150, 350));
        v.blocked = vec![[x, 0, 0, l, w, h], [x, inner[1] - w, 0, l, w, h]];
    }
    while v.blocked.len() < 6 && r.chance(12) {
        let part = |r: &mut Rng, d: i32| (r.int(0, d - 1), r.int(1, d));
        let ((x, l), (y, w), (z, h)) = (part(r, inner[0]), part(r, inner[1]), part(r, inner[2]));
        v.blocked.push([x, y, if r.chance(60) { 0 } else { z }, l / 3 + 1, w / 3 + 1, h / 3 + 1]);
    }
    if r.chance(match shape {
        Shape::Pallets => 85,
        Shape::Tiny | Shape::Silly => 5,
        _ => 35,
    }) {
        v.axles = axles(r, &v);
    }
    v
}

fn axles(r: &mut Rng, v: &Vehicle) -> Axles {
    let l = v.inner[0] as f64;
    match v.kind {
        VehicleKind::Semi | VehicleKind::Container => Axles::Semi {
            kingpin: (l * 0.118).round(),
            group: (l * r.int(62, 74) as f64 / 100.0).round(),
            wheelbase: 3_800.0,
            fifth: r.pick(&[0.0, 300.0, 600.0]),
            tare_steer: 5_300.0,
            tare_drive: 4_300.0,
            tare_group: 4_900.0,
            max_steer: 8_000.0,
            max_drive: 11_500.0,
            max_group: r.pick(&[18_000.0, 24_000.0]),
            tare_kingpin: r.pick(&[0.0, 1_800.0]),
            max_kingpin: if r.chance(30) { Some(12_000.0) } else { None },
            max_gross: r.pick(&[26_000.0, 40_000.0, 40_000.0]),
            group_axles: 3,
            drive_axles: 1,
            least_drive: r.pick(&[0.0, 0.25]),
        },
        _ => {
            let (front, rear) = (v.payload * 0.35, v.payload * 0.45);
            Axles::Rigid {
                front: -(l * 0.15).round(),
                rear: (l * r.int(55, 75) as f64 / 100.0).round(),
                tare_front: front,
                tare_rear: rear,
                max_front: (front + v.payload * 0.45).round(),
                max_rear: (rear + v.payload * 0.8).round(),
                max_gross: (front + rear + v.payload * r.int(70, 100) as f64 / 100.0).round(),
                front_axles: 1,
                rear_axles: 1,
                least_drive: r.pick(&[0.0, 0.25]),
            }
        }
    }
}

fn item(r: &mut Rng, shape: Shape, inner: [i32; 3], first: bool) -> Item {
    let tens = |r: &mut Rng, lo: i32, hi: i32| r.int(lo / 10, hi / 10) * 10;
    let (size, weight, qty) = match shape {
        Shape::Tiny => ([r.int(1, 12), r.int(1, 12), r.int(1, 12)], r.weight(50.0), r.int(1, 60)),
        Shape::Huge if first => {
            // Exactly the hold, a little less, or a little too much.
            let near = |r: &mut Rng, d: i32| (d - r.pick(&[0, 0, 1, 50, 400, -1])).max(1);
            ([near(r, inner[0]), near(r, inner[1]), near(r, inner[2])], r.weight(20_000.0), r.int(1, 2))
        }
        Shape::Many => ([tens(r, 100, 400), tens(r, 100, 300), tens(r, 100, 300)], r.weight(15.0), r.int(300, 3_000)),
        Shape::Pallets => {
            let foot = r.pick(&[[1200, 800], [1200, 1000], [800, 600], [1140, 1140]]);
            ([foot[0], foot[1], tens(r, 300, 1_800)], r.weight(1_500.0), r.int(1, 30))
        }
        Shape::Van => ([r.int(100, 700), r.int(80, 500), r.int(50, 500)], r.weight(35.0), r.int(1, 40)),
        Shape::Single => ([r.int(100, 1_500), r.int(100, 1_200), r.int(50, 1_200)], r.weight(400.0), r.int(1, 2)),
        Shape::Silly => {
            let d = |r: &mut Rng, k: usize| r.pick(&[1, 2, 7, inner[k], inner[k] / 2 + 1, inner[k] / 3, 999_999]).max(1);
            ([d(r, 0), d(r, 1), d(r, 2)], r.pick(&[0.0, 1e-9, 1.0, 1e9]), r.pick(&[1, 2, 500, 60_000]))
        }
        _ => ([tens(r, 200, 1_200), tens(r, 200, 800), tens(r, 100, 800)], r.weight(60.0), r.int(1, 80)),
    };
    Item {
        id: String::new(),
        name: format!("{}x{}x{}", size[0], size[1], size[2]),
        size,
        weight,
        qty: qty as u32,
        turn: Turn::Any,
        top_load: None,
        floor_only: false,
        stop: 0,
        kind: r.pick(&[Kind::Carton, Kind::Pallet, Kind::Crate, Kind::Drum]),
    }
}

/// Puts one or two values where they do not belong.
fn spoil(r: &mut Rng, load: &mut Load) {
    for _ in 0..r.int(0, 2) {
        let v = &mut load.fleet[0].vehicle;
        let it = &mut load.items[0];
        match r.int(0, 15) {
            0 => load.rules.gap = r.pick(&[-5, 100_000, 999_999, i32::MAX]),
            1 => it.size[r.int(0, 2) as usize] = r.pick(&[0, -1, i32::MAX]),
            2 => it.weight = r.pick(&[-1.0, f64::NAN, f64::INFINITY, 1e300]),
            3 => it.qty = r.pick(&[0, 60_000, 60_001, u32::MAX]),
            4 => it.stop = r.pick(&[7, 300, u32::MAX]),
            5 => it.top_load = r.pick(&[Some(0.0), Some(-1.0), Some(f64::NAN), Some(1e300)]),
            6 => v.inner[r.int(0, 2) as usize] = r.pick(&[0, -7, i32::MAX]),
            7 => v.payload = r.pick(&[0.0, -1.0, f64::NAN, f64::INFINITY]),
            8 => v.blocked.push([r.pick(&[-50, 0, i32::MAX]), 0, 0, r.pick(&[-10, 0, i32::MAX]), 40, 40]),
            9 => v.door = r.pick(&[Some([0, 0]), Some([-1, 5]), Some([i32::MAX, i32::MAX])]),
            10 => load.fleet[0].count = Some(0),
            11 => load.fleet[0].cost = r.pick(&[-100.0, f64::NAN, f64::INFINITY]),
            12 => load.stops = (0..r.pick(&[255, 256, 300])).map(|i| Stop { name: i.to_string() }).collect(),
            13 => {
                let at = r.pick(&[0.0, f64::NAN, 1e12]);
                v.axles = Axles::Rigid {
                    front: at,
                    rear: at,
                    tare_front: 0.0,
                    tare_rear: 0.0,
                    max_front: 10.0,
                    max_rear: r.pick(&[10.0, -1.0, f64::NAN]),
                    max_gross: 20.0,
                    front_axles: r.pick(&[0, 1, u32::MAX]),
                    rear_axles: 1,
                    least_drive: r.pick(&[0.0, 0.25, f64::NAN]),
                };
            }
            14 => load.items.clear(),
            _ => load.fleet.truncate(r.int(0, 1) as usize),
        }
        if load.items.is_empty() || load.fleet.is_empty() {
            break;
        }
    }
    if load.stops.len() > 200 {
        // Something to unload at every one of them.
        let n = load.stops.len() as u32;
        let one = load.items.first().cloned();
        if let Some(one) = one {
            load.items = (0..n).map(|stop| Item { stop, qty: 1, size: [10, 10, 10], weight: 1.0, top_load: None, ..one.clone() }).collect();
        }
    }
}

// ------------------------------------------------------------------ loaded by hand

/// Vehicles that somebody has started by hand; none in most cases. Half of the others come
/// from a plan and were changed a little, as on the screen. The rest holds blocks in random
/// places, as after a change of goods or vehicles.
pub fn by_hand(r: &mut Rng, load: &Load) -> Vec<Loaded> {
    if load.items.is_empty() || load.fleet.is_empty() || r.chance(55) {
        return vec![];
    }
    let mut out = if r.chance(50) { from_plan(r, load) } else { vec![] };
    if out.is_empty() {
        let mut left: Vec<u32> = load.items.iter().map(|i| i.qty.min(60_000)).collect();
        out = (0..r.int(1, 3)).map(|_| scattered(r, load, &mut left)).collect();
    }
    if r.chance(15) {
        let fleet = r.int(0, load.fleet.len() as i32 - 1) as u32;
        out.insert(r.int(0, out.len() as i32) as usize, Loaded { fleet, groups: vec![] });
    }
    if r.chance(5) {
        muddle(r, &mut out);
    }
    out
}

/// The first vehicles of a quick plan, with blocks taken out or dragged somewhere else.
fn from_plan(r: &mut Rng, load: &Load) -> Vec<Loaded> {
    // What makes the planner panic is found without this.
    let quick = || {
        let mut p = Planner::new(load.clone(), 0).ok()?;
        let mut rounds = 0;
        while p.plan().is_none() && rounds < 50 {
            let mut n = 0;
            p.step(|| {
                n += 1;
                n > 40
            });
            rounds += 1;
        }
        p.plan().cloned()
    };
    let Ok(Some(plan)) = catch_unwind(AssertUnwindSafe(quick)) else { return vec![] };
    let most = r.int(1, 3) as usize;
    let mut out: Vec<Loaded> = plan.vehicles.into_iter().take(most).map(|v| Loaded { fleet: v.fleet, groups: v.groups }).collect();
    for v in &mut out {
        match r.int(0, 4) {
            // Everything stays.
            0 => {}
            // The vehicle is half full.
            1 => v.groups.truncate(r.int(0, v.groups.len() as i32) as usize),
            // Blocks are missing here and there, also under others.
            2 => v.groups.retain(|_| r.chance(60)),
            // Single pieces are.
            3 => {
                for g in &mut v.groups {
                    let axis = r.int(0, 2) as usize;
                    g.n[axis] = r.int(1, g.n[axis].min(1_000) as i32) as u32;
                }
            }
            _ => {
                for _ in 0..r.int(1, 3) {
                    drag(r, load, v);
                }
            }
        }
    }
    out
}

/// Moves one block along the hold or across it, and mostly lets it down there.
fn drag(r: &mut Rng, load: &Load, v: &mut Loaded) {
    if v.groups.is_empty() {
        return;
    }
    let mut g = v.groups.swap_remove(r.int(0, v.groups.len() as i32 - 1) as usize);
    let inner = load.fleet[v.fleet as usize].vehicle.inner;
    let axis = r.int(0, 1) as usize;
    let by = r.pick(&[1, 7, 40, 300, 2_000, inner[axis] / 2]) * r.pick(&[-1, 1]);
    g.pos[axis] = g.pos[axis].saturating_add(by).max(0);
    if r.chance(85) {
        g.pos[2] = top_under(&v.groups, &g);
    }
    v.groups.push(g);
}

/// Height at which a block comes to rest that is let down from above.
fn top_under(there: &[Group], g: &Group) -> i32 {
    let c = Cuboid::at(g.pos, g.dim());
    there.iter().map(|o| Cuboid::at(o.pos, o.dim())).filter(|o| o.footprint_overlap(&c) > 0).map(|o| o.b[2]).max().unwrap_or(0)
}

/// A few blocks anywhere in a vehicle, some of them in the air or half outside.
fn scattered(r: &mut Rng, load: &Load, left: &mut [u32]) -> Loaded {
    let fleet = r.int(0, load.fleet.len() as i32 - 1) as u32;
    let inner = load.fleet[fleet as usize].vehicle.inner;
    let gap = load.rules.gap.clamp(0, 1_000);
    let mut v = Loaded { fleet, groups: vec![] };
    for _ in 0..r.int(0, 8) {
        let item = r.int(0, load.items.len() as i32 - 1) as usize;
        let ways = load.items[item].orientations();
        if ways.is_empty() || ways[0].iter().any(|d| !(1..1_000_000).contains(d)) {
            continue;
        }
        let o = r.pick(&ways);
        let mut n = [r.int(1, 3), r.int(1, 3), r.int(1, 3)];
        if (n[0] * n[1] * n[2]) as u32 > left[item] {
            n = [1; 3];
        }
        let unit = [o[0] + gap, o[1] + gap, o[2]];
        // Nothing that is larger than any hold.
        if left[item] == 0 || (0..3).any(|k| unit[k] as i64 * n[k] as i64 >= 900_000) {
            continue;
        }
        left[item] -= (n[0] * n[1] * n[2]) as u32;
        let mut g = Group { item: item as u32, pos: [0; 3], unit, n: n.map(|n| n as u32) };
        let inside = r.chance(80);
        for (k, &hold) in inner.iter().enumerate() {
            let most = if inside { hold as i64 - g.dim()[k] as i64 } else { hold as i64 + 50 };
            g.pos[k] = r.int(0, most.clamp(0, 90_000) as i32);
        }
        if r.chance(85) {
            g.pos[2] = top_under(&v.groups, &g);
        }
        v.groups.push(g);
    }
    v
}

/// What no app should send.
fn muddle(r: &mut Rng, loaded: &mut Vec<Loaded>) {
    let again = loaded[0].clone();
    let Some(g) = loaded[0].groups.first_mut() else { return };
    match r.int(0, 6) {
        0 => loaded[0].fleet = r.pick(&[7, u32::MAX]),
        1 => g.n[r.int(0, 2) as usize] = r.pick(&[0, 60_000, u32::MAX]),
        2 => g.pos[r.int(0, 2) as usize] = r.pick(&[-1, i32::MIN, 999_999, i32::MAX]),
        3 => g.unit[r.int(0, 2) as usize] = r.pick(&[0, -5, 1, i32::MAX]),
        4 => g.item = r.pick(&[99, u32::MAX]),
        // Lies as it must not.
        5 => g.unit.rotate_left(1),
        _ => loaded.push(again),
    }
}

// ------------------------------------------------------------------ plans from elsewhere

/// Changes a plan the way a saved one may differ from what the load has become, or worse.
pub fn damage(r: &mut Rng, load: &Load, plan: &mut Plan) {
    if plan.vehicles.is_empty() {
        return;
    }
    let i = r.int(0, plan.vehicles.len() as i32 - 1) as usize;
    match r.int(0, 11) {
        0 => plan.vehicles.swap(0, i),
        1 => drop(plan.vehicles.remove(i)),
        2 => plan.vehicles.insert(i, VehiclePlan::default()),
        3 => plan.vehicles[i].fleet = r.pick(&[0, 1, load.fleet.len() as u32, u32::MAX]),
        _ if plan.vehicles[i].groups.is_empty() => {}
        what => damage_goods(r, load, &mut plan.vehicles[i], what),
    }
}

fn damage_goods(r: &mut Rng, load: &Load, v: &mut VehiclePlan, what: i32) {
    let k = r.int(0, v.groups.len() as i32 - 1) as usize;
    let g = &mut v.groups[k];
    let axis = r.int(0, 2) as usize;
    match what {
        4 | 5 => drop(v.groups.remove(k)),
        6 => v.groups.push(v.groups[k]),
        7 => v.groups.reverse(),
        8 => {
            let mut l = Loaded { fleet: v.fleet, groups: std::mem::take(&mut v.groups) };
            drag(r, load, &mut l);
            v.groups = l.groups;
        }
        9 => g.n[axis] = r.pick(&[0, 1, 2, 60_000, u32::MAX]),
        10 => g.item = r.pick(&[0, 1, 99, u32::MAX]),
        _ if r.chance(40) => g.pos[axis] = r.pick(&[-1, 0, i32::MIN, i32::MAX]),
        _ if r.chance(50) => g.unit[axis] = r.pick(&[0, -5, 1, i32::MAX]),
        _ => g.unit.rotate_left(1),
    }
}
