//! The floor of refrigerated bodies, and which bodies are closed.
//!
//! [`Vehicle`](crate::model::Vehicle) does not say what its floor is made of, but loads that
//! come from the web app do in their own way: by `look`, and by the names of its catalogue.
//! Goods slip more easily on grooved aluminium than on plywood, so whoever leaves the floor
//! out must not be told a smaller number of straps.

use super::Floor;
use serde::Deserialize;

/// The part of a load that says it. Read it from the same text as the load.
#[derive(Debug, Default, Deserialize)]
pub struct Looks {
    #[serde(default)]
    fleet: Vec<Entry>,
}

#[derive(Debug, Deserialize)]
struct Entry {
    vehicle: Body,
}

#[derive(Debug, Deserialize)]
struct Body {
    #[serde(default)]
    id: String,
    #[serde(default)]
    look: Option<String>,
}

impl Looks {
    /// Whether the vehicle's body is closed: its walls stand between the goods and the outer
    /// frame, so no strap can hook into that.
    pub fn closed(&self, fleet: u32) -> bool {
        let shut = |b: &Body| matches!(b.look.as_deref(), Some("box" | "reefer"));
        self.fleet.get(fleet as usize).is_some_and(|f| shut(&f.vehicle))
    }

    /// The floor of a vehicle in the fleet when nobody has named it.
    pub fn floor(&self, fleet: u32) -> Floor {
        let cold = |b: &Body| b.look.as_deref() == Some("reefer") || (b.id.starts_with("cnt-") && b.id.ends_with("rf"));
        if self.fleet.get(fleet as usize).is_some_and(|f| cold(&f.vehicle)) { Floor::Aluminium } else { Floor::default() }
    }
}
