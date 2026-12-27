//! Figures of the rule sets: accelerations, safety factors, friction factors, wall and
//! lashing point strength. `tests/secure_vectors.rs` compares the accelerations, friction
//! factors and walls with the research data. The three rule sets are never mixed inside one
//! calculation.

use serde::{Deserialize, Serialize};

use super::formulas::{Acc, F_MU};
use crate::model::VehicleKind;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RuleSet {
    /// EN 12195-1:2010, road vehicles over 3.5 t, also on trains and ferries.
    En,
    /// CTU Code (IMO/ILO/UNECE, 2014 edition), containers.
    Ctu,
    /// VDI 2700 sheet 2 with the accelerations of sheet 16 (2009), vehicles up to 3.5 t.
    Vdi,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Leg {
    Road,
    Rail,
    SeaA,
    SeaB,
    SeaC,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Dir {
    Front,
    Side,
    Rear,
}

/// Second condition for tilting to the side on the road, EN 12195-1:2010 table 2.
pub const SIDE_TILT_SECOND: f64 = 0.6;
/// VDI 2700 secures against tilting to the side with 70 % of the weight, 0.5 + 0.2 g.
const SIDE_TILT_VDI: f64 = 0.7;
/// Part of a strap's tension that presses the goods down, both sides together, in the CTU
/// Code and in VDI 2700. EN 12195-1 has 2 divided by its safety factor instead.
const TRANSFER: f64 = 1.8;

/// What the goods are exposed to in one direction on one leg of the journey.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Demand {
    pub acc: Acc,
    /// Safety factor of top-over lashing; only EN 12195-1 has one.
    pub fs: Option<f64>,
    pub transfer: f64,
}

impl RuleSet {
    /// `gross` is the permissible gross mass in kg, which only VDI 2700 asks for.
    pub fn demand(self, leg: Leg, dir: Dir, tilting: bool, gross: f64) -> Demand {
        use Dir::*;
        use Leg::*;
        let sea = |leg| match (leg, dir) {
            (SeaA, Side) => (0.5, 1.0),
            (SeaA, _) => (0.3, 0.5),
            (SeaB, Side) => (0.7, 1.0),
            (SeaB, _) => (0.3, 0.3),
            (_, Side) => (0.8, 1.0),
            (_, _) => (0.4, 0.2),
        };
        let (c, cz) = match (self, leg) {
            (RuleSet::En | RuleSet::Ctu, Road) => (if dir == Front { 0.8 } else { 0.5 }, 1.0),
            (RuleSet::En, Rail) => match (dir, tilting) {
                (Side, false) => (0.5, 0.7),
                (Side, true) => (0.5, 1.0),
                (_, false) => (1.0, 1.0),
                (_, true) => (0.6, 1.0),
            },
            (RuleSet::Ctu, Rail) => (0.5, 1.0),
            (RuleSet::En | RuleSet::Ctu, _) => sea(leg),
            (RuleSet::Vdi, _) => {
                let [front, side] = if gross <= 2_000.0 {
                    [0.9, 0.7]
                } else if gross <= 3_500.0 {
                    [0.8, 0.6]
                } else {
                    [0.8, 0.5]
                };
                let c = match dir {
                    Front => front,
                    Side if tilting => SIDE_TILT_VDI,
                    Side => side,
                    Rear => 0.5,
                };
                (c, 1.0)
            }
        };
        let fs = (self == RuleSet::En).then_some(if leg == Road && dir == Front { 1.25 } else { 1.1 });
        Demand { acc: Acc { c, cz }, fs, transfer: fs.map_or(TRANSFER, |fs| 2.0 / fs) }
    }

    /// Friction left in a direct lashing, where goods move until the strap is taut (clause
    /// 5.1; a rubber mat keeps all of it, annex B). VDI 2700 starts from sliding friction.
    pub fn moving_mu(self, mat: bool) -> f64 {
        if self == RuleSet::Vdi || (self == RuleSet::En && mat) { 1.0 } else { F_MU }
    }

    /// Friction factor of surfaces that are in no table: at most 0.3 in the CTU Code (p. 112).
    /// For sliding friction the lowest figure of the list.
    pub fn unknown_mu(self, floor: f64) -> f64 {
        floor.min(if self == RuleSet::Vdi { 0.2 } else { 0.3 })
    }

    /// Largest friction factor that may be used while the floor is not swept, or carries ice,
    /// snow or frost. The CTU Code allows 0.3 on an unswept floor and 0.2 on ice; the program
    /// asks one question for both, so the lower figure counts.
    pub fn dirty_mu(self, leg: Leg) -> f64 {
        match (self, leg) {
            (RuleSet::En, Leg::SeaA | Leg::SeaB | Leg::SeaC) => 0.3,
            _ => 0.2,
        }
    }
}

// ------------------------------------------------------------------ friction

#[derive(Serialize)]
pub struct Pair {
    pub id: &'static str,
    /// Friction factor of EN 12195-1 and the CTU Code.
    pub mu: Option<f64>,
    /// In annex B of EN 12195-1:2010, dry or wet. The others are in the CTU Code only, dry.
    pub en: bool,
    /// Friction of moving goods, the only one VDI 2700 counts with (BG ETEM 226, p. 8). The
    /// friction factors above would give it a third of the straps.
    pub sliding: Option<f64>,
}

impl Pair {
    pub fn mu(&self, rules: RuleSet) -> Option<f64> {
        match rules {
            RuleSet::En => self.mu.filter(|_| self.en),
            RuleSet::Ctu => self.mu,
            RuleSet::Vdi => self.sliding,
        }
    }
}

const fn pair(id: &'static str, mu: f64, en: bool) -> Pair {
    Pair { id, mu: Some(mu), en, sliding: None }
}
const fn both(id: &'static str, mu: f64, en: bool, sliding: f64) -> Pair {
    Pair { id, mu: Some(mu), en, sliding: Some(sliding) }
}

pub const MAT: &str = "rubber_mat__any";
pub const MAT_MU: f64 = 0.60;
pub const PAIRS: [Pair; 24] = [
    both("sawn_wood__plywood", 0.45, true, 0.25),
    pair("sawn_wood__grooved_aluminium", 0.40, true),
    pair("sawn_wood__shrink_film", 0.30, true),
    pair("sawn_wood__stainless_steel", 0.30, true),
    pair("planed_wood__plywood", 0.30, true),
    pair("planed_wood__grooved_aluminium", 0.25, true),
    pair("planed_wood__stainless_steel", 0.20, true),
    Pair { id: "pressed_wood__plywood", mu: None, en: false, sliding: Some(0.20) },
    both("plastic_pallet__plywood", 0.20, true, 0.20),
    pair("plastic_pallet__grooved_aluminium", 0.15, true),
    pair("plastic_pallet__stainless_steel", 0.15, true),
    both("steel_crate__plywood", 0.45, true, 0.25),
    pair("steel_crate__grooved_aluminium", 0.30, true),
    pair("steel_crate__stainless_steel", 0.20, true),
    pair("concrete_rough__sawn_wood", 0.70, true),
    pair("concrete_smooth__sawn_wood", 0.55, true),
    both(MAT, MAT_MU, true, MAT_MU),
    both("cardboard__cardboard", 0.50, false, 0.35),
    both("cardboard__wood_pallet", 0.50, false, 0.35),
    both("big_bag__wood_pallet", 0.40, false, 0.30),
    pair("metal_rough__metal_rough", 0.40, false),
    pair("painted_rough__painted_rough", 0.30, false),
    pair("painted_smooth__painted_smooth", 0.20, false),
    pair("metal_smooth__metal_smooth", 0.20, false),
];

// ------------------------------------------------------------------ walls

/// Strength of a body: part of the test load `P` each wall carries, and the most in kN.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Walls {
    pub id: &'static str,
    pub front: f64,
    pub side: f64,
    pub rear: f64,
    pub front_most: Option<f64>,
    pub rear_most: Option<f64>,
    /// EN 12642 tests the walls loaded over three quarters of their height; lower goods get
    /// nothing from the table.
    pub tall: bool,
}

impl Walls {
    /// Every class belongs to one kind of vehicle. The choices count for a whole fleet, and
    /// what was chosen for the trailer must not lend its strength to the van beside it.
    pub fn fits(&self, kind: VehicleKind) -> bool {
        match self.id {
            "none" => true,
            "container" | "swap" => kind == VehicleKind::Container,
            "van" => kind == VehicleKind::Van,
            _ => matches!(kind, VehicleKind::Semi | VehicleKind::Rigid),
        }
    }
}

const fn walls(id: &'static str, front: f64, side: f64, rear: f64, most: Option<(f64, f64)>, tall: bool) -> Walls {
    let (front_most, rear_most) = match most {
        Some((f, r)) => (Some(f), Some(r)),
        None => (None, None),
    };
    Walls { id, front, side, rear, front_most, rear_most, tall }
}

/// Upper limits of code L walls, front and rear.
const L: Option<(f64, f64)> = Some((50.0, 31.0));
pub const WALLS: [Walls; 9] = [
    walls("xl", 0.5, 0.4, 0.3, None, true),
    walls("boxL", 0.4, 0.3, 0.25, L, true),
    walls("dropL", 0.4, 0.24, 0.25, L, true),
    walls("tiltL", 0.4, 0.0, 0.25, L, true),
    walls("tiltL16", 0.4, 0.15, 0.25, L, true),
    walls("container", 0.4, 0.6, 0.4, None, false),
    walls("swap", 0.4, 0.3, 0.4, None, false),
    // The partition behind the driver of a panel van, DIN 75410-3 (BG ETEM 226, p. 16).
    walls("van", 0.5, 0.0, 0.0, None, false),
    walls("none", 0.0, 0.0, 0.0, None, false),
];

// ------------------------------------------------------------------ lashing points

/// Least strength of a lashing point in daN by permissible gross mass: EN 12640:2019 table 1,
/// for panel vans DIN 75410-3 (BG ETEM 226, p. 17).
pub fn lashing_point(gross: f64, van: bool) -> f64 {
    match gross {
        g if van && g <= 2_000.0 => 400.0,
        g if van && g <= 5_000.0 => 500.0,
        g if g <= 750.0 => 400.0,
        g if g <= 3_500.0 => 600.0,
        g if g <= 7_500.0 => 800.0,
        g if g <= 12_000.0 => 1_000.0,
        _ => 2_000.0,
    }
}

/// Pairs of lashing points a vehicle built to EN 12640:2019 has at least.
pub fn lashing_pairs(length_mm: i32, payload_kg: f64, point: f64) -> u32 {
    let payload = payload_kg * super::formulas::G / 10.0;
    (length_mm as f64 / 850.0).max(0.75 * payload / point).floor().max(2.0) as u32
}

// ------------------------------------------------------------------ perforated side frames

/// Strength of one hole of a perforated side frame, daN: Krone states 2,000 for its Multi Lock
/// frame, whose holes lie every 100 mm.
pub const FRAME_POINT: f64 = 2_000.0;

/// Straps a metre of such a frame takes on each side: at most three holes per metre are used
/// (Luxembourg guide, 2025, p. 24). With one strap to a hole that stays within the 8,000 daN
/// a metre that Krone allows, whatever force a strap puts on its hole.
pub const FRAME_PER_METRE: f64 = 3.0;

/// Whole straps that go over `length_mm` of goods beside such a frame. A short piece takes
/// three: its holes are there, and they are all the metre around it holds.
pub fn frame_straps(length_mm: f64) -> u32 {
    (length_mm * FRAME_PER_METRE / 1_000.0 + 1e-9).floor().max(FRAME_PER_METRE) as u32
}
