//! The planner, for workers that do nothing else.

use loadplan_core::model::{Load, Loaded, Plan};
use loadplan_core::planner::{Invalid, Phase, Planner};
use wasm_bindgen::prelude::*;

use crate::bad;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = performance, js_name = now)]
    fn now() -> f64;
}

fn invalid(e: Invalid) -> JsError {
    match e {
        Invalid::NoItems => bad("noItems"),
        Invalid::NoVehicles => bad("noVehicles"),
        Invalid::Item(i) => bad(format!("item:{i}")),
        Invalid::Vehicle(i) => bad(format!("vehicle:{i}")),
        Invalid::Loaded(i) => bad(format!("loaded:{i}")),
        Invalid::Gap => bad("gap"),
        Invalid::TooMany => bad("tooMany"),
    }
}

/// What was already put into the first vehicles by hand. It travels inside the load and is
/// read on its own: a structure that holds both would double the code that reads a load.
#[derive(serde::Deserialize)]
struct ByHand {
    #[serde(default)]
    loaded: Vec<Loaded>,
}

/// Plans one load. Call `step` again and again from a worker; read `plan` whenever it
/// reports an improvement.
#[wasm_bindgen]
pub struct LoadPlanner {
    inner: Planner,
}

#[wasm_bindgen]
impl LoadPlanner {
    #[wasm_bindgen(constructor)]
    pub fn new(load: &str, seed: u32) -> Result<LoadPlanner, JsError> {
        let ByHand { loaded } = serde_json::from_str(load).map_err(bad)?;
        let load: Load = serde_json::from_str(load).map_err(bad)?;
        Ok(Self { inner: Planner::with_loaded(load, loaded, seed as u64).map_err(invalid)? })
    }

    /// Starts from a plan that exists already. False if it does not suit the load.
    pub fn know(&mut self, plan: &str) -> bool {
        serde_json::from_str::<Plan>(plan).is_ok_and(|p| self.inner.know(&p))
    }

    /// Works for about `ms` milliseconds. Returns `[improved, phase, passes, rollouts]`
    /// with phase 0 = filling, 1 = tightening, 2 = done.
    pub fn step(&mut self, ms: f64) -> Vec<f64> {
        let end = now() + ms;
        let p = self.inner.step(|| now() >= end);
        let phase = match p.phase {
            Phase::Filling => 0.0,
            Phase::Tightening => 1.0,
            Phase::Done => 2.0,
        };
        vec![p.improved as u8 as f64, phase, p.passes as f64, p.rollouts as f64]
    }

    /// Best plan so far as JSON, or undefined.
    pub fn plan(&self) -> Option<String> {
        self.inner.plan().map(|p| serde_json::to_string(p).expect("plan is plain data"))
    }

    /// Quality of the best plan; the smaller list wins, compared from the left.
    pub fn score(&self) -> Option<Vec<f64>> {
        self.inner.score().map(|s| s.to_vec())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn goods_loaded_by_hand_travel_inside_the_load() {
        let mut load = json!({
            "items": [{ "name": "", "size": [600, 400, 400], "weight": 10.0, "qty": 40 }],
            "fleet": [{ "vehicle": { "id": "", "name": "", "kind": "van", "inner": [3_000, 1_700, 1_800], "payload": 1_200.0 } }],
        });
        let block = json!({ "item": 0, "pos": [1_800, 0, 0], "unit": [600, 400, 400], "n": [2, 1, 1] });
        let first = |load: &serde_json::Value| {
            let mut p = LoadPlanner::new(&load.to_string(), 0).ok().unwrap();
            let mut n = 0;
            p.inner.step(|| {
                n += 1;
                n > 300
            });
            let plan: Plan = serde_json::from_str(&p.plan().unwrap()).unwrap();
            assert_eq!(plan.left, []);
            plan.vehicles[0].groups.iter().any(|g| json!(g) == block)
        };
        assert!(!first(&load));
        load["loaded"] = json!([{ "fleet": 0, "groups": [block] }]);
        assert!(first(&load));
    }
}
