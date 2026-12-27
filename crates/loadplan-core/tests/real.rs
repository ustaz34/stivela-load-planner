//! Every realistic load ends in a plan that can be loaded as it is.

use loadplan_core::model::Rules;
use loadplan_core::planner::{Phase, Planner};
use loadplan_core::real;

/// Plans a load for a fixed number of steps, so the result does not depend on the machine.
fn plan(load: &loadplan_core::model::Load, seed: u64, slices: u32) -> loadplan_core::model::Plan {
    let mut p = Planner::new(load.clone(), seed).unwrap();
    for _ in 0..slices {
        let mut calls = 0;
        let r = p.step(|| {
            calls += 1;
            calls >= 16
        });
        if r.phase == Phase::Done {
            break;
        }
    }
    p.plan().cloned().unwrap_or_default()
}

fn all_sound(seed: u64, slices: u32, rules: impl Fn(&mut Rules)) {
    for mut load in real::loads(seed) {
        rules(&mut load.rules);
        let plan = plan(&load, seed, slices);
        assert!(!plan.vehicles.is_empty(), "{}: no plan", load.name);
        let bad = real::faults(&load, &plan);
        assert!(bad.is_empty(), "set {seed}, {}: {} faults, first: {}", load.name, bad.len(), bad[0]);
    }
}

#[test]
fn realistic_loads_give_sound_plans() {
    all_sound(1, 60, |_| {});
    all_sound(7, 60, |_| {});
}

#[test]
fn goods_that_stick_out_stay_supported() {
    all_sound(1, 30, |r| r.support = 0.75);
    all_sound(7, 30, |r| (r.support, r.gap) = (0.6, 10));
}

#[test]
fn nearly_level_tops_carry_goods_together() {
    all_sound(1, 30, |r| r.level = 10);
    all_sound(7, 30, |r| (r.level, r.support) = (25, 0.8));
}
