//! Cargo securing of a loaded vehicle: what the walls hold, how many top-over straps the
//! rest needs, where they go, and what changes when goods have been unloaded.
//!
//! Every requirement is a [`Check`]: goods that push, the wall they push against and the
//! hold of one strap. The number of straps is the smallest that satisfies all of them, and
//! the checks are part of the answer, so that the calculation can be followed by hand.

pub mod formulas;
pub mod looks;
pub mod rules;
mod shape;
mod solve;

use serde::{Deserialize, Serialize};

use crate::model::{Axles, Item, Kind, Load, Vehicle, VehicleKind, VehiclePlan};
use rules::*;
use shape::Shape;
use solve::Case;
pub(crate) use solve::{FILL, TIGHT};

/// Below this angle a top-over strap does not press the goods down: EU guide p. 83.
pub const FLAT: f64 = 30.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Floor {
    #[default]
    Plywood,
    Aluminium,
    Steel,
}

impl Floor {
    /// Friction pair of pallets and crates of sawn wood on this floor.
    fn under_wood(self) -> &'static str {
        match self {
            Floor::Plywood => "sawn_wood__plywood",
            Floor::Aluminium => "sawn_wood__grooved_aluminium",
            Floor::Steel => "sawn_wood__stainless_steel",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mats {
    #[default]
    None,
    Floor,
    /// Under the goods and between the tiers.
    All,
}

/// What the user decides about vehicle, journey and equipment.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Options {
    /// `None`: EN 12195-1 over 3.5 t, the CTU Code for containers, VDI 2700 up to 3.5 t.
    pub rules: Option<RuleSet>,
    /// Empty: the road; for containers also the open sea.
    pub legs: Vec<Leg>,
    /// A name from [`WALLS`], `own` for the three shares below, or empty for the vehicle's.
    pub walls: String,
    pub front: f64,
    pub side: f64,
    pub rear: f64,
    /// Shares the certificate states for goods only 800 mm high.
    pub low_front: f64,
    pub low_side: f64,
    /// Certificate after the 2006 edition of EN 12642: walls of code L count only when goods
    /// reach their whole height.
    pub old: bool,
    /// Test load `P` of the certificate in kg. 0, or far from the payload, as if from another
    /// vehicle of the fleet: the payload.
    pub test_load: f64,
    /// Surfaces on the floor: a name from [`PAIRS`], `own` for `mu`, or empty for the kind of
    /// goods on this floor.
    pub pair: String,
    pub mu: f64,
    pub floor: Floor,
    pub clean: bool,
    pub mats: Mats,
    /// Standard tension force and lashing capacity of one strap, daN.
    pub stf: f64,
    pub lc: f64,
    /// Strength of a lashing point, daN, at most twice what the standard asks for. 0: just that.
    pub point: f64,
    /// The straps hook into a perforated side frame or a lashing rail instead of into the rings
    /// of EN 12640. Curtain trailers and trucks only.
    pub frame: bool,
    /// Certified force of load bars or a net behind the goods, daN.
    pub bar: f64,
    /// Straps around the front of goods that the front wall does not hold, at most two.
    pub loops: u32,
    /// Voids closed with pallets, timber or dunnage bags.
    pub fill_front: bool,
    pub fill_side: bool,
    pub fill_rear: bool,
}

impl Default for Options {
    /// Swept floor and the weakest strap in common use (EU guide p. 31).
    fn default() -> Self {
        Options {
            rules: None,
            legs: vec![],
            walls: String::new(),
            front: 0.0,
            side: 0.0,
            rear: 0.0,
            low_front: 0.0,
            low_side: 0.0,
            old: false,
            test_load: 0.0,
            pair: String::new(),
            mu: 0.3,
            floor: Floor::Plywood,
            clean: true,
            mats: Mats::None,
            stf: 250.0,
            lc: 1_600.0,
            point: 0.0,
            frame: false,
            bar: 0.0,
            loops: 0,
            fill_front: false,
            fill_side: false,
            fill_rear: false,
        }
    }
}

// ------------------------------------------------------------------ answer

/// Lengths in mm, masses in kg, forces in kN; tension and strap figures in daN.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Securing {
    pub rules: RuleSet,
    pub legs: Vec<Leg>,
    pub walls: Strength,
    pub floor: Floor,
    /// Test load `P` the wall shares refer to.
    pub test_load: f64,
    /// Tension the calculation uses, half of the lashing capacity, which counts against
    /// tilting at 0.6 g, and the strength of the lashing points.
    pub ft: f64,
    pub half: f64,
    pub point: f64,
    /// Pairs of lashing points that can be counted on: those a vehicle built to EN 12640 has at
    /// least, or the straps a perforated side frame takes on each side.
    pub pairs: u32,
    /// Whether the count is that of a side frame.
    pub frame: bool,
    /// As loaded, then after every stop that takes goods from this vehicle.
    pub states: Vec<State>,
    /// Straps that have to be on board: the most any state needs.
    pub most: u32,
    pub advice: Vec<Advice>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Strength {
    pub id: String,
    pub front: f64,
    pub side: f64,
    pub rear: f64,
    pub front_most: Option<f64>,
    pub rear_most: Option<f64>,
    pub tall: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    /// Stops already unloaded.
    pub after: u32,
    /// Goods in the hold, as indices into `VehiclePlan::groups`.
    pub groups: Vec<u32>,
    pub kg: f64,
    pub count: u32,
    pub by: Reason,
    /// Straps each reason would ask for by itself.
    pub counts: Vec<(Reason, u32)>,
    /// The goods bear this number of straps.
    pub bearable: bool,
    /// Walls hold the goods on all four sides.
    pub enclosed: bool,
    pub front: Wall,
    pub rear: Wall,
    pub sections: Vec<SectionInfo>,
    pub checks: Vec<Check>,
    pub straps: Vec<Strap>,
    /// Tension every strap must keep on the road.
    pub tension: f64,
    /// Force a bar or net behind the last goods would have to take, instead of straps.
    pub bar: f64,
    pub loops: Vec<Loop>,
    pub cross: Vec<Cross>,
    pub notes: Vec<Note>,
}

impl State {
    /// Straps over the goods hold them: the goods bear them, they press downwards, and there
    /// is no push that any number of them leaves over.
    fn holds(&self) -> bool {
        let plan: Vec<u32> = self.sections.iter().map(|s| s.count).collect();
        self.bearable && !self.notes.iter().any(|n| n.code == NoteCode::Flat) && !self.checks.iter().any(|c| c.short(&plan))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Reason {
    Front,
    Side,
    Rear,
    TiltFront,
    TiltSide,
    TiltRear,
    /// One strap for every second row at least, with edge profiles (CTU Code p. 251).
    Spread,
    /// One strap for every 4 t of goods that are not blocked all round (EU guide p. 71).
    Least,
    /// Two on goods that stand free.
    Pair,
    None,
}

/// A wall, and what the goods make of it.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wall {
    pub why: Why,
    /// Share of the test load that counts for these goods.
    pub share: f64,
    /// Force the goods can count on.
    pub force: f64,
    /// Void between goods and wall; at the sides all voids across together.
    pub gap: i32,
    /// Height up to which goods touch the wall, and the height its strength is tested with.
    pub height: i32,
    pub least: i32,
    /// Part of the width in contact.
    pub width: f64,
}

impl Wall {
    /// The goods stand against it, however strong it is.
    fn stands(&self) -> bool {
        !matches!(self.why, Why::Gap | Why::Narrow)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Why {
    Holds,
    /// Goods lower than in the wall test; the certificate states a share for them.
    Part,
    /// The wall has no strength of its own.
    Weak,
    Gap,
    /// Contact on less than half of the width: too much force on one spot.
    Narrow,
    /// Goods lower than in the wall test, and nothing stated for them.
    Low,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SectionInfo {
    pub from: i32,
    pub to: i32,
    pub kg: f64,
    pub top: i32,
    pub rows: u32,
    pub items: Vec<u32>,
    pub side: Wall,
    /// Blocked all round, so that the straps the walls make unnecessary may be left out.
    pub enclosed: bool,
    /// Friction factor on the floor, and the angle of the straps.
    pub mu: f64,
    pub alpha: f64,
    pub count: u32,
    pub by: Reason,
    /// Straps the goods can bear, when they say so.
    pub bear: Option<u32>,
    /// Length of the edge profile that spreads a strap over enough pieces, 0 for none.
    pub profile: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kinds {
    /// All goods on the floor.
    Slide,
    /// Goods from the height `z` upwards on what is below them.
    Upper,
    Tilt,
}

/// What holds goods besides straps over them.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum By {
    None,
    Wall,
    Bar,
    Loops,
}

/// One requirement with everything needed to repeat it by hand.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub kind: Kinds,
    pub dir: Dir,
    pub leg: Leg,
    pub c: f64,
    pub cz: f64,
    pub fs: Option<f64>,
    pub transfer: f64,
    /// Side tilting counted with 0.6 g and half of the lashing capacity.
    pub second: bool,
    /// Lowest goods it is about; for tilting the height of the centre of gravity.
    pub z: i32,
    /// Sections that push together, the one at the wall first.
    pub members: Vec<Member>,
    /// Force that is left after friction, and what takes the first part of it.
    pub need: f64,
    pub by: By,
    pub wall: f64,
    /// Straps this check asks for by itself, and the force the planned straps hold.
    pub count: u32,
    pub hold: f64,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Member {
    pub section: u32,
    pub kg: f64,
    pub mu: f64,
    pub alpha: f64,
    /// Tilting: height of the centre of gravity over its distance from the edge in the worst
    /// stack, and stacks side by side.
    pub slender: f64,
    pub rows: u32,
    pub need: f64,
    /// Force one strap in this section holds.
    pub grip: f64,
}

/// Straps around the front of goods, both ends drawn back to the rails (spring lashing).
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Loop {
    pub n: u32,
    pub section: u32,
    pub alpha: f64,
    pub beta: f64,
    /// Capacity of one leg that counts, daN.
    pub lc: f64,
    /// Part of the friction factor that counts.
    pub f_mu: f64,
    pub path: Vec<[i32; 3]>,
}

/// Diagonal lashings instead of straps over the top, and the capacity each of them needs, daN.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cross {
    pub section: u32,
    pub kg: f64,
    pub dir: Dir,
    pub leg: Leg,
    pub tilts: bool,
    pub c: f64,
    pub cz: f64,
    pub mu: f64,
    pub slender: f64,
    pub alpha: f64,
    pub beta: f64,
    /// Four, one at each corner; eight, two at each corner, when one of four would ask more
    /// of a lashing point than it holds; 0 when eight would too, and `lc` is that of four.
    pub lashings: u32,
    pub lc: f64,
    pub f_mu: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Strap {
    pub x: i32,
    pub section: u32,
    pub alpha: f64,
    /// `[y, z]` from the left rail over the goods to the right rail.
    pub path: Vec<[i32; 2]>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub code: NoteCode,
    pub sections: Vec<u32>,
    pub value: f64,
    /// For `Beside`: the straps that go over the part of the load the note is about.
    #[serde(skip_serializing_if = "is_zero")]
    pub need: u32,
}

fn is_zero(n: &u32) -> bool {
    *n == 0
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum NoteCode {
    /// Straps run flatter than 30 degrees: top-over lashing does not work.
    Flat,
    /// The goods do not bear the straps they need.
    Crush,
    /// Loose cartons under straps: the tension fades when they give way.
    Soft,
    /// Stable at 0.5 g, unstable at 0.6 g.
    NearTilt,
    /// Friction factor assumed because no table lists the pair of surfaces.
    Assumed,
    /// Voids along the vehicle between the goods, in mm.
    Hollow,
    /// More straps than pairs of lashing points.
    Points,
    /// Fewer than that, but more than the pairs that lie beside these sections.
    Beside,
    /// Standard tension above half of the lashing capacity.
    Tension,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Advice {
    pub id: Measure,
    /// Straps on board with this change, which then hold the load.
    pub most: u32,
    pub bearable: bool,
    /// The vehicle has lashing points for these straps, beside the goods they go over.
    pub fits: bool,
    /// Force for bars, daN; number of loops.
    pub value: f64,
}

/// Cheapest first.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Measure {
    Sweep,
    FillFront,
    FillRear,
    FillSide,
    Mats,
    MatsAll,
    Loops,
    Bar,
    Ratchet,
    Xl,
}

// ------------------------------------------------------------------ calculation

/// `None` when the plan does not fit the shipment.
pub fn secure(load: &Load, plan: &VehiclePlan, o: &Options) -> Option<Securing> {
    let v = &load.fleet.get(plan.fleet as usize)?.vehicle;
    if plan.groups.iter().any(|g| g.item as usize >= load.items.len() || g.unit.iter().any(|&u| u < 1) || g.n.contains(&0)) {
        return None;
    }
    let mut shapes: Vec<(u32, Vec<u32>, Shape)> = Vec::new();
    let last = load.items.iter().map(|i| i.stop).max().unwrap_or(0).min(load.stops.len() as u32);
    for after in 0..=last {
        let left: Vec<u32> =
            (0..plan.groups.len() as u32).filter(|&i| load.items[plan.groups[i as usize].item as usize].stop >= after).collect();
        if left.is_empty() || shapes.last().is_some_and(|s| s.1.len() == left.len()) {
            continue;
        }
        let groups: Vec<_> = left.iter().map(|&i| plan.groups[i as usize]).collect();
        shapes.push((after, left, Shape::new(&load.items, v, &groups)));
    }
    let run = |o: &Options| -> (u32, bool, Vec<State>) {
        let case = Case::new(&load.items, v, o);
        let states: Vec<State> = shapes.iter().map(|(after, left, s)| case.state(*after, left, s)).collect();
        (states.iter().map(|s| s.count).max().unwrap_or(0), states.iter().all(State::holds), states)
    };
    let case = Case::new(&load.items, v, o);
    let (most, held, states) = run(o);
    let mut advice: Vec<Advice> = Vec::new();
    for (id, value, changed) in measures(o, &case, &states) {
        let (n, b, after) = run(&changed);
        let fits = after.iter().all(|s| !s.notes.iter().any(|n| matches!(n.code, NoteCode::Points | NoteCode::Beside)));
        let better = b && (!held || n < most);
        // A second loop has to be worth more than the first.
        if better && advice.last().is_none_or(|a| a.id != id || n < a.most) {
            advice.retain(|a| a.id != id);
            advice.push(Advice { id, most: n, bearable: b, fits, value });
        }
    }
    let w = case.walls;
    Some(Securing {
        rules: case.rules,
        walls: Strength {
            id: w.id.into(),
            front: w.front,
            side: w.side,
            rear: w.rear,
            front_most: w.front_most,
            rear_most: w.rear_most,
            tall: w.tall,
        },
        floor: o.floor,
        test_load: case.p * 1_000.0,
        ft: case.ft * 100.0,
        half: case.half * 100.0,
        point: case.point,
        pairs: case.pairs(),
        frame: case.frame,
        legs: case.legs,
        states,
        most,
        advice,
    })
}

/// Changes worth trying for this load, cheapest first.
fn measures(o: &Options, case: &Case, states: &[State]) -> Vec<(Measure, f64, Options)> {
    let mut out = Vec::new();
    let mut offer = |on: bool, id, value, change: &dyn Fn(&mut Options)| {
        if on {
            let mut o = o.clone();
            change(&mut o);
            out.push((id, value, o));
        }
    };
    let gap = |w: &Wall| w.why == Why::Gap && w.gap <= FILL;
    let bar = states.iter().map(|s| s.bar).fold(0.0, f64::max);
    let tiers = states.iter().flat_map(|s| &s.checks).any(|c| c.kind == Kinds::Upper);
    offer(!o.clean, Measure::Sweep, 0.0, &|o| o.clean = true);
    offer(states.iter().any(|s| gap(&s.front)), Measure::FillFront, 0.0, &|o| o.fill_front = true);
    offer(states.iter().any(|s| gap(&s.rear)), Measure::FillRear, 0.0, &|o| o.fill_rear = true);
    offer(states.iter().flat_map(|s| &s.sections).any(|s| gap(&s.side)), Measure::FillSide, 0.0, &|o| o.fill_side = true);
    offer(o.mats == Mats::None && o.clean, Measure::Mats, 0.0, &|o| o.mats = Mats::Floor);
    offer(o.mats != Mats::All && o.clean && tiers, Measure::MatsAll, 0.0, &|o| o.mats = Mats::All);
    let front = states.iter().any(|s| s.front.force <= 0.0);
    for n in (o.loops + 1)..=2 {
        offer(front, Measure::Loops, n as f64, &|o| o.loops = n);
    }
    // Bars that lock into rails are certified for up to 2,000 daN (EU guide p. 34).
    offer(bar > o.bar && bar <= 2_000.0, Measure::Bar, bar, &|o| o.bar = bar);
    offer(o.stf < 500.0, Measure::Ratchet, 500.0, &|o| (o.stf, o.lc) = (500.0, o.lc.max(2_500.0)));
    let xl = WALLS.iter().any(|w| w.id == "xl" && w.fits(case.v.kind) && *w != case.walls);
    offer(case.rules == RuleSet::En && xl, Measure::Xl, 0.0, &|o| o.walls = "xl".into());
    out
}
