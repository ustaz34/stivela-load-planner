//! Loose goods on pallets, as JSON in and out.

use crate::bad;
use loadplan_core::model::Load;
use loadplan_core::pallet::{self, PalletRules, PalletType, Unusable};
use loadplan_core::planner::Invalid;
use wasm_bindgen::prelude::*;

fn unusable(e: Unusable) -> JsError {
    match e {
        Unusable::Pallet => bad("pallet"),
        Unusable::Height => bad("height"),
        Unusable::Rules => bad("rules"),
        Unusable::Goods(Invalid::Item(i)) => bad(format!("item:{i}")),
        Unusable::Goods(_) => bad("goods"),
    }
}

/// Pallets in common use.
#[wasm_bindgen(js_name = palletTypes)]
pub fn pallet_types() -> Result<String, JsError> {
    serde_json::to_string(&PalletType::common()).map_err(bad)
}

/// Puts goods of a load on pallets, with `tries` of the engine for every mixed pallet.
///
/// The answer is a [`pallet::Palletized`]: the different pallets with their goods, weight,
/// size and number, the goods that fit on none and why, the load to plan next, and where each
/// of its items comes from.
#[wasm_bindgen]
pub fn palletize(load: &str, rules: &str, tries: u32) -> Result<String, JsError> {
    let load: Load = serde_json::from_str(load).map_err(bad)?;
    let rules: PalletRules = serde_json::from_str(rules).map_err(bad)?;
    serde_json::to_string(&pallet::palletize(&load, &rules, tries as u64).map_err(unusable)?).map_err(bad)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, from_str, json};

    /// The program reads these names (web/src/state/pallets.ts).
    #[test]
    fn the_answer_has_the_shape_the_program_reads() {
        let types: Value = from_str(&pallet_types().ok().unwrap()).unwrap();
        assert_eq!(types[0], json!({ "name": "EPAL 1", "size": [1_200, 800, 144], "weight": 25.0, "rated": 1_500.0, "stacked": 5_500.0 }));
        let goods = |name: &str, size: [i32; 3], weight: f64, qty: u32| json!({ "id": name, "name": name, "size": size, "weight": weight, "qty": qty, "turn": "upright", "topLoad": 36.0, "stop": 0, "color": 7 });
        let items = [goods("a", [400, 300, 250], 5.0, 45), goods("b", [2_000, 900, 900], 300.0, 1), goods("c", [400, 300, 250], 5.0, 9)];
        let load = json!({ "items": items, "fleet": [] }).to_string();
        let rules =
            json!({ "pallet": types[0], "height": 1_450, "overhang": 0, "gap": 0, "strength": 1.0, "stack": 5_500.0, "items": [0, 1] });
        let answer: Value = from_str(&palletize(&load, &rules.to_string(), 120).ok().unwrap()).unwrap();
        assert_eq!(
            answer["builds"][0],
            json!({
                "groups": answer["builds"][0]["groups"], "gap": 0, "size": [1_200, 800, 1_394], "deck": [0, 0],
                "gross": 225.0, "topLoad": 128.0, "count": 1, "stop": 0,
            })
        );
        let first = &answer["builds"][0]["groups"][0];
        assert_eq!((&first["item"], &first["pos"]), (&json!(0), &json!([0, 0, 144])));
        assert_eq!(answer["left"], json!([{ "item": 1, "qty": 1, "reason": "tooBig" }]));
        assert_eq!(answer["origin"], json!([{ "build": 0 }, { "build": 1 }, { "item": 1 }, { "item": 2 }]));
        let new = answer["load"]["items"].as_array().unwrap();
        let rows: Vec<_> =
            new.iter().map(|i| (i["name"].as_str().unwrap(), i["kind"].as_str().unwrap(), i["qty"].as_u64().unwrap())).collect();
        assert_eq!(rows, [("P1: 40 × a", "pallet", 1), ("P2: 5 × a", "pallet", 1), ("b", "carton", 1), ("c", "carton", 9)]);
    }
}
