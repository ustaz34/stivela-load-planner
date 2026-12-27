//! Cargo securing: the calculation for one planned vehicle, and the tables behind its choices.

use loadplan_core::model::{Load, VehiclePlan};
use loadplan_core::secure::looks::Looks;
use loadplan_core::secure::rules::{PAIRS, Pair, WALLS, Walls};
use loadplan_core::secure::{Options, secure};
use serde::de::IgnoredAny;
use serde::{Deserialize, Serialize};
use serde_json::{from_str, to_string};
use wasm_bindgen::prelude::*;

use crate::bad;

/// `Securing` of a planned vehicle as JSON. Options that are left out keep their defaults.
#[wasm_bindgen]
pub fn securing(load: &str, vehicle: &str, options: &str) -> Result<String, JsError> {
    let vehicle: VehiclePlan = from_str(vehicle).map_err(bad)?;
    let chosen: Chosen = from_str(options).map_err(bad)?;
    let mut options: Options = from_str(options).map_err(bad)?;
    let looks: Looks = from_str(load).map_err(bad)?;
    if chosen.floor.is_none() {
        options.floor = looks.floor(vehicle.fleet);
    }
    options.frame &= !looks.closed(vehicle.fleet);
    let load: Load = from_str(load).map_err(bad)?;
    let answer = secure(&load, &vehicle, &options).ok_or_else(|| bad("plan"))?;
    to_string(&answer).map_err(bad)
}

/// Whether the options name a floor.
#[derive(Deserialize)]
struct Chosen {
    floor: Option<IgnoredAny>,
}

#[derive(Serialize)]
struct Tables {
    pairs: &'static [Pair],
    walls: &'static [Walls],
}

/// Friction factors and body classes the panel offers, `{ pairs, walls }`.
#[wasm_bindgen]
pub fn securing_tables() -> Result<String, JsError> {
    to_string(&Tables { pairs: &PAIRS, walls: &WALLS }).map_err(bad)
}

#[cfg(test)]
mod tests {
    use super::*;
    use loadplan_core::model::Stats;
    use serde_json::{Value, json};

    fn floor(vehicle: Value, options: Value) -> Value {
        answered(vehicle, options)["floor"].clone()
    }

    fn answered(vehicle: Value, options: Value) -> Value {
        let mut own = json!({ "id": "", "name": "", "kind": "semi", "inner": [13_310, 2_460, 2_630], "payload": 23_500.0 });
        own.as_object_mut().unwrap().extend(vehicle.as_object().unwrap().clone());
        let load =
            json!({ "items": [{ "name": "", "size": [1_200, 800, 1_000], "weight": 400.0, "qty": 1 }], "fleet": [{ "vehicle": own }] });
        let plan = json!({ "fleet": 0, "groups": [{ "item": 0, "pos": [0, 0, 0], "unit": [1_200, 800, 1_000], "n": [1, 1, 1] }], "stats": Stats::default() });
        let answer = securing(&load.to_string(), &plan.to_string(), &options.to_string()).ok().unwrap();
        from_str::<Value>(&answer).unwrap()
    }

    #[test]
    fn refrigerated_bodies_have_an_aluminium_floor() {
        for v in [json!({ "look": "reefer" }), json!({ "id": "cnt-40hcrf", "kind": "container" })] {
            assert_eq!(floor(v.clone(), json!({})), "aluminium", "{v}");
            assert_eq!(floor(v.clone(), json!({ "floor": "plywood" })), "plywood", "{v}");
        }
        for v in [json!({}), json!({ "look": "tilt" }), json!({ "id": "cnt-40hc", "kind": "container" }), json!({ "id": "surf" })] {
            assert_eq!(floor(v.clone(), json!({})), "plywood", "{v}");
        }
    }

    #[test]
    fn a_closed_body_has_no_side_frame_to_hook_into() {
        let framed = |v: Value| answered(v, json!({ "frame": true }))["frame"].clone();
        for look in ["box", "reefer"] {
            assert_eq!(framed(json!({ "look": look })), false, "{look}");
        }
        assert_eq!(framed(json!({ "look": "tilt" })), true);
        assert_eq!(framed(json!({})), true);
    }

    #[test]
    fn tables_are_complete() {
        let t: Value = from_str(&securing_tables().ok().unwrap()).unwrap();
        assert_eq!((t["pairs"].as_array().unwrap().len(), t["walls"].as_array().unwrap().len()), (PAIRS.len(), WALLS.len()));
    }
}
