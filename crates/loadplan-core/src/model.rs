//! What the user describes (`Load`) and what comes back (`Plan`).
//!
//! The browser app, the command line and the HTTP API all speak this JSON.
//!
//! Conventions
//! * lengths are whole millimetres, weights are kilograms
//! * `x` runs from the front wall towards the doors, `y` from the left wall to the right
//!   wall (left as seen by the driver, and by a loader looking in through the doors),
//!   `z` upwards from the floor
//! * a position always names the corner with the smallest coordinates

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Load {
    #[serde(default)]
    pub name: String,
    pub items: Vec<Item>,
    /// Unloading stops in driving order: `stops[0]` is unloaded first. May be empty.
    #[serde(default)]
    pub stops: Vec<Stop>,
    pub fleet: Vec<FleetEntry>,
    #[serde(default)]
    pub rules: Rules,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    #[serde(default)]
    pub id: String,
    pub name: String,
    /// Length, width, height as delivered (height is the side that normally points up).
    pub size: [i32; 3],
    /// Weight of one piece.
    pub weight: f64,
    pub qty: u32,
    #[serde(default)]
    pub turn: Turn,
    /// Heaviest load one piece can carry on its top face. `None` means no limit is known.
    #[serde(default)]
    pub top_load: Option<f64>,
    #[serde(default)]
    pub floor_only: bool,
    /// Index into `Load::stops`. Anything beyond the end means the last stop.
    #[serde(default)]
    pub stop: u32,
    #[serde(default)]
    pub kind: Kind,
}

/// How a piece may be turned while loading.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Turn {
    /// Any side may face down.
    Any,
    /// Stays upright, may be rotated on the floor by 90 degrees.
    #[default]
    Upright,
    /// Stays upright with its length along the vehicle.
    Fixed,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    #[default]
    Carton,
    Pallet,
    Crate,
    Drum,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Stop {
    pub name: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FleetEntry {
    pub vehicle: Vehicle,
    /// How many of these can be used. `None` means as many as needed.
    #[serde(default)]
    pub count: Option<u32>,
    /// Cost of sending one, in any currency. Used to choose between vehicles.
    #[serde(default)]
    pub cost: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Vehicle {
    pub id: String,
    pub name: String,
    pub kind: VehicleKind,
    /// Inside length, width, height.
    pub inner: [i32; 3],
    /// Clear door opening, width and height. `None` when the opening is as large as the hold.
    #[serde(default)]
    pub door: Option<[i32; 2]>,
    /// Heaviest legal and technical payload.
    pub payload: f64,
    #[serde(default)]
    pub tare: f64,
    /// Parts of the hold that cannot be used: `[x, y, z, length, width, height]`.
    #[serde(default)]
    pub blocked: Vec<[i32; 6]>,
    #[serde(default)]
    pub axles: Axles,
    #[serde(default)]
    pub body: Body,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum VehicleKind {
    Semi,
    Container,
    Rigid,
    Van,
}

/// Axle geometry. Distances are measured from the front wall of the hold, positive
/// towards the doors, so a kingpin 1.6 m behind the front wall has `kingpin = 1600` and
/// the front axle of a rigid truck has a negative position.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum Axles {
    /// Axle loads are not calculated.
    #[default]
    None,
    /// Tractor with semi-trailer or container chassis.
    #[serde(rename_all = "camelCase")]
    Semi {
        kingpin: f64,
        /// Centre of the trailer axle group.
        group: f64,
        /// Tractor wheelbase, front axle to (centre of) drive axle.
        wheelbase: f64,
        /// Fifth wheel ahead of the drive axle.
        fifth: f64,
        tare_steer: f64,
        tare_drive: f64,
        tare_group: f64,
        max_steer: f64,
        max_drive: f64,
        max_group: f64,
        /// Share of the empty trailer that rests on the kingpin. The tractor's empty axle
        /// weights contain it already; here it only counts towards `max_kingpin`.
        #[serde(default)]
        tare_kingpin: f64,
        /// Heaviest load the kingpin plate may take, empty trailer share included.
        #[serde(default)]
        max_kingpin: Option<f64>,
        max_gross: f64,
        #[serde(default = "three")]
        group_axles: u32,
        #[serde(default = "one")]
        drive_axles: u32,
        /// Least share of the total weight that has to rest on the driven axles. 0: no rule.
        /// An empty vehicle that misses it changes what a load is held to, see `axle::drive_share`.
        #[serde(default)]
        least_drive: f64,
    },
    /// Truck or van without trailer.
    #[serde(rename_all = "camelCase")]
    Rigid {
        front: f64,
        /// Centre of the rear axle group.
        rear: f64,
        tare_front: f64,
        tare_rear: f64,
        max_front: f64,
        max_rear: f64,
        max_gross: f64,
        #[serde(default = "one")]
        front_axles: u32,
        #[serde(default = "one")]
        rear_axles: u32,
        #[serde(default)]
        least_drive: f64,
    },
}

fn three() -> u32 {
    3
}
fn one() -> u32 {
    1
}

/// Strength of the walls and grip of the floor, for the securing calculation.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Body {
    /// Force each wall can take, as a fraction of the payload weight (EN 12642).
    pub front: f64,
    pub side: f64,
    pub rear: f64,
    /// Friction factor between cargo and floor.
    pub mu: f64,
}

impl Default for Body {
    /// EN 12642 code L body with a clean plywood floor.
    fn default() -> Self {
        Self { front: 0.4, side: 0.3, rear: 0.25, mu: 0.3 }
    }
}

/// No loader calls a step higher than this level (mm).
const MOST_LEVEL: i32 = 100;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Rules {
    /// Extra room kept around every piece for bulging and handling, per dimension.
    pub gap: i32,
    /// Goods of a later stop never stand in the way of an earlier one.
    pub keep_order: bool,
    /// Keep axle loads inside their limits when choosing a plan.
    pub use_axles: bool,
    /// Fraction of its base that every piece needs under it. The rest may hang over, as long
    /// as the centre of the piece stands on something. One means fully supported.
    pub support: f64,
    /// Tops whose heights differ by no more than this (mm) count as one level surface. A
    /// piece on such a surface rests on the highest of them. See [`Load::level`].
    pub level: i32,
}

impl Default for Rules {
    fn default() -> Self {
        Self { gap: 0, keep_order: true, use_axles: true, support: 1.0, level: 0 }
    }
}

// ------------------------------------------------------------------ result

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub vehicles: Vec<VehiclePlan>,
    /// Pieces that are on no vehicle.
    pub left: Vec<Leftover>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Leftover {
    pub item: u32,
    pub qty: u32,
    pub reason: LeftReason,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LeftReason {
    /// Does not fit any vehicle in any allowed orientation.
    TooBig,
    /// Fits a vehicle, but one piece alone is more than the payload or the axles of any
    /// such vehicle allow.
    TooHeavy,
    /// The vehicles are full.
    NoRoom,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VehiclePlan {
    /// Index into `Load::fleet`.
    pub fleet: u32,
    /// In loading order.
    pub groups: Vec<Group>,
    pub stats: Stats,
}

/// A tight stack of equal pieces that one person would load in one go: `n[0]` rows along
/// the vehicle, `n[1]` side by side, `n[2]` layers.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Group {
    pub item: u32,
    pub pos: [i32; 3],
    /// Room taken by one piece as it lies in the vehicle (the gap is included).
    pub unit: [i32; 3],
    pub n: [u32; 3],
}

impl Group {
    pub fn count(&self) -> u32 {
        self.n[0] * self.n[1] * self.n[2]
    }

    pub fn dim(&self) -> [i32; 3] {
        [self.unit[0] * self.n[0] as i32, self.unit[1] * self.n[1] as i32, self.unit[2] * self.n[2] as i32]
    }

    /// Positions of the single pieces, layer by layer inside each row.
    pub fn pieces(&self) -> impl Iterator<Item = [i32; 3]> + '_ {
        let g = *self;
        (0..g.n[0] as i32).flat_map(move |x| {
            (0..g.n[2] as i32).flat_map(move |z| {
                (0..g.n[1] as i32).map(move |y| [g.pos[0] + x * g.unit[0], g.pos[1] + y * g.unit[1], g.pos[2] + z * g.unit[2]])
            })
        })
    }
}

/// A vehicle that was loaded by hand, completely or in part. These blocks stay where they
/// are; the planner puts the other goods around them.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Loaded {
    /// Index into `Load::fleet`.
    pub fleet: u32,
    pub groups: Vec<Group>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub pieces: u32,
    /// Cubic metres of goods (own size, without the gap).
    pub volume: f64,
    /// Fraction of the hold filled with goods.
    pub fill: f64,
    pub weight: f64,
    /// Fraction of the payload used.
    pub weight_fill: f64,
    /// Length of floor taken, from the front wall to the last piece.
    pub length: i32,
    /// Centre of gravity of the goods.
    pub cog: [f64; 3],
    pub axles: Vec<AxleLoad>,
    pub issues: Vec<Issue>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AxleLoad {
    pub group: AxleGroup,
    /// Position from the front wall, for drawing.
    pub x: f64,
    pub axles: u32,
    pub empty: f64,
    pub load: f64,
    pub max: f64,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum AxleGroup {
    Steer,
    Drive,
    Trailer,
    Kingpin,
    Front,
    Rear,
    Gross,
}

/// Something a person has to know about before the vehicle leaves.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub code: IssueCode,
    pub severity: Severity,
    /// Groups concerned, as indices into `VehiclePlan::groups`.
    #[serde(default)]
    pub groups: Vec<u32>,
    /// Measured value and limit, in the unit natural to the code (kg, mm or a fraction).
    #[serde(default)]
    pub value: f64,
    #[serde(default)]
    pub limit: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub axle: Option<AxleGroup>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum IssueCode {
    /// A piece sticks out of the hold.
    Outside,
    /// Two pieces occupy the same room.
    Overlap,
    /// A piece stands in a part of the hold that is not available.
    Blocked,
    /// More pieces planned than ordered.
    TooMany,
    /// A piece lies on a side it must not lie on.
    Orientation,
    /// A piece does not pass the doors in the planned orientation.
    Door,
    /// A piece is not fully supported from below. `value` is the supported fraction.
    Support,
    /// Too much weight on top of a piece. `value` and `limit` in kg.
    Crushed,
    /// A piece that must stand on the floor does not.
    Floor,
    /// A pallet stands on goods that are no pallet. `value` is the share of its base on them.
    PalletBase,
    /// Pallets that stand on one another reach higher than the door. `value` and `limit` in mm.
    StackDoor,
    /// Goods for a later stop block goods for an earlier one.
    StopOrder,
    /// A group cannot be reached when it is its turn to be loaded.
    LoadOrder,
    /// Payload exceeded.
    Weight,
    /// Axle group over its limit.
    Axle,
    /// Steering or driven axle carries too little.
    AxleLight,
    /// Centre of gravity too far to one side. `value` and `limit` in mm.
    SideBalance,
    /// Centre of gravity too far from the middle lengthwise (containers).
    LengthBalance,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum Severity {
    Note,
    Warning,
    Error,
}

impl Turn {
    /// Allowed orientations of a piece, as (along the vehicle, across, up).
    pub fn orientations(self, [l, w, h]: [i32; 3]) -> Vec<[i32; 3]> {
        let all: &[[i32; 3]] = match self {
            Turn::Fixed => &[[l, w, h]],
            Turn::Upright => &[[l, w, h], [w, l, h]],
            Turn::Any => &[[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]],
        };
        let mut v: Vec<[i32; 3]> = Vec::with_capacity(all.len());
        for o in all {
            if !v.contains(o) {
                v.push(*o);
            }
        }
        v
    }
}

/// Whether a piece that is to lie like `o` can be carried in through a door of the given
/// clear width and height; `None` is a door as large as the hold. A piece that is too wide
/// may go in end first, but then it has to be turned inside. That takes goods that may be
/// turned, and a hold (`inside` wide) with room for their diagonal.
pub fn fits_door(door: Option<[i32; 2]>, inside: i32, turn: Turn, o: &[i32; 3]) -> bool {
    let Some([w, h]) = door else { return true };
    let square = |d: i32| d as i64 * d as i64;
    let can_turn = turn != Turn::Fixed && square(o[0]) + square(o[1]) <= square(inside);
    o[2] <= h && (o[1] <= w || (o[0] <= w && can_turn))
}

impl Load {
    /// Difference in height (mm) that counts as level for these goods: what the rules say,
    /// but always less than the thinnest piece is high. Otherwise what lies under that piece
    /// would seem to touch what lies on top of it.
    pub fn level(&self) -> i32 {
        let thinnest = self.items.iter().flat_map(|i| i.orientations()).map(|o| o[2]).min().unwrap_or(1);
        self.rules.level.min(thinnest.saturating_sub(1)).clamp(0, MOST_LEVEL)
    }
}

impl Item {
    /// Orientations allowed by `turn`, as (along the vehicle, across, up).
    pub fn orientations(&self) -> Vec<[i32; 3]> {
        self.turn.orientations(self.size)
    }

    pub fn volume_m3(&self) -> f64 {
        self.size.iter().map(|&d| d as f64 / 1000.0).product()
    }
}

impl Vehicle {
    /// Whether a piece with this orientation can be carried in through the doors, turned
    /// inside if need be.
    pub fn passes_door(&self, o: &[i32; 3]) -> bool {
        fits_door(self.door, self.inner[1], Turn::Any, o)
    }

    /// Whether a piece that is to lie like `o` gets in through the doors and has room inside.
    pub fn admits(&self, it: &Item, o: &[i32; 3]) -> bool {
        fits_door(self.door, self.inner[1], it.turn, o) && (0..3).all(|a| o[a] <= self.inner[a])
    }

    pub fn volume_m3(&self) -> f64 {
        self.inner.iter().map(|&d| d as f64 / 1000.0).product()
    }
}
