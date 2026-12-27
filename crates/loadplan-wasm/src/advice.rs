//! Advice on cartons and free room, and vehicles changed by hand, as JSON in and out.

use crate::bad;
use loadplan_core::advise::{self, Carton, Change, Room, Share, Sweep};
use loadplan_core::model::{Load, Rules, Vehicle, VehiclePlan};
use loadplan_core::{stats, verify};
use serde::{Serialize, de::DeserializeOwned};
use wasm_bindgen::prelude::*;

fn read<T: DeserializeOwned>(text: &str) -> Result<T, JsError> {
    serde_json::from_str(text).map_err(bad)
}

fn write<T: Serialize>(value: &T) -> Result<String, JsError> {
    serde_json::to_string(value).map_err(bad)
}

/// A load and one of its vehicles, if the two belong together.
fn loaded(load: &str, plan: &str) -> Result<(Load, VehiclePlan), JsError> {
    let (load, plan) = (read::<Load>(load)?, read::<VehiclePlan>(plan)?);
    let known = load.fleet.get(plan.fleet as usize).is_some() && plan.groups.iter().all(|g| (g.item as usize) < load.items.len());
    if known { Ok((load, plan)) } else { Err(bad("vehicle")) }
}

fn room(vehicle: &str, rules: &str) -> Result<Room, JsError> {
    Ok(Room::of(&read::<Vehicle>(vehicle)?, &read::<Rules>(rules)?))
}

/// How many cartons of one kind fill a vehicle, and how they lie.
#[wasm_bindgen]
pub fn capacity(vehicle: &str, rules: &str, carton: &str) -> Result<String, JsError> {
    write(&advise::capacity_in(&room(vehicle, rules)?, &read::<Carton>(carton)?))
}

/// Cartons per vehicle for changed lengths and widths, cells `from..to` of the map.
#[wasm_bindgen(js_name = cartonMap)]
pub fn carton_map(vehicle: &str, rules: &str, carton: &str, sweep: &str, from: u32, to: u32) -> Result<String, JsError> {
    let cells = from as usize..to as usize;
    write(&advise::carton_map(&room(vehicle, rules)?, &read::<Carton>(carton)?, &read::<Sweep>(sweep)?, cells))
}

/// The changes of a carton that bring most, from share `index` of `of` of all sizes.
#[wasm_bindgen(js_name = bestChanges)]
pub fn best_changes(vehicle: &str, rules: &str, carton: &str, sweep: &str, top: u32, index: u32, of: u32) -> Result<String, JsError> {
    let share = Share { index: index as usize, of: of.max(1) as usize };
    write(&advise::best_changes(&room(vehicle, rules)?, &read::<Carton>(carton)?, &read::<Sweep>(sweep)?, top as usize, share))
}

/// Joins the lists of several workers.
#[wasm_bindgen(js_name = mergeChanges)]
pub fn merge_changes(found: &str, top: u32) -> Result<String, JsError> {
    write(&advise::merge_changes(read::<Vec<Change>>(found)?, top as usize))
}

/// What still fits into a planned vehicle, one kind of goods at a time.
#[wasm_bindgen(js_name = fillUp)]
pub fn fill_up(load: &str, plan: &str, item: u32, budget: u32) -> Result<String, JsError> {
    let (load, plan) = loaded(load, plan)?;
    if load.items.get(item as usize).is_none() {
        return Err(bad("item"));
    }
    write(&advise::Vacancy::new(&load, &plan).of_kind(item, budget as u64))
}

/// Figures for an arrangement changed by hand.
#[wasm_bindgen]
pub fn figures(load: &str, vehicle: &str) -> Result<String, JsError> {
    let (load, v) = loaded(load, vehicle)?;
    write(&stats::of(&load.items, &load.fleet[v.fleet as usize].vehicle, &v.groups, load.rules.gap.max(0)))
}

/// A vehicle arranged by hand: the same blocks in an order in which they can be loaded,
/// with all figures and with everything the checker finds.
#[wasm_bindgen]
pub fn arrange(load: &str, plan: &str) -> Result<String, JsError> {
    let (load, plan) = loaded(load, plan)?;
    let mut v = advise::with_extras(&load, &plan, &[]);
    v.stats.issues = verify::check(&load, &v);
    write(&v)
}
