//! Axle loads from the position of the centre of gravity.
//!
//! The vehicle is a beam on two supports. For a semi-trailer these are the kingpin and
//! the trailer axle group; the kingpin load is then shared by the steering and the driven
//! axle of the tractor in the same way.

use crate::engine::Limit;
use crate::model::{AxleGroup, AxleLoad, Axles, Vehicle, VehicleKind};

/// One support written as a linear function of payload `W` and moment `M`.
struct Line {
    group: AxleGroup,
    x: f64,
    axles: u32,
    tare: f64,
    per_kg: f64,
    per_moment: f64,
    max: f64,
}

/// Empty for a vehicle without axle data, and for data that describes no vehicle, such as
/// both supports in one place.
fn lines(v: &Vehicle) -> Vec<Line> {
    let stands = match v.axles {
        Axles::None => false,
        Axles::Semi { kingpin, group, wheelbase, .. } => group > kingpin && wheelbase > 0.0,
        Axles::Rigid { front, rear, .. } => rear > front,
    };
    let mut lines = if stands { supports(v) } else { Vec::new() };
    if lines.iter().any(|l| ![l.x, l.tare, l.per_kg, l.per_moment, l.max].iter().all(|n| n.is_finite())) {
        lines.clear();
    }
    lines
}

fn supports(v: &Vehicle) -> Vec<Line> {
    match v.axles {
        Axles::None => Vec::new(),
        Axles::Semi {
            kingpin,
            group,
            wheelbase,
            fifth,
            tare_steer,
            tare_drive,
            tare_group,
            max_steer,
            max_drive,
            max_group,
            tare_kingpin,
            max_kingpin,
            max_gross,
            group_axles,
            drive_axles,
            ..
        } => {
            let span = group - kingpin;
            // Reaction at the kingpin: W * (group - x) / span.
            let (kw, km) = (group / span, -1.0 / span);
            let (gw, gm) = (-kingpin / span, 1.0 / span);
            let front = fifth / wheelbase;
            let mut v = vec![
                Line {
                    group: AxleGroup::Steer,
                    x: kingpin + fifth - wheelbase,
                    axles: 1,
                    tare: tare_steer,
                    per_kg: kw * front,
                    per_moment: km * front,
                    max: max_steer,
                },
                Line {
                    group: AxleGroup::Drive,
                    x: kingpin + fifth,
                    axles: drive_axles,
                    tare: tare_drive,
                    per_kg: kw * (1.0 - front),
                    per_moment: km * (1.0 - front),
                    max: max_drive,
                },
                Line {
                    group: AxleGroup::Trailer,
                    x: group,
                    axles: group_axles,
                    tare: tare_group,
                    per_kg: gw,
                    per_moment: gm,
                    max: max_group,
                },
            ];
            if let Some(max) = max_kingpin {
                v.push(Line { group: AxleGroup::Kingpin, x: kingpin, axles: 0, tare: tare_kingpin, per_kg: kw, per_moment: km, max });
            }
            v.push(Line {
                group: AxleGroup::Gross,
                x: 0.0,
                axles: drive_axles.saturating_add(group_axles).saturating_add(1),
                tare: tare_steer + tare_drive + tare_group,
                per_kg: 1.0,
                per_moment: 0.0,
                max: max_gross,
            });
            v
        }
        Axles::Rigid { front, rear, tare_front, tare_rear, max_front, max_rear, max_gross, front_axles, rear_axles, .. } => {
            let span = rear - front;
            vec![
                Line {
                    group: AxleGroup::Front,
                    x: front,
                    axles: front_axles,
                    tare: tare_front,
                    per_kg: rear / span,
                    per_moment: -1.0 / span,
                    max: max_front,
                },
                Line {
                    group: AxleGroup::Rear,
                    x: rear,
                    axles: rear_axles,
                    tare: tare_rear,
                    per_kg: -front / span,
                    per_moment: 1.0 / span,
                    max: max_rear,
                },
                Line {
                    group: AxleGroup::Gross,
                    x: 0.0,
                    axles: front_axles.saturating_add(rear_axles),
                    tare: tare_front + tare_rear,
                    per_kg: 1.0,
                    per_moment: 0.0,
                    max: max_gross,
                },
            ]
        }
    }
}

/// Load on every axle group for a payload of `weight` kg with its centre of gravity `x`
/// millimetres behind the front wall.
pub fn loads(v: &Vehicle, weight: f64, x: f64) -> Vec<AxleLoad> {
    let m = weight * x;
    lines(v)
        .into_iter()
        .map(|l| AxleLoad {
            group: l.group,
            x: l.x,
            axles: l.axles,
            empty: l.tare,
            load: l.tare + l.per_kg * weight + l.per_moment * m,
            max: l.max,
        })
        .collect()
}

/// Whether the axle data, if there is any, describes a vehicle that is legal when empty.
pub fn is_sound(v: &Vehicle) -> bool {
    let l = lines(v);
    v.axles == Axles::None || (!l.is_empty() && l.iter().all(|l| l.tare >= 0.0 && l.tare < l.max))
}

/// Heaviest payload that keeps the gross weight legal as well.
pub fn payload(v: &Vehicle) -> f64 {
    let gross = lines(v).into_iter().find(|l| l.group == AxleGroup::Gross);
    gross.map_or(v.payload, |l| v.payload.min(l.max - l.tare))
}

/// What to aim for, in the form the packing engine understands: no axle over its maximum,
/// the least share on the driven axles, the rule for the centre of gravity in containers.
pub fn limits(v: &Vehicle) -> Vec<Limit> {
    maxima(v).into_iter().chain(least_drive(v)).chain(middle(v)).collect()
}

/// Share of an axle's maximum that is left free where that costs nothing, because goods rarely
/// weigh exactly what a list says. Our own mark, `SPARE` in web/src/ui/balance/statics.ts too.
const SPARE: f64 = 0.02;

/// [`limits`] with that share to spare on every axle whose load depends on where the goods stand.
pub fn easy_limits(v: &Vehicle) -> Vec<Limit> {
    let all = lines(v);
    // What the law allows a tractor as a whole comes as a maximum for its kingpin.
    let tractor: f64 = all.iter().filter(|l| matches!(l.group, AxleGroup::Steer | AxleGroup::Drive)).map(|l| l.tare).sum();
    let spare = |l: &Line| match l.group {
        _ if l.per_moment == 0.0 => 0.0,
        AxleGroup::Kingpin => SPARE * (l.max - l.tare + tractor),
        _ => SPARE * l.max,
    };
    let easy = all.iter().filter(|l| l.group != AxleGroup::Gross).map(|l| Limit { max: l.max - spare(l), ..Limit::from(l) });
    easy.chain(least_drive(v)).chain(middle(v)).collect()
}

/// What a load must keep to under all circumstances. A container may be up to 10 % off its
/// middle if there is no better way. On the other hand no axle may be lifted off the road,
/// which only a badly placed load does.
pub fn hard_limits(v: &Vehicle) -> Vec<Limit> {
    let l = lines(v);
    let mut hard = maxima(v);
    hard.extend(near_middle(v, 0.10));
    // Without the weight of the empty vehicle there is no telling when an axle lifts off.
    if l.iter().any(|l| l.group == AxleGroup::Gross && l.tare > 0.0) {
        hard.extend(l.iter().filter(|l| !matches!(l.group, AxleGroup::Gross | AxleGroup::Kingpin)).map(|l| Limit {
            base: -l.tare,
            per_kg: -l.per_kg,
            per_moment: -l.per_moment,
            max: 0.0,
        }));
    }
    hard
}

/// No axle over its maximum.
fn maxima(v: &Vehicle) -> Vec<Limit> {
    lines(v).into_iter().filter(|l| l.group != AxleGroup::Gross).map(|l| Limit::from(&l)).collect()
}

impl From<&Line> for Limit {
    fn from(l: &Line) -> Self {
        Limit { base: l.tare, per_kg: l.per_kg, per_moment: l.per_moment, max: l.max }
    }
}

/// How far below the share of the empty vehicle a load may take the driven axles before it
/// counts as making things worse: a tenth of a percent of the total weight.
const NO_WORSE: f64 = 0.001;

/// Least share of the total weight on the driven axles that a load is held to. It is the one in
/// the data of the vehicle, unless the empty vehicle misses that already, as some rigs do. Then
/// the load is only held to leaving the share about where it is: no load can be asked to mend
/// what the vehicle breaks by itself, and one light carton breaks nothing.
pub fn drive_share(v: &Vehicle) -> Option<f64> {
    let share = match v.axles {
        Axles::Semi { least_drive, .. } | Axles::Rigid { least_drive, .. } if least_drive > 0.0 => least_drive,
        _ => return None,
    };
    let l = lines(v);
    let all = l.iter().find(|l| l.group == AxleGroup::Gross)?;
    let d = l.iter().find(|l| matches!(l.group, AxleGroup::Drive | AxleGroup::Rear))?;
    let empty = d.tare / all.tare;
    // Without the weight of the empty vehicle there is no share to speak of.
    Some(if all.tare > 0.0 && empty < share { (empty - NO_WORSE).max(0.0) } else { share })
}

/// The driven axles carry at least a given share of the total weight, see [`drive_share`]. What
/// is missing counts as much as the same weight too much on them.
pub fn least_drive(v: &Vehicle) -> Option<Limit> {
    let share = drive_share(v)?;
    let l = lines(v);
    let all = l.iter().find(|l| l.group == AxleGroup::Gross)?;
    let d = l.iter().find(|l| matches!(l.group, AxleGroup::Drive | AxleGroup::Rear))?;
    Some(Limit { base: d.max + share * all.tare - d.tare, per_kg: share - d.per_kg, per_moment: -d.per_moment, max: d.max })
}

/// CTU Code: the centre of gravity of the goods lies within 5 % of the container's length
/// around the middle, whatever the container stands on. Forward limit first.
pub fn middle(v: &Vehicle) -> Vec<Limit> {
    near_middle(v, 0.05)
}

/// The violation is measured as a fraction of the length.
fn near_middle(v: &Vehicle, share: f64) -> Vec<Limit> {
    if v.kind != VehicleKind::Container {
        return Vec::new();
    }
    // sum(w * (x / length - 0.5)) <= share * W has no constant part, so it is scaled by a
    // nominal weight of one tonne to stay linear with a constant right hand side.
    let (length, nominal) = (v.inner[0] as f64, 1000.0);
    vec![
        Limit { base: nominal, per_kg: 0.5 - share, per_moment: -1.0 / length, max: nominal },
        Limit { base: nominal, per_kg: -(0.5 + share), per_moment: 1.0 / length, max: nominal },
    ]
}

/// Payload that is legal with the centre of gravity at `x`: the load distribution curve
/// printed on trailer data sheets.
pub fn payload_at(v: &Vehicle, x: f64) -> f64 {
    let mut best = v.payload;
    for l in lines(v) {
        let k = l.per_kg + l.per_moment * x;
        if k > 1e-9 {
            best = best.min((l.max - l.tare) / k);
        }
    }
    best.max(0.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Body;

    fn semi() -> Vehicle {
        Vehicle {
            id: "semi".into(),
            name: "13.6 m".into(),
            kind: VehicleKind::Semi,
            inner: [13_600, 2_480, 2_700],
            door: None,
            payload: 25_000.0,
            tare: 6_500.0,
            blocked: vec![],
            axles: Axles::Semi {
                kingpin: 1_600.0,
                group: 9_300.0,
                wheelbase: 3_800.0,
                fifth: 600.0,
                tare_steer: 5_300.0,
                tare_drive: 4_300.0,
                tare_group: 4_900.0,
                max_steer: 8_000.0,
                max_drive: 11_500.0,
                max_group: 24_000.0,
                tare_kingpin: 1_780.0,
                max_kingpin: Some(12_000.0),
                max_gross: 40_000.0,
                group_axles: 3,
                drive_axles: 1,
                least_drive: 0.0,
            },
            body: Body::default(),
        }
    }

    #[test]
    fn supports_carry_exactly_the_whole_weight() {
        let v = semi();
        for (w, x) in [(0.0, 0.0), (24_000.0, 6_800.0), (10_000.0, 2_000.0), (18_000.0, 12_000.0)] {
            let a = loads(&v, w, x);
            let sum: f64 = a.iter().filter(|l| l.axles > 0 && l.group != AxleGroup::Gross).map(|l| l.load).sum();
            let gross = a.iter().find(|l| l.group == AxleGroup::Gross).unwrap().load;
            assert!((sum - gross).abs() < 1e-6, "{sum} {gross}");
            assert!((gross - 14_500.0 - w).abs() < 1e-6);
        }
    }

    #[test]
    fn weight_to_spare_is_counted_for_the_tractor_as_a_whole() {
        let mut v = semi();
        if let Axles::Semi { max_kingpin, least_drive, .. } = &mut v.axles {
            // 18 t for the tractor: what its 9.6 t leave, and the part of the trailer in them.
            (*max_kingpin, *least_drive) = (Some(18_000.0 - 9_600.0 + 1_780.0), 0.25);
        }
        let spare: Vec<f64> = limits(&v).iter().zip(easy_limits(&v)).map(|(l, e)| (l.max - e.max).round()).collect();
        // Steering, driven, trailer, kingpin; nothing for the least share on the driven axle.
        assert_eq!(spare, [160.0, 230.0, 480.0, 360.0, 0.0]);
    }

    #[test]
    fn a_load_over_the_axle_group_rests_on_it_alone() {
        let a = loads(&semi(), 10_000.0, 9_300.0);
        assert!((a[2].load - 14_900.0).abs() < 1e-6);
        assert!((a[0].load - 5_300.0).abs() < 1e-6 && (a[1].load - 4_300.0).abs() < 1e-6);
    }

    #[test]
    fn payload_curve_touches_the_limits() {
        let v = semi();
        for x in (1_000..13_000).step_by(500) {
            let x = x as f64;
            let w = payload_at(&v, x);
            let tight = loads(&v, w, x).iter().any(|l| (l.load - l.max).abs() < 1e-6) || (w - v.payload).abs() < 1e-6;
            let over = loads(&v, w, x).iter().any(|l| l.load > l.max + 1e-6);
            assert!(tight && !over, "x {x} w {w}");
        }
    }

    /// Load tables printed in the data sheets of the Krone Box Liner eL40 and eLTU5 chassis
    /// (05/2021). Two rows gave the empty weights; the 45 ft row is an independent check.
    #[test]
    fn agrees_with_published_load_tables() {
        // Empty on kingpin and group; load, its centre behind the kingpin; loaded on both.
        for (pin0, group0, w, behind, pin1, group1) in [
            (1_161.0, 3_739.0, 36_500.0, 5_146.0, 14_420.0, 26_980.0),
            (1_395.0, 4_205.0, 32_000.0, 4_906.0, 13_970.0, 23_630.0),
            (1_395.0, 4_205.0, 32_500.0, 5_668.0, 11_110.0, 26_990.0),
        ] {
            let mut v = semi();
            let Axles::Semi { kingpin, group, tare_group, tare_kingpin, .. } = &mut v.axles else { unreachable!() };
            (*kingpin, *group, *tare_group, *tare_kingpin) = (866.0, 866.0 + 8_081.7, group0, pin0);
            let a = loads(&v, w, 866.0 + behind);
            let of = |g: AxleGroup| a.iter().find(|l| l.group == g).unwrap().load;
            assert!((of(AxleGroup::Kingpin) - pin1).abs() < 15.0, "kingpin {}", of(AxleGroup::Kingpin));
            assert!((of(AxleGroup::Trailer) - group1).abs() < 15.0, "group {}", of(AxleGroup::Trailer));
        }
    }

    #[test]
    fn containers_keep_their_weight_near_the_middle() {
        for axles in [Axles::None, semi().axles] {
            let v = Vehicle { kind: VehicleKind::Container, axles, inner: [12_032, 2_352, 2_698], ..semi() };
            let l = limits(&v);
            let ok = |x: f64| l.iter().all(|k| k.at(15_000.0, 15_000.0 * x) <= k.max + 1e-6);
            assert!(ok(6_016.0) && ok(6_016.0 + 600.0) && ok(6_016.0 - 600.0));
            assert!(!ok(6_016.0 + 620.0) && !ok(6_016.0 - 620.0));
        }
        assert!(middle(&semi()).is_empty());
    }

    /// A chassis with a 20 foot box at its end: 3,682 of 14,839 kg on the driven axle, 24.8 %.
    #[test]
    fn an_empty_vehicle_below_the_share_is_not_the_loads_fault() {
        let mut v = semi();
        v.kind = VehicleKind::Container;
        v.inner = [5_898, 2_348, 2_385];
        let Axles::Semi { kingpin, group, fifth, tare_steer, tare_drive, tare_group, tare_kingpin, least_drive, .. } = &mut v.axles else {
            unreachable!()
        };
        (*kingpin, *group, *fifth, *least_drive) = (-2_866.0, 5_216.0, 770.0, 0.25);
        (*tare_steer, *tare_drive, *tare_group, *tare_kingpin) = (5_369.0, 3_682.0, 5_788.0, 2_012.0);
        let empty = 3_682.0 / 14_839.0;
        assert!((drive_share(&v).unwrap() - (empty - 0.001)).abs() < 1e-12);
        let l = super::least_drive(&v).unwrap();
        let broken = |w: f64, x: f64| l.at(w, w * x) > l.max + 1e-6;
        // One carton anywhere, and a load that keeps the share or raises it, break nothing.
        for x in [300.0, 2_949.0, 5_600.0] {
            assert!(!broken(12.0, x), "{x}");
        }
        assert!(!broken(20_000.0, 0.0));
        // A full load spread over the box takes the share down to 19 %.
        assert!(broken(20_000.0, 2_949.0));
        // With a vehicle that keeps the quarter when empty, the quarter is what counts.
        assert_eq!(drive_share(&semi()), None);
        let Axles::Semi { least_drive, tare_drive, .. } = &mut v.axles else { unreachable!() };
        (*least_drive, *tare_drive) = (0.25, 4_500.0);
        assert_eq!(drive_share(&v), Some(0.25));
    }

    #[test]
    fn driven_axles_carry_their_share() {
        let mut v = semi();
        assert_eq!(limits(&v).len(), 4);
        let Axles::Semi { least_drive, .. } = &mut v.axles else { unreachable!() };
        *least_drive = 0.25;
        let l = limits(&v)[4];
        for w in [500.0, 8_000.0, 24_000.0] {
            for x in (500..13_000).step_by(250) {
                let a = loads(&v, w, x as f64);
                let of = |g: AxleGroup| a.iter().find(|l| l.group == g).unwrap().load;
                let missing = 0.25 * of(AxleGroup::Gross) - of(AxleGroup::Drive);
                assert!((l.at(w, w * x as f64) - l.max - missing).abs() < 1e-6, "{w} {x}");
            }
        }
    }
}
