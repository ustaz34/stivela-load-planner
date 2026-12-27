//! What the interface accepts. The engine trusts its input, so everything that comes from
//! outside is measured here first. Every field of the model is named below: when a new one
//! comes, the compiler asks for its limit.

use crate::fault::Fault;
use loadplan_core::advise::{Carton, Sweep};
use loadplan_core::axle;
use loadplan_core::model::{Axles, Body, FleetEntry, Group, Item, Leftover, Load, Loaded, Rules, Vehicle};
use loadplan_core::secure::Options;
use loadplan_core::secure::rules::{PAIRS, WALLS};
use serde::Serialize;
use std::fmt::Display;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Limits {
    /// Longest search in seconds. Longer wishes are cut to this.
    pub seconds: f64,
    /// Rows in the list of goods.
    pub items: usize,
    /// Pieces of all goods together.
    pub pieces: u64,
    /// Vehicles a load may need, going by its volume and weight.
    pub vehicles: u32,
    /// Size of a request in bytes.
    pub body: usize,
}

const STOPS: usize = 100;
const FLEET: usize = 24;
const BLOCKED: usize = 24;
const GROUPS: usize = 20_000;
/// Blocks times stops: securing is calculated anew after every stop, and nothing can interrupt it.
const SECURED: usize = 200_000;
/// Blocks in a vehicle that is filled up. Free room that is cut to pieces by a thousand
/// scattered blocks takes six seconds to search for each kind of goods, and nothing can
/// interrupt that.
const FILLED: usize = 1_000;
/// Sizes of a carton along one side of the map, which has three sides for the best changes.
const SIZES: usize = 41;
/// Pairs of blocks in a finished plan whose rooms overlap. The checks name every pair, so a few thousand blocks on one spot would make an answer of hundreds of
/// megabytes.
const CLASHES: usize = 20_000;
/// Cartons in one vehicle.
const CARTONS: f64 = 1e7;
/// Millimetres; no road vehicle comes near.
const LENGTH: i32 = 100_000;
/// Kilograms.
const WEIGHT: f64 = 1e6;

type Checked = Result<(), Fault>;

fn within<T: PartialOrd + Display>(path: impl FnOnce() -> String, v: T, least: T, most: T) -> Checked {
    // Written so that NaN fails.
    if v >= least && v <= most { Ok(()) } else { Err(Fault::input(path(), format!("must be from {least} to {most}, but is {v}"))) }
}

fn few(path: &str, n: usize, most: usize) -> Checked {
    if n <= most { Ok(()) } else { Err(Fault::limit(path, format!("at most {most} entries are allowed, got {n}"))) }
}

pub fn load(l: &Load, most: &Limits) -> Checked {
    let Load { name: _, items, stops, fleet, rules } = l;
    if items.iter().all(|i| i.qty == 0) {
        return Err(Fault::input("load.items", "there is nothing to load"));
    }
    if fleet.is_empty() {
        return Err(Fault::input("load.fleet", "at least one vehicle is needed"));
    }
    few("load.items", items.len(), most.items)?;
    few("load.stops", stops.len(), STOPS)?;
    few("load.fleet", fleet.len(), FLEET)?;
    self::rules(rules, "load.rules")?;
    let (mut pieces, mut volume, mut kilos) = (0u64, 0.0, 0.0);
    for (i, it) in items.iter().enumerate() {
        let &Item { id: _, name: _, size, weight, qty, turn: _, top_load, floor_only: _, stop, kind: _ } = it;
        let at = |field: &str| format!("load.items[{i}].{field}");
        for (k, d) in size.into_iter().enumerate() {
            within(|| at(&format!("size[{k}]")), d, 1, LENGTH)?;
        }
        within(|| at("weight"), weight, 0.0, WEIGHT)?;
        within(|| at("qty"), qty, 0, 60_000)?;
        within(|| at("stop"), stop, 0, stops.len().saturating_sub(1) as u32)?;
        within(|| at("topLoad"), top_load.unwrap_or(0.0), 0.0, WEIGHT)?;
        pieces += u64::from(qty);
        volume += it.volume_m3() * f64::from(qty);
        kilos += weight * f64::from(qty);
    }
    if pieces > most.pieces {
        return Err(Fault::limit("load.items", format!("at most {} pieces are allowed, got {pieces}", most.pieces)));
    }
    let (mut room, mut payload, mut there) = (0.0f64, 0.0f64, 0.0);
    for (i, FleetEntry { vehicle: v, count, cost }) in fleet.iter().enumerate() {
        let at = |field: &str| format!("load.fleet[{i}].{field}");
        vehicle(v, &at("vehicle"))?;
        within(|| at("cost"), *cost, 0.0, 1e12)?;
        room = room.max(v.volume_m3());
        payload = payload.max(v.payload);
        there += count.map_or(f64::INFINITY, f64::from);
    }
    let need = (volume / room).max(kilos / payload).ceil().min(there);
    if need > f64::from(most.vehicles) {
        return Err(Fault::limit("load", format!("this load needs {need} vehicles or more, at most {} are allowed", most.vehicles)));
    }
    Ok(())
}

fn rules(r: &Rules, path: &str) -> Checked {
    let &Rules { gap, keep_order: _, use_axles: _, support, level } = r;
    within(|| format!("{path}.gap"), gap, 0, 1_000)?;
    within(|| format!("{path}.support"), support, 0.5, 1.0)?;
    within(|| format!("{path}.level"), level, 0, 100)
}

/// What a plan starts from: the load, and vehicles that are loaded already. The planner
/// leaves their blocks alone, so it has to be able to work around them.
pub fn plan(l: &Load, loaded: &[Loaded], most: &Limits) -> Checked {
    load(l, most)?;
    l.fleet.iter().enumerate().try_for_each(|(i, f)| sound(&f.vehicle, &l.rules, &format!("load.fleet[{i}].vehicle")))?;
    few("loaded", loaded.len(), most.vehicles as usize)?;
    let mut left: Vec<u64> = l.items.iter().map(|i| u64::from(i.qty)).collect();
    let mut free: Vec<Option<u32>> = l.fleet.iter().map(|f| f.count).collect();
    let mut clashes = CLASHES;
    for (i, Loaded { fleet, groups: blocks }) in loaded.iter().enumerate() {
        let at = |field: &str| format!("loaded[{i}].{field}");
        kind(*fleet, l, &at("fleet"))?;
        if let Some(n) = &mut free[*fleet as usize] {
            *n = n.checked_sub(1).ok_or_else(|| Fault::input(at("fleet"), "more vehicles of this kind than the fleet has"))?;
        }
        groups(blocks, l.items.len(), &at("groups"), most)?;
        apart(blocks, &mut clashes, &at("groups"))?;
        for (k, g) in blocks.iter().enumerate() {
            let at = |field: &str| at(&format!("groups[{k}].{field}"));
            g.pos.iter().enumerate().try_for_each(|(a, &d)| within(|| at(&format!("pos[{a}]")), d, 0, LENGTH))?;
            let rest = &mut left[g.item as usize];
            *rest = rest.checked_sub(u64::from(g.count())).ok_or_else(|| {
                let item = g.item;
                Fault::input(at("n"), format!("with this block more pieces of goods number {item} are loaded than there are"))
            })?;
        }
    }
    Ok(())
}

/// A finished plan, from wherever it comes.
pub fn finished<'a>(l: &Load, vehicles: impl ExactSizeIterator<Item = (u32, &'a [Group])>, left: &[Leftover], most: &Limits) -> Checked {
    load(l, most)?;
    few("plan.vehicles", vehicles.len(), most.vehicles as usize)?;
    let (mut pieces, mut clashes) = (0, CLASHES);
    for (i, (fleet, blocks)) in vehicles.enumerate() {
        kind(fleet, l, &format!("plan.vehicles[{i}].fleet"))?;
        groups(blocks, l.items.len(), &format!("plan.vehicles[{i}].groups"), most)?;
        apart(blocks, &mut clashes, &format!("plan.vehicles[{i}].groups"))?;
        pieces += blocks.iter().map(|g| u64::from(g.count())).sum::<u64>();
    }
    if pieces > most.pieces {
        return Err(Fault::limit("plan.vehicles", format!("at most {} pieces are allowed, got {pieces}", most.pieces)));
    }
    left.iter().enumerate().try_for_each(|(i, l_)| goods(l_.item, l.items.len(), || format!("plan.left[{i}].item")))
}

fn kind(fleet: u32, l: &Load, path: &str) -> Checked {
    let n = l.fleet.len();
    if (fleet as usize) < n { Ok(()) } else { Err(Fault::input(path, format!("points to vehicle number {fleet}, the load has {n}"))) }
}

fn goods(item: u32, items: usize, path: impl FnOnce() -> String) -> Checked {
    if (item as usize) < items { Ok(()) } else { Err(Fault::input(path(), format!("points to goods number {item}, the load has {items}"))) }
}

/// One loaded vehicle.
pub fn vehicle_of(l: &Load, fleet: u32, blocks: &[Group], most: &Limits) -> Checked {
    load(l, most)?;
    kind(fleet, l, "vehicle.fleet")?;
    groups(blocks, l.items.len(), "vehicle.groups", most)?;
    apart(blocks, &mut { CLASHES }, "vehicle.groups")
}

/// A loaded vehicle that is to take more goods.
pub fn filling(l: &Load, fleet: u32, blocks: &[Group], most: &Limits) -> Checked {
    vehicle_of(l, fleet, blocks, most)?;
    if blocks.len() > FILLED {
        return Err(Fault::limit("vehicle.groups", format!("at most {FILLED} blocks are allowed here, got {}", blocks.len())));
    }
    sound(&l.fleet[fleet as usize].vehicle, &l.rules, &format!("load.fleet[{fleet}].vehicle"))
}

/// A carton, the vehicle it goes into, and other sizes to look at.
pub fn carton(v: &Vehicle, r: &Rules, c: &Carton, s: &Sweep) -> Checked {
    vehicle(v, "vehicle")?;
    rules(r, "rules")?;
    sound(v, r, "vehicle")?;
    let &Carton { size, weight, turn: _, top_load, floor_only: _, pallet: _ } = c;
    for (k, d) in size.into_iter().enumerate() {
        within(|| format!("carton.size[{k}]"), d, 1, LENGTH)?;
    }
    within(|| "carton.weight".into(), weight, 0.0, WEIGHT)?;
    within(|| "carton.topLoad".into(), top_load.unwrap_or(0.0), 0.0, WEIGHT)?;
    if v.volume_m3() * 1e9 / size.iter().map(|&d| f64::from(d)).product::<f64>() > CARTONS {
        return Err(Fault::limit("carton.size", format!("so small that more than {CARTONS:.0} of them would fit")));
    }
    let &Sweep { range, step, height, volume: [least, largest] } = s;
    within(|| "sweep.range".into(), range, 0, 1_000)?;
    within(|| "sweep.step".into(), step, 1, 1_000)?;
    within(|| "sweep.height".into(), height, -1_000, 1_000)?;
    within(|| "sweep.volume[0]".into(), least, -1.0, 10.0)?;
    within(|| "sweep.volume[1]".into(), largest, least, 10.0)?;
    if s.side() > SIZES {
        return Err(Fault::limit(
            "sweep.range",
            format!("makes {} sizes per side, at most {SIZES} are allowed: take larger steps", s.side()),
        ));
    }
    Ok(())
}

/// How many changes of a carton to name.
pub fn top(n: usize) -> Checked {
    within(|| "top".into(), n, 1, 50)
}

/// With an axle over its limit before anything is loaded there is no legal answer.
fn sound(v: &Vehicle, r: &Rules, path: &str) -> Checked {
    if !r.use_axles || axle::is_sound(v) {
        return Ok(());
    }
    Err(Fault::input(format!("{path}.axles"), "the empty vehicle is not below its own limits: compare the values named tare… and max…"))
}

fn vehicle(v: &Vehicle, path: &str) -> Checked {
    let Vehicle { id: _, name: _, kind: _, inner, door, payload, tare, blocked, axles: supports, body } = v;
    let at = |field: &str| format!("{path}.{field}");
    for (k, &d) in inner.iter().enumerate() {
        within(|| at(&format!("inner[{k}]")), d, 1, LENGTH)?;
    }
    for (k, &d) in door.iter().flatten().enumerate() {
        within(|| at(&format!("door[{k}]")), d, 1, LENGTH)?;
    }
    within(|| at("payload"), *payload, 1.0, WEIGHT)?;
    within(|| at("tare"), *tare, 0.0, WEIGHT)?;
    few(&at("blocked"), blocked.len(), BLOCKED)?;
    for (i, b) in blocked.iter().enumerate() {
        for (k, &d) in b.iter().enumerate() {
            within(|| at(&format!("blocked[{i}][{k}]")), d, 0, LENGTH)?;
        }
    }
    let &Body { front, side, rear, mu } = body;
    for (name, f) in [("front", front), ("side", side), ("rear", rear), ("mu", mu)] {
        within(|| at(&format!("body.{name}")), f, 0.0, 10.0)?;
    }
    axles(supports, &at("axles"))
}

/// Supports that stand on the same spot would divide by zero.
fn axles(a: &Axles, path: &str) -> Checked {
    let far = f64::from(LENGTH);
    let at = |field: &str| format!("{path}.{field}");
    let apart = |field: &str, gap: f64| {
        if gap >= 100.0 { Ok(()) } else { Err(Fault::input(at(field), "must be at least 100 mm behind the other support")) }
    };
    let places = |all: &[(&str, f64)]| all.iter().try_for_each(|&(n, v)| within(|| at(n), v, -far, far));
    let weights = |all: &[(&str, f64)]| all.iter().try_for_each(|&(n, v)| within(|| at(n), v, 0.0, WEIGHT));
    let counts = |all: &[(&str, u32)]| all.iter().try_for_each(|&(n, v)| within(|| at(n), v, 1, 9));
    let share = |v: f64| within(|| at("leastDrive"), v, 0.0, 1.0);
    match *a {
        Axles::None => Ok(()),
        Axles::Semi {
            kingpin,
            group,
            wheelbase,
            fifth,
            tare_steer,
            tare_drive,
            tare_group,
            max_steer,
            max_drive,
            max_group,
            tare_kingpin,
            max_kingpin,
            max_gross,
            group_axles,
            drive_axles,
            least_drive,
        } => {
            places(&[("kingpin", kingpin), ("group", group), ("wheelbase", wheelbase), ("fifth", fifth)])?;
            apart("group", group - kingpin)?;
            apart("wheelbase", wheelbase)?;
            weights(&[
                ("tareSteer", tare_steer),
                ("tareDrive", tare_drive),
                ("tareGroup", tare_group),
                ("maxSteer", max_steer),
                ("maxDrive", max_drive),
            ])?;
            weights(&[
                ("maxGroup", max_group),
                ("maxGross", max_gross),
                ("tareKingpin", tare_kingpin),
                ("maxKingpin", max_kingpin.unwrap_or(0.0)),
            ])?;
            share(least_drive)?;
            counts(&[("groupAxles", group_axles), ("driveAxles", drive_axles)])
        }
        Axles::Rigid { front, rear, tare_front, tare_rear, max_front, max_rear, max_gross, front_axles, rear_axles, least_drive } => {
            places(&[("front", front), ("rear", rear)])?;
            apart("rear", rear - front)?;
            weights(&[
                ("tareFront", tare_front),
                ("tareRear", tare_rear),
                ("maxFront", max_front),
                ("maxRear", max_rear),
                ("maxGross", max_gross),
            ])?;
            share(least_drive)?;
            counts(&[("frontAxles", front_axles), ("rearAxles", rear_axles)])
        }
    }
}

/// Groups that somebody moved by hand. They may stick out or overlap; that is for the
/// checks to say. Only numbers no calculation can take are refused.
fn groups(all: &[Group], items: usize, path: &str, most: &Limits) -> Checked {
    few(path, all.len(), GROUPS)?;
    let mut pieces = 0;
    for (i, &Group { item, pos, unit, n }) in all.iter().enumerate() {
        let at = |field: &str| format!("{path}[{i}].{field}");
        goods(item, items, || at("item"))?;
        for k in 0..3 {
            within(|| at(&format!("pos[{k}]")), pos[k], -LENGTH, LENGTH)?;
            within(|| at(&format!("unit[{k}]")), unit[k], 1, LENGTH)?;
            within(|| at(&format!("n[{k}]")), n[k], 1, 1_000)?;
            if i64::from(unit[k]) * i64::from(n[k]) > i64::from(LENGTH) {
                return Err(Fault::input(at(&format!("n[{k}]")), format!("makes the group longer than {LENGTH} mm")));
            }
        }
        pieces += n.iter().map(|&n| u64::from(n)).product::<u64>();
        if pieces > most.pieces {
            return Err(Fault::limit(path, format!("at most {} pieces are allowed", most.pieces)));
        }
    }
    Ok(())
}

/// Counts the pairs of blocks whose rooms (the gap is part of `unit`) overlap against what is left of `CLASHES`.
/// Blocks sorted along the vehicle only meet the ones that begin before they end.
fn apart(all: &[Group], left: &mut usize, path: &str) -> Checked {
    let mut boxes: Vec<[[i32; 2]; 3]> =
        all.iter().map(|g| std::array::from_fn(|k| [g.pos[k], g.pos[k] + g.unit[k] * g.n[k] as i32])).collect();
    boxes.sort_unstable();
    for (i, a) in boxes.iter().enumerate() {
        for b in boxes[i + 1..].iter().take_while(|b| b[0][0] < a[0][1]) {
            if (0..3).all(|k| a[k][0] < b[k][1] && b[k][0] < a[k][1]) {
                *left = left
                    .checked_sub(1)
                    .ok_or_else(|| Fault::limit(path, format!("more than {CLASHES} pairs of blocks overlap each other")))?;
            }
        }
    }
    Ok(())
}

/// What somebody says about walls, floor and straps. The engine takes a name it does not know
/// for the usual case. Here it is refused, as nobody would notice that in the answer.
#[rustfmt::skip]
pub fn securing(o: &Options, groups: usize, stops: usize) -> Checked {
    let Options {
        rules: _, legs, walls, front, side, rear, low_front, low_side, old: _, test_load, pair, mu, floor: _, clean: _, mats: _,
        frame: _, stf, lc, point, bar, loops, fill_front: _, fill_side: _, fill_rear: _,
    } = o;
    let at = |field: &str| format!("options.{field}");
    let known = |field: &str, name: &str, all: Vec<&str>| {
        let fine = name.is_empty() || name == "own" || all.contains(&name);
        if fine { Ok(()) } else { Err(Fault::input(at(field), format!("must be empty, \"own\" or one of {}", all.join(", ")))) }
    };
    if groups * stops > SECURED {
        return Err(Fault::limit("vehicle.groups", format!("at most {} blocks are allowed with {stops} stops, got {groups}", SECURED / stops)));
    }
    few("options.legs", legs.len(), 5)?;
    known("walls", walls, WALLS.iter().map(|w| w.id).collect())?;
    known("pair", pair, PAIRS.iter().map(|p| p.id).collect())?;
    within(|| at("loops"), *loops, 0, 2)?;
    // Shares of the test load: 40 for 40 % must not pass. Forces in daN.
    [
        ("front", front, 0.0, 1.0), ("side", side, 0.0, 1.0), ("rear", rear, 0.0, 1.0),
        ("lowFront", low_front, 0.0, 1.0), ("lowSide", low_side, 0.0, 1.0),
        ("testLoad", test_load, 0.0, WEIGHT), ("mu", mu, 0.01, 1.0),
        ("stf", stf, 1.0, 1e5), ("lc", lc, 1.0, 1e5), ("point", point, 0.0, 1e5), ("bar", bar, 0.0, 1e5),
    ]
    .iter()
    .try_for_each(|&(name, &v, least, most)| within(|| at(name), v, least, most))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_on_one_spot_are_counted() {
        let block = |x| Group { item: 0, pos: [x, 0, 0], unit: [100, 100, 100], n: [1, 1, 1] };
        let ask = |all: Vec<Group>| apart(&all, &mut { CLASHES }, "g").err().map(|f| f.code);
        // Side by side and well apart is what a plan looks like, however many blocks it has.
        assert_eq!(ask((0..GROUPS as i32).map(|i| block(i * 100)).collect()), None);
        // 200 on one spot are 19 900 pairs, 201 are 20 100.
        assert_eq!(ask(vec![block(0); 200]), None);
        assert_eq!(ask(vec![block(0); 201]), Some("limit"));
        // Each reaches into the next, which is one pair per block.
        assert_eq!(ask((0..GROUPS as i32).map(|i| block(i * 99)).collect()), None);
    }

    #[test]
    fn securing_is_bounded_by_blocks_times_stops() {
        let ask = |groups, stops| securing(&Options::default(), groups, stops).err().map(|f| f.code);
        assert_eq!([ask(GROUPS, 0), ask(GROUPS, 10), ask(2_000, STOPS)], [None; 3]);
        assert_eq!(ask(2_001, STOPS), Some("limit"));
    }
}
