//! The limits of a vehicle as straight lines: enough to draw its load distribution curve
//! and to work out how much has to move how far, without asking again.

use loadplan_core::axle;
use loadplan_core::engine::Limit;
use loadplan_core::model::{AxleGroup, Vehicle};
use serde::Serialize;
use wasm_bindgen::prelude::*;

/// Names the limit that rules out a payload. `forward` and `back` are the ends of the zone
/// for the centre of gravity in a container.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
enum By {
    LeastDrive,
    Forward,
    Back,
    Payload,
    #[serde(untagged)]
    Axle(AxleGroup),
}

fn bounds_of(v: &Vehicle) -> Vec<(By, Limit)> {
    // Axle loads are linear in the payload and its moment, so two loadings tell everything.
    let (w, x) = (1000.0, 1000.0);
    let (at_wall, behind) = (axle::loads(v, w, 0.0), axle::loads(v, w, x));
    let mut all: Vec<(By, Limit)> = at_wall
        .iter()
        .zip(&behind)
        .map(|(a, b)| {
            let l = Limit { base: a.empty, per_kg: (a.load - a.empty) / w, per_moment: (b.load - a.load) / (w * x), max: a.max };
            (By::Axle(a.group), l)
        })
        .collect();
    all.extend(axle::least_drive(v).map(|l| (By::LeastDrive, l)));
    all.extend([By::Forward, By::Back].into_iter().zip(axle::middle(v)));
    all.push((By::Payload, Limit { base: 0.0, per_kg: 1.0, per_moment: 0.0, max: v.payload }));
    all
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Line {
    by: By,
    base: f64,
    per_kg: f64,
    per_moment: f64,
    max: f64,
}

/// Every limit of a vehicle as `base + perKg * W + perMoment * M <= max`, with the payload
/// `W` in kg and its moment `M = W * x` in kg mm.
#[wasm_bindgen]
pub fn bounds(vehicle: &str) -> Result<String, JsError> {
    let v: Vehicle = serde_json::from_str(vehicle).map_err(crate::bad)?;
    let line = |(by, l): (By, Limit)| Line { by, base: l.base, per_kg: l.per_kg, per_moment: l.per_moment, max: l.max };
    let list: Vec<Line> = bounds_of(&v).into_iter().map(line).collect();
    serde_json::to_string(&list).map_err(crate::bad)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn vehicle(kind: &str, axles: Value) -> Vehicle {
        serde_json::from_value(
            json!({ "id": "", "name": "", "kind": kind, "inner": [13_610, 2_480, 2_600], "payload": 24_750.0, "axles": axles }),
        )
        .unwrap()
    }

    fn semi() -> Value {
        json!({ "type": "semi", "kingpin": 1668, "group": 9298, "wheelbase": 3800, "fifth": 770, "tareSteer": 5322, "tareDrive": 3497, "tareGroup": 4830,
            "maxSteer": 8000, "maxDrive": 11500, "maxGroup": 24000, "maxKingpin": 10961, "maxGross": 40000, "tareKingpin": 1780, "leastDrive": 0.25 })
    }

    #[test]
    fn lines_repeat_the_axle_loads() {
        let rigid = json!({ "type": "rigid", "front": -570, "rear": 4583, "tareFront": 5173, "tareRear": 4879, "maxFront": 8000, "maxRear": 18000, "maxGross": 25000, "rearAxles": 2 });
        for v in [vehicle("semi", semi()), vehicle("rigid", rigid)] {
            let b = bounds_of(&v);
            for (w, x) in [(0.0, 0.0), (3_200.0, 900.0), (24_750.0, 6_805.0), (11_000.0, 12_900.0)] {
                for a in axle::loads(&v, w, x) {
                    let l = b.iter().find(|l| l.0 == By::Axle(a.group)).unwrap().1;
                    assert!((l.at(w, w * x) - a.load).abs() < 1e-6 && l.max == a.max, "{:?}", a.group);
                }
            }
        }
    }

    #[test]
    fn the_lowest_line_is_the_load_distribution_curve() {
        let mut a = semi();
        a["leastDrive"] = json!(0);
        let v = vehicle("semi", a);
        for x in (0..13_600).step_by(170) {
            let x = x as f64;
            let least = bounds_of(&v)
                .iter()
                .filter(|l| l.1.per_kg + l.1.per_moment * x > 1e-9)
                .map(|(_, l)| (l.max - l.base) / (l.per_kg + l.per_moment * x))
                .fold(f64::INFINITY, f64::min);
            assert!((least - axle::payload_at(&v, x)).abs() < 1e-6, "{x}");
        }
    }

    #[test]
    fn every_vehicle_names_its_own_rules() {
        let names = |v: &Vehicle| bounds_of(v).iter().map(|b| b.0).collect::<Vec<_>>();
        assert_eq!(names(&vehicle("van", json!({ "type": "none" }))), [By::Payload]);
        assert_eq!(names(&vehicle("container", json!({ "type": "none" }))), [By::Forward, By::Back, By::Payload]);
        let all = names(&vehicle("container", semi()));
        assert_eq!(all.len(), 9);
        assert!(all.contains(&By::LeastDrive) && all.contains(&By::Axle(AxleGroup::Kingpin)));
        assert_eq!(json!([By::Axle(AxleGroup::Kingpin), By::LeastDrive]), json!(["kingpin", "leastDrive"]));
    }
}
