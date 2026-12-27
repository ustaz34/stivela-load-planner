//! Goods put around others that are in place already, by the planner or by the advisor. The
//! independent checker has to find the result as sound as a plan made in one go.

use crate::kit::*;
use loadplan_core::advise::{fill_up, fill_up_mixed, with_extras};
use loadplan_core::model::*;
use loadplan_core::planner::Planner;
use loadplan_core::real;
use loadplan_core::verify;

/// Realistic loads, each with another combination of the rules for what may stand on what.
fn loads() -> Vec<Load> {
    let mut loads = real::loads(7);
    for (k, l) in loads.iter_mut().enumerate() {
        l.rules.support = [1.0, 0.75, 0.5][k % 3];
        l.rules.level = [0, 4, 15, 40][k % 4];
        l.rules.gap = [0, 8][k / 12 % 2];
        // What stands already may be too heavy for an axle as it is.
        l.rules.use_axles = false;
    }
    loads
}

#[test]
fn a_load_that_was_started_is_finished_by_the_same_rules() {
    for l in loads() {
        let first = planned(&l, 0, 200).vehicles.swap_remove(0);
        // In loading order any number of groups can stand on their own.
        for part in [first.groups.len() / 3, first.groups.len() * 2 / 3] {
            let started = Loaded { fleet: first.fleet, groups: first.groups[..part].to_vec() };
            let mut p = Planner::with_loaded(l.clone(), vec![started], 0).unwrap();
            while p.plan().is_none() {
                run(&mut p, 200);
            }
            let plan = p.plan().unwrap();
            assert_eq!(real::faults(&l, plan), Vec::<String>::new(), "{} with {part} groups in place, {:?}", l.name, l.rules);
        }
    }
}

#[test]
fn goods_that_still_fit_follow_the_same_rules() {
    let mut n = 0;
    for mut l in loads() {
        let first = planned(&l, 0, 200).vehicles.pop().unwrap();
        let more = fill_up_mixed(&l, &first, 10);
        let full = with_extras(&l, &first, &more);
        for e in &more {
            n += e.qty;
            // Nobody has ordered them yet.
            l.items[e.item as usize].qty += e.qty;
        }
        let plan = Plan { vehicles: vec![full], left: vec![] };
        let wrong: Vec<String> = real::faults(&l, &plan).into_iter().filter(|f| f.starts_with("vehicle")).collect();
        assert_eq!(wrong, Vec::<String>::new(), "{}, {:?}", l.name, l.rules);
    }
    assert!(n > 1_000, "{n}");
}

/// Room kept between goods must not make them carry more.
#[test]
fn a_gap_does_not_make_goods_stronger() {
    // Two boxes on top weigh 21 kg, 5 % more than the lowest one takes.
    let boxes = Item { top_load: Some(20.0), turn: Turn::Upright, ..item([300, 300, 100], 10.5, 1) };
    let mut l = load(vec![boxes], vehicle([300, 300, 300]));
    for gap in [0, 10] {
        l.rules.gap = gap;
        let one = plan(vec![group(0, [0; 3], [300 + gap, 300 + gap, 100], [1, 1, 1])]);
        let more = fill_up(&l, &one, 50);
        assert_eq!(more.iter().map(|e| e.qty).sum::<u32>(), 1, "with a gap of {gap} mm");
        l.items[0].qty = 2;
        assert!(verify::check(&l, &with_extras(&l, &one, &more)).iter().all(|i| i.code != IssueCode::Crushed));
    }
}
