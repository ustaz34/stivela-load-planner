//! Published results of cargo securing, compared with the program: examples and quick
//! lashing tables of the EU guide and the CTU Code, examples of IRU, GDV, VDI and the
//! Luxembourg customs guide. Of the CTU Code's tables every sixth cell is here. The figures are
//! quoted for comparison and belong to their publishers (THIRD-PARTY.md).
//!
//!     cargo test -p loadplan-core --test secure_vectors -- --nocapture

use std::collections::BTreeMap;

use loadplan_core::secure::formulas::*;
use loadplan_core::secure::rules::*;
use serde_json::{Map, Value, json};

fn fixture() -> Value {
    serde_json::from_str(include_str!("secure_vectors.json")).unwrap()
}

/// Named inputs of one published result.
struct In<'a>(&'a Map<String, Value>);

impl In<'_> {
    fn get(&self, k: &str) -> f64 {
        self.0[k].as_f64().unwrap_or_else(|| panic!("{k} is not a number"))
    }
    fn or(&self, k: &str, other: f64) -> f64 {
        self.0.get(k).map_or(other, |v| v.as_f64().unwrap())
    }
    fn acc(&self) -> Acc {
        Acc { c: self.get("c"), cz: self.get("cz") }
    }
    fn direct(&self, lc: &str) -> Direct {
        Direct { n: self.or("n", 1.0), lc: self.get(lc), alpha: self.or("alpha_deg", 0.0), beta: self.or("beta_deg", 0.0) }
    }
    /// The CTU tables print the worst of several legs of the journey.
    fn worst(&self, f: impl Fn(Acc) -> Option<f64>) -> Option<f64> {
        let legs = self.0["modes"].as_array().unwrap();
        legs.iter().filter_map(|m| f(In(m.as_object().unwrap()).acc())).reduce(f64::min)
    }
}

/// What the program answers, or the reason why it has no such calculation.
fn answer(name: &str, inputs: &Map<String, Value>) -> Result<Option<f64>, &'static str> {
    let i = In(inputs);
    assert_eq!(i.or("mu_i", MU_ROWS), MU_ROWS);
    let fs = || 2.0 / i.get("fs");
    let parts = |join: fn(f64, f64) -> f64| {
        let all = i.0["parts"].as_array().unwrap().iter();
        all.filter_map(|p| answer(p["formula"].as_str().unwrap(), p["inputs"].as_object().unwrap()).unwrap()).reduce(join)
    };
    let count = || {
        topover_count(
            i.get("m_t"),
            i.get("bc_kN"),
            i.get("mu"),
            i.acc(),
            topover_grip(fs(), i.get("mu"), i.get("alpha_deg"), i.get("ft_kN")),
        )
    };
    Ok(match name {
        "stability" => Some((topple(i.get("d_m") / i.get("b_m"), i.acc()) < 0.0) as u8 as f64),
        // One source rounds g to 10.
        "blocking_mass" => blocked_mass(i.get("force_kN") * G / i.or("g_m_s2", G), i.get("mu"), i.acc()),
        "wall_capacity_daN" => Some(wall_force(i.get("share"), i.get("payload_kg") / 1000.0, None) * 100.0 * i.get("g_m_s2") / G),
        "wall_min_mu" => Some(wall_least_mu(i.get("wall_share"), i.acc())),
        "topover_sliding_mass" => topover_sliding_mass(i.get("n"), fs(), i.get("mu"), i.get("alpha_deg"), i.get("ft_kN"), i.acc()),
        "topover_sliding_count_raw" => Some(count()),
        "topover_sliding_count" => Some(whole(count()) as f64),
        "topover_tipping_mass" => {
            topover_tilting_mass(i.get("ratio"), i.acc(), i.get("n") * topover_press(fs(), i.get("alpha_deg"), i.get("ft_kN"), 1.0))
        }
        "topover_tipping_side_mass" => {
            let press = |ft| i.get("n") * topover_press(fs(), i.get("alpha_deg"), ft, i.get("rows"));
            topover_side_tilting_mass(i.get("rows") * i.get("hb_ratio"), i.get("cz"), press(i.get("stf_kN")), press(0.5 * i.get("lc_kN")))
        }
        "direct_sliding_mass" => direct_sliding_mass(i.direct("lc_kN"), i.get("mu"), i.get("f_mu"), i.acc()),
        "direct_tipping_mass" => direct_tilting_mass(i.direct("lc_kN"), i.get("ratio"), Acc { c: i.get("c_risk"), ..i.acc() }, i.acc()),
        "loop_sliding_mass" => loop_sliding_mass(i.get("pairs"), i.get("lc_kN"), i.get("mu"), i.get("f_mu"), i.acc()),
        "loop_tipping_mass" => {
            let (rows, cz) = (i.get("rows"), i.get("cz"));
            loop_tilting_mass(
                i.get("pairs"),
                i.get("lc_kN"),
                rows * i.get("hb_ratio"),
                rows,
                Acc { c: 0.5, cz },
                Acc { c: SIDE_TILT_SECOND, cz },
            )
        }
        "spring_sliding_mass" => spring_sliding_mass(i.direct("lc_kN"), i.get("mu"), i.get("f_mu"), i.acc()),
        "spring_tipping_mass" => spring_tilting_mass(i.direct("lc_kN"), i.get("hl_ratio"), i.acc()),
        "ctu_topover_sliding_mass" => {
            i.worst(|a| topover_sliding_mass(1.0, i.get("transfer"), i.get("mu"), i.get("alpha_deg"), i.get("pt_kN"), a))
        }
        "ctu_topover_tipping_mass" => {
            let rows = i.or("rows", 1.0);
            i.worst(|a| {
                topover_tilting_mass(rows * i.get("ratio"), a, topover_press(i.get("transfer"), i.get("alpha_deg"), i.get("pt_kN"), rows))
            })
        }
        "ctu_halfloop_sliding_mass" => i.worst(|a| loop_sliding_mass(i.get("pairs"), i.get("msl_kN"), i.get("mu"), i.get("f_mu"), a)),
        "ctu_halfloop_tipping_mass" => {
            let rows = i.or("rows", 1.0);
            i.worst(|a| loop_tilting_mass(i.get("pairs"), i.get("msl_kN"), rows * i.get("ratio"), rows, a, a))
        }
        "ctu_straight_sliding_mass" => {
            let angles = i.0["alpha_deg_options"].as_array().unwrap();
            let of = |alpha: &Value, a| {
                direct_sliding_mass(Direct { alpha: alpha.as_f64().unwrap(), ..i.direct("msl_kN") }, i.get("mu"), i.get("f_mu"), a)
            };
            i.worst(|a| angles.iter().filter_map(|x| of(x, a)).reduce(f64::min))
        }
        // The Code writes 0.25 where the angles of 60 degrees belong.
        "ctu_straight_tipping_mass" => {
            i.worst(|a| direct_tilting_mass(Direct { alpha: 60.0, beta: 60.0, ..i.direct("msl_kN") }, i.get("ratio"), a, a))
        }
        "ctu_spring_sliding_mass" => i.worst(|a| spring_sliding_mass(i.direct("msl_kN"), i.get("mu"), i.get("f_mu"), a)),
        "ctu_spring_tipping_mass" => i.worst(|a| spring_tilting_mass(i.direct("msl_kN"), i.get("ratio"), a)),
        "vdi_topover_count" => {
            let grip = topover_grip(i.get("k"), i.get("mu"), i.get("alpha_deg"), i.get("stf_daN") / 100.0);
            Some(whole(topover_count(i.get("m_kg") / 1000.0, 0.0, i.get("mu"), Acc { c: i.get("f"), cz: 1.0 }, grip)) as f64)
        }
        "sum_mass" => parts(|a, b| a + b),
        "min_mass" => parts(f64::min),
        "topover_angle" => Some(rise(i.get("attach_height_m"), (i.get("point_spacing_m") - i.get("load_width_m")) / 2.0)),
        "spring_alpha" | "spring_beta" => {
            let (alpha, beta) =
                spring_angles(i.or("attach_height_m", 0.0), i.get("set_back_m"), (i.get("point_spacing_m") - i.get("load_width_m")) / 2.0);
            Some(if name == "spring_alpha" { alpha } else { beta })
        }
        "nail_mass" => return Err("nailed battens are not planned by the program"),
        "stanchion_force" | "stanchion_mass" => return Err("stanchions are not planned by the program"),
        "ctu_battens_force" => return Err("timber battens are not planned by the program"),
        "bedding_length" | "bedding_square_beam" => return Err("strength of the floor under heavy pieces, not securing"),
        "inclination_angle" => return Err("angle of a practical tilt test on a test rig"),
        "cog_longitudinal" => return Err("a plain weighted mean, tested with the statistics of the load"),
        "table_mass" | "scale" => return Err("converts printed tables to other straps; the program calculates instead"),
        other => panic!("no such formula: {other}"),
    })
}

#[test]
fn published_examples() {
    let data = fixture();
    let (mut used, mut skipped) = (0, BTreeMap::<&str, Vec<String>>::new());
    for (name, list) in data["vectors"].as_object().unwrap() {
        for v in list.as_array().unwrap() {
            let id = v[0].as_str().unwrap();
            let got = match answer(name, v[1].as_object().unwrap()) {
                Ok(x) => x,
                Err(why) => {
                    skipped.entry(why).or_default().push(id.to_string());
                    continue;
                }
            };
            let want = v[2].as_bool().map_or_else(|| v[2].as_f64(), |b| Some(b as u8 as f64));
            let near = v[3].as_f64().unwrap_or(0.0) + 1e-9;
            assert!(
                matches!((got, want), (None, None)) || got.zip(want).is_some_and(|(a, b)| (a - b).abs() <= near),
                "{id} {name}: {got:?}, published {want:?}"
            );
            used += 1;
        }
    }
    let left: usize = skipped.values().map(Vec::len).sum();
    println!("{used} published examples used, {left} skipped");
    for (why, ids) in &skipped {
        println!("  {:3} {why}: {}", ids.len(), ids.join(" "));
    }
    assert_eq!((used, left), (195, 30));
}

/// Half of the last printed digit; the CTU tables round large values to two digits.
fn rounding(cell: &str) -> f64 {
    match cell.split_once('.') {
        Some((_, d)) => 0.5 * 10f64.powi(-(d.len() as i32)),
        None if cell.len() > 2 => 5.0,
        None => 0.5,
    }
}

#[test]
fn quick_lashing_tables() {
    let data = fixture();
    for (set, cells, cut, misprints) in [("eu", 383, 8, 1), ("ctu", 534, 0, 0)] {
        let (mut good, mut short, mut wrong) = (0, 0, vec![]);
        for t in data[set].as_array().unwrap() {
            let (id, name, by) = (t[0].as_str().unwrap(), t[1].as_str().unwrap(), t[3].as_str().unwrap());
            for (row, printed) in t[4].as_array().unwrap().iter().zip(t[6].as_array().unwrap()) {
                for (column, cell) in t[5].as_array().unwrap().iter().zip(printed.as_array().unwrap()) {
                    if cell == "" {
                        continue;
                    }
                    let mut inputs = t[2].as_object().unwrap().clone();
                    inputs.insert(by.to_string(), row.clone());
                    inputs.extend(column.as_object().unwrap().clone());
                    let Ok(got) = answer(name, &inputs) else {
                        // Nails: the only table of a method the program does not plan.
                        assert_eq!(name, "nail_mass");
                        continue;
                    };
                    match (got, cell.as_str()) {
                        (None, None) => good += 1,
                        (Some(a), Some(c)) => {
                            let b: f64 = c.parse().unwrap();
                            if (a - b).abs() <= rounding(c) + 1e-9 {
                                good += 1;
                            } else if a > b && a - b < 2.0 * rounding(c) {
                                short += 1;
                            } else {
                                wrong.push(format!("{id} {by} {row} {column}: {a:.3}, printed {c}"));
                            }
                        }
                        _ => wrong.push(format!("{id} {by} {row} {column}: {got:?}, printed {cell}")),
                    }
                }
            }
        }
        println!("{set}: {good} cells agree, {short} were cut off instead of rounded by the source, {} misprinted", wrong.len());
        for w in &wrong {
            println!("  {w}");
        }
        let nails: usize = data[set]
            .as_array()
            .unwrap()
            .iter()
            .filter(|t| t[1] == "nail_mass")
            .map(|t| t[6].as_array().unwrap().iter().map(|r| r.as_array().unwrap().iter().filter(|c| **c != "").count()).sum::<usize>())
            .sum();
        assert_eq!(good + short + wrong.len() + nails, cells);
        assert_eq!((short, wrong.len()), (cut, misprints), "{wrong:#?}");
    }
}

#[test]
fn figures_match_the_research() {
    let data = fixture();
    let friction = data["friction"].as_object().unwrap();
    assert_eq!(friction.len(), PAIRS.iter().filter(|p| p.mu.is_some()).count());
    for p in PAIRS.iter().filter(|p| p.mu.is_some()) {
        assert_eq!(friction[p.id], json!([p.mu, p.en]), "{}", p.id);
    }
    // Friction of moving goods, for VDI 2700: the source puts some surfaces in one line.
    let sliding = data["sliding"].as_object().unwrap();
    for p in PAIRS.iter().filter(|p| p.sliding.is_some()) {
        let line = match p.id {
            "sawn_wood__plywood" => "euro_pallet_film_plywood",
            "steel_crate__plywood" => "steel_box_pallet_film_plywood",
            "plastic_pallet__plywood" => "plastic_pallet_film_plywood",
            "pressed_wood__plywood" => "pressed_wood_pallet_film_plywood",
            "cardboard__cardboard" | "cardboard__wood_pallet" => "carton_carton_or_wood_pallet",
            "big_bag__wood_pallet" => "big_bag_wood_pallet",
            _ => "any_anti_slip_mat",
        };
        assert_eq!(p.sliding, sliding[line].as_f64(), "{}", p.id);
    }
    assert_eq!((PAIRS.iter().filter(|p| p.sliding.is_some()).count(), sliding.len()), (8, 7));

    let mut checked = 0;
    for a in data["accelerations"].as_array().unwrap() {
        let set = a[0].as_str().unwrap();
        let rules = match set {
            "EN12195-1:2010" => RuleSet::En,
            "CTU" => RuleSet::Ctu,
            s if s.starts_with("VDI") => RuleSet::Vdi,
            _ => continue, // roadside inspection and the withdrawn edition of 2003
        };
        let leg = match (a[1].as_str().unwrap(), a[2].as_str()) {
            ("road", _) => Leg::Road,
            ("rail" | "rail_combined", _) => Leg::Rail,
            ("sea", Some("A")) => Leg::SeaA,
            ("sea", Some("B")) => Leg::SeaB,
            _ => Leg::SeaC,
        };
        let dirs: &[Dir] = match a[3].as_str().unwrap() {
            "forward" => &[Dir::Front],
            "rearward" => &[Dir::Rear],
            "side" => &[Dir::Side],
            _ => &[Dir::Front, Dir::Rear],
        };
        let check = a[4].as_str().unwrap();
        // Side tilting on the road: every condition but the first uses the second figure.
        let second = ["tilting_topover_case_B", "tilting_direct_lashing", "tilting_loop_lashing"].contains(&check);
        let gross = match a[8].as_str() {
            Some("gross_mass_up_to_2.0_t") => 2_000.0,
            Some("gross_mass_2.0_to_3.5_t") => 3_500.0,
            _ => 40_000.0,
        };
        for &dir in dirs {
            for tilting in [false, true] {
                if (tilting && check == "sliding") || (!tilting && check.starts_with("tilting")) {
                    continue;
                }
                let d = rules.demand(leg, dir, tilting, gross);
                let c = if second { SIDE_TILT_SECOND } else { d.acc.c };
                // The table gives one figure for sliding; tilting to the side is asked with 0.7.
                if rules == RuleSet::Vdi && tilting && dir == Dir::Side {
                    assert_eq!(c, 0.7);
                    continue;
                }
                assert_eq!((Some(c), Some(d.acc.cz)), (a[5].as_f64(), a[6].as_f64()), "{a}");
                if let Some(fs) = a[7].as_f64() {
                    assert_eq!(d.fs, Some(fs), "{a}");
                    assert_eq!(d.transfer, 2.0 / fs);
                }
                checked += 1;
            }
        }
    }
    assert!(checked > 50, "{checked}");

    // The walls the program offers, one by one.
    let walls = data["walls"].as_array().unwrap();
    let find = |code: &str, wall: &str, share: f64| {
        walls
            .iter()
            .find(|w| w[0] == code && w[1] == wall && w[3].as_f64() == Some(share))
            .unwrap_or_else(|| panic!("{code} {wall} {share}"))
    };
    for w in &WALLS {
        let (code, front, side, rear) = match w.id {
            "xl" => ("XL", "front", "side", "rear"),
            "dropL" => ("L", "front", "side_lower_boards", "rear"),
            "container" => ("konteyner", "front_and_door", "side", "front_and_door"),
            "swap" => ("swap body", "front_and_rear", "side", "front_and_rear"),
            "none" => ("belgesiz", "any", "any", "any"),
            // Not in the table of the bodies but in a rule of its own, with DIN 75410-3.
            "van" => {
                assert_eq!((w.front, w.side, w.rear), (0.5, 0.0, 0.0));
                continue;
            }
            _ => ("L", "front", "side", "rear"),
        };
        assert_eq!(find(code, front, w.front)[4].as_f64(), w.front_most, "{}", w.id);
        assert_eq!(find(code, rear, w.rear)[4].as_f64(), w.rear_most, "{}", w.id);
        find(code, side, w.side);
    }
}
