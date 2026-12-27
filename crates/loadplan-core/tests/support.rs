//! What may stand on what: overhang and surfaces that are only nearly level.

use loadplan_core::engine::{EngineInput, EngineItem, Growth, Params, Placement, Solver, Support};

/// Loads as much as possible into a hold of one cubic metre. The first `low` boxes have to
/// stand on the floor.
fn load(boxes: &[[i32; 3]], low: usize, support: Support, level: i32) -> Vec<Placement> {
    let input = EngineInput {
        door: None,
        size: [1000, 1000, 1000],
        blocked: vec![],
        fixed: vec![],
        items: boxes
            .iter()
            .enumerate()
            .map(|(i, b)| EngineItem { weight: 10.0, floor_only: i < low, ..EngineItem::plain(vec![*b], 1) })
            .collect(),
        max_weight: f64::INFINITY,
        support,
        level,
        growth: Growth::FrontWall,
        limits: vec![],
        spare_length: 0,
    };
    let mut s = Solver::new(input, Params::default());
    s.step(|r| r > 2_000);
    s.best().placements
}

#[test]
fn a_box_hangs_over_as_far_as_the_rule_allows() {
    // Either box finds only four fifths of its base on the other.
    let boxes = [[800, 1000, 500], [1000, 800, 500]];
    assert_eq!(load(&boxes, 0, Support::Full, 0).len(), 1);
    assert_eq!(load(&boxes, 0, Support::Ratio(0.85), 0).len(), 1);
    assert_eq!(load(&boxes, 0, Support::Ratio(0.8), 0).len(), 2);
}

#[test]
fn a_box_with_its_middle_on_the_edge_would_fall() {
    // The second box is twice as long as the first one and wants to lie on it.
    let boxes = [[400, 1000, 500], [800, 1000, 500]];
    assert_eq!(load(&boxes, 1, Support::Ratio(0.5), 0).len(), 1);
    let boxes = [[402, 1000, 500], [800, 1000, 500]];
    assert_eq!(load(&boxes, 1, Support::Ratio(0.5), 0).len(), 2);
}

#[test]
fn one_box_lies_across_two_with_a_gap_between_them() {
    // The lower two are 950 wide together and the last box is 990 wide.
    let boxes = [[1000, 600, 600], [1000, 350, 600], [1000, 990, 400]];
    assert_eq!(load(&boxes, 2, Support::Full, 0).len(), 2);
    assert_eq!(load(&boxes, 2, Support::Ratio(0.96), 0).len(), 2);
    let all = load(&boxes, 2, Support::Ratio(0.94), 0);
    assert_eq!(all.len(), 3);
    assert!(all.iter().any(|p| p.item == 2 && p.pos[2] == 600));
}

#[test]
fn tops_that_differ_by_a_few_millimetres_are_one_surface() {
    let boxes = [[1000, 500, 500], [1000, 500, 494], [1000, 700, 490]];
    assert_eq!(load(&boxes, 0, Support::Full, 0).len(), 2);
    assert_eq!(load(&boxes, 0, Support::Full, 5).len(), 2);
    let all = load(&boxes, 0, Support::Full, 6);
    assert_eq!(all.len(), 3);
    let top = all.iter().find(|p| p.item == 2).unwrap();
    assert_eq!(top.pos[2], 500, "it rests on the higher one");
}

#[test]
fn a_box_on_the_lower_part_of_a_surface_keeps_its_real_height() {
    // The small box fits on the lower one alone and must not float at the height of the other.
    let boxes = [[1000, 500, 500], [1000, 500, 494], [1000, 500, 506]];
    let all = load(&boxes, 0, Support::Full, 10);
    assert_eq!(all.len(), 3);
    let top = all.iter().find(|p| p.pos[2] > 0).unwrap();
    let below = all.iter().find(|p| p.pos[2] == 0 && p.pos[1] == top.pos[1]).unwrap();
    assert_eq!(top.pos[2], below.dim[2]);
}
