//! The equations of cargo securing as pure functions.
//!
//! Masses are tonnes, forces kilonewtons (1 kN = 100 daN), angles degrees. Functions that
//! answer "how many tonnes does this hold" return `None` when nothing has to be held.
//! Numbers of equations are those of EN 12195-1:2010; the CTU Code and VDI 2700 use the same
//! mechanics and differ in the accelerations and in `transfer`, the part of a top-over
//! strap's tension that presses the goods down: `2 / fs` for EN 12195-1 (both legs, divided
//! by the safety factor), 1.8 for the other two. `slender` is the height of the centre of
//! gravity over its distance from the tilting edge: H/B for a single unit, N·H/B for N rows
//! side by side under one strap.

pub const G: f64 = 9.81;
/// Friction that remains once goods move, as a part of the friction factor (clause 5.1).
pub const F_MU: f64 = 0.75;
/// Friction between rows of goods side by side (clause 5.5.4).
pub const MU_ROWS: f64 = 0.25;
const EPS: f64 = 1e-9;

/// Horizontal and vertical acceleration, as fractions of g.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Acc {
    pub c: f64,
    pub cz: f64,
}

/// Direct lashings of one kind: how many, the lashing capacity of one, its angles to the
/// floor (`alpha`) and to the direction it works in (`beta`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Direct {
    pub n: f64,
    pub lc: f64,
    pub alpha: f64,
    pub beta: f64,
}

fn sin(deg: f64) -> f64 {
    deg.to_radians().sin()
}
fn cos(deg: f64) -> f64 {
    deg.to_radians().cos()
}
fn per(hold: f64, need: f64) -> Option<f64> {
    (need > EPS).then(|| hold / need)
}

/// Force left per tonne after friction has done its part. Not positive: no sliding.
pub fn slip(mu: f64, a: Acc) -> f64 {
    G * (a.c - mu * a.cz)
}

/// Force per tonne that lifts goods over their lower edge. Not positive: no tilting (Eq. 3).
pub fn topple(slender: f64, a: Acc) -> f64 {
    G * (a.c * slender - a.cz)
}

/// Whole straps; forgives the last digit of a calculation that comes out even.
pub fn whole(n: f64) -> u32 {
    (n - EPS).ceil().clamp(0.0, 1e6) as u32
}

// ------------------------------------------------------------------ blocking

/// Force of a wall that carries `share` of the test load `p`, up to `most` (EN 12642).
pub fn wall_force(share: f64, p: f64, most: Option<f64>) -> f64 {
    (share * p * G).min(most.unwrap_or(f64::INFINITY))
}

/// Eq. 7: mass that a blocking force holds.
pub fn blocked_mass(force: f64, mu: f64, a: Acc) -> Option<f64> {
    per(force, slip(mu, a))
}

/// Friction factor that lets a wall hold its full test load.
pub fn wall_least_mu(share: f64, a: Acc) -> f64 {
    (a.c - share) / a.cz
}

// ------------------------------------------------------------------ top-over lashing

/// What one top-over strap holds against sliding (right side of Eq. 10).
pub fn topover_grip(transfer: f64, mu: f64, alpha: f64, ft: f64) -> f64 {
    transfer * mu * sin(alpha) * ft
}

/// What one top-over strap holds against tilting, with friction between `rows` rows.
pub fn topover_press(transfer: f64, alpha: f64, ft: f64, rows: f64) -> f64 {
    transfer * ft * (sin(alpha) + MU_ROWS * (rows - 1.0))
}

/// The same with the force that really presses the rows together. The equation takes all of
/// the tension for it, which is true for vertical straps; an inclined one pulls outwards
/// with `ft·cosα` at the edge, so `ft·(1 − cosα)` is left.
pub fn topover_press_inclined(transfer: f64, alpha: f64, ft: f64, rows: f64) -> f64 {
    transfer * ft * (sin(alpha) + MU_ROWS * (rows - 1.0) * (1.0 - cos(alpha)))
}

pub fn topover_sliding_mass(n: f64, transfer: f64, mu: f64, alpha: f64, ft: f64, a: Acc) -> Option<f64> {
    per(n * topover_grip(transfer, mu, alpha, ft), slip(mu, a))
}

/// Eq. 11 solved for the number of straps: friction, a blocking force and straps together.
pub fn topover_count(m: f64, block: f64, mu: f64, a: Acc, grip: f64) -> f64 {
    (m * slip(mu, a) - block).max(0.0) / grip
}

/// Eq. 14 (to the side) and 15 (forwards and backwards), one condition; 16 and 17 with rows.
pub fn topover_tilting_mass(slender: f64, a: Acc, press: f64) -> Option<f64> {
    per(press, topple(slender, a))
}

/// Tilting to the side on the road is asked with 0.5 g and then counted twice, with 0.5 g
/// against the standard tension and with 0.6 g against half of the capacity. The smaller
/// mass counts.
pub fn topover_side_tilting_mass(slender: f64, cz: f64, press_stf: f64, press_half_lc: f64) -> Option<f64> {
    let first = topover_tilting_mass(slender, Acc { c: 0.5, cz }, press_stf)?;
    let second = topover_tilting_mass(slender, Acc { c: 0.6, cz }, press_half_lc)?;
    Some(first.min(second))
}

// ------------------------------------------------------------------ direct lashing

/// Force in the direction of the acceleration that direct lashings hold (Eq. 20 and 22).
pub fn direct_grip(d: Direct, mu: f64, f_mu: f64) -> f64 {
    d.n * d.lc * (f_mu * mu * sin(d.alpha) + cos(d.alpha) * cos(d.beta))
}

/// Sliding is asked with the full friction factor, the force is found with the reduced one.
fn moving(hold: f64, mu: f64, f_mu: f64, a: Acc) -> Option<f64> {
    (slip(mu, a) > EPS).then(|| hold / slip(f_mu * mu, a))
}

pub fn direct_sliding_mass(d: Direct, mu: f64, f_mu: f64, a: Acc) -> Option<f64> {
    moving(direct_grip(d, mu, f_mu), mu, f_mu, a)
}

/// `risk` is the condition the question is asked with; the EN asks with 0.5 g to the side
/// and counts with 0.6 g.
pub fn direct_tilting_mass(d: Direct, slender: f64, risk: Acc, a: Acc) -> Option<f64> {
    per(1.0, topple(slender, risk))?;
    per(d.n * d.lc * cos(d.alpha) * cos(d.beta) * (slender + 1.0), topple(slender, a))
}

/// Eq. 22 solved for the force in one of four diagonal lashings, two of which work.
pub fn diagonal_force(m: f64, mu: f64, f_mu: f64, alpha: f64, beta: f64, a: Acc) -> f64 {
    m * slip(f_mu * mu, a).max(0.0) / direct_grip(Direct { n: 2.0, lc: 1.0, alpha, beta }, mu, f_mu)
}

/// Eq. 30: pairs of loops, each leg once around the goods.
pub fn loop_sliding_mass(pairs: f64, lc: f64, mu: f64, f_mu: f64, a: Acc) -> Option<f64> {
    moving(pairs * lc * (1.0 + f_mu * mu), mu, f_mu, a)
}

pub fn loop_tilting_mass(pairs: f64, lc: f64, slender: f64, rows: f64, risk: Acc, a: Acc) -> Option<f64> {
    per(1.0, topple(slender, risk))?;
    per(pairs * lc * (1.0 + MU_ROWS * (rows - 1.0)), topple(slender, a))
}

/// Eq. 35: a strap around the front or the rear of the goods, both ends drawn back.
pub fn spring_sliding_mass(d: Direct, mu: f64, f_mu: f64, a: Acc) -> Option<f64> {
    direct_sliding_mass(Direct { n: 2.0 * d.n, ..d }, mu, f_mu, a)
}

/// Force a spring lashing at the upper edge takes off goods that tilt, at the height of
/// their centre of gravity.
pub fn spring_tilting_force(d: Direct) -> f64 {
    4.0 * d.n * d.lc * cos(d.alpha) * cos(d.beta)
}

pub fn spring_tilting_mass(d: Direct, slender: f64, a: Acc) -> Option<f64> {
    per(spring_tilting_force(d) * slender, topple(slender, a))
}

// ------------------------------------------------------------------ friction factors

/// Clause 6.1: the friction factor is the mean of the measured static value times 0.925 and
/// the measured dynamic value divided by 0.925.
pub fn friction_from_tests(resting: f64, moving: f64) -> f64 {
    (0.925 * resting + moving / 0.925) / 2.0
}

/// Annex B and CTU Code annex 10: friction factor from the angle at which goods start to
/// slide on a tilted floor, mean of the middle three of five tests.
pub fn friction_from_tilt(angle: f64) -> f64 {
    0.925 * angle.to_radians().tan()
}

// ------------------------------------------------------------------ angles

/// Angle of a strap that rises `height` over a horizontal distance `out`.
pub fn rise(height: f64, out: f64) -> f64 {
    height.atan2(out.max(0.0)).to_degrees()
}

/// Angles of a spring lashing fixed `back` behind the edge it holds and `out` beside the
/// goods: to the floor, and to the length of the vehicle.
pub fn spring_angles(height: f64, back: f64, out: f64) -> (f64, f64) {
    (rise(height, back.hypot(out)), rise(out, back))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Two of four diagonal lashings work in one direction, so the force found for a mass
    /// must be the capacity with which two direct lashings hold it.
    #[test]
    fn diagonal_force_is_the_inverse_of_the_direct_lashing() {
        let a = Acc { c: 0.8, cz: 1.0 };
        for (alpha, beta, mu) in [(35.0, 30.0, 0.3), (45.0, 45.0, 0.45), (20.0, 50.0, 0.2)] {
            let lc = diagonal_force(10.0, mu, F_MU, alpha, beta, a);
            let m = direct_sliding_mass(Direct { n: 2.0, lc, alpha, beta }, mu, F_MU, a).unwrap();
            assert!((m - 10.0).abs() < 1e-9, "{m}");
        }
    }

    #[test]
    fn friction_factor_from_measurements() {
        // Equal static and dynamic readings change the value by less than half a percent.
        assert!((friction_from_tests(0.4, 0.4) - 0.4 * (0.925 + 1.0 / 0.925) / 2.0).abs() < 1e-12);
        assert!((friction_from_tilt(24.0) - 0.925 * 24f64.to_radians().tan()).abs() < 1e-12);
        assert_eq!(whole(3.0 + 1e-12), 3);
        assert_eq!(whole(3.01), 4);
        assert_eq!(whole(0.0), 0);
    }
}
