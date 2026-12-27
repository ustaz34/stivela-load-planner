//! Every issue code once on each side of its limit.

use crate::kit::*;
use IssueCode::*;
use Severity::*;
use loadplan_core::model::*;
use loadplan_core::verify;

/// A hold of 1000 x 600 x 500 and cubes of 100.
fn cubes() -> Load {
    load(vec![item([100; 3], 10.0, 1000)], vehicle([1000, 600, 500]))
}

const ONE: [u32; 3] = [1; 3];
const CUBE: [i32; 3] = [100; 3];

#[test]
fn a_tight_stack_is_fine() {
    assert_eq!(found(&cubes(), &[group(0, [0; 3], CUBE, [10, 6, 5])]), []);
}

#[test]
fn outside() {
    let l = cubes();
    for (pos, by) in [
        ([-1, 0, 0], 1),
        ([0, -7, 0], 7),
        ([901, 0, 0], 1),
        ([0, 520, 0], 20),
        ([5_000, 0, 0], 4_100),
        ([i32::MAX, 0, 0], (1 << 28) - 1000),
        ([i32::MIN, 0, 0], 1 << 28),
    ] {
        assert_eq!(found(&l, &[group(0, pos, CUBE, ONE)]), [(Outside, Error, vec![0], by as f64, 0.0)], "{pos:?}");
    }
    assert_eq!(found(&l, &[group(0, [900, 500, 0], CUBE, ONE)]), []);
    // Only the last row sticks out.
    assert_eq!(found(&l, &[group(0, [30, 0, 0], CUBE, [10, 6, 5])]), [(Outside, Error, vec![0], 30.0, 0.0)]);
}

#[test]
fn overlap() {
    let l = cubes();
    let two = |pos| found(&l, &[group(0, [100, 100, 0], CUBE, ONE), group(0, pos, CUBE, ONE)]);
    assert_eq!(two([200, 100, 0]), []);
    assert_eq!(two([199, 100, 0]), [(Overlap, Error, vec![0, 1], 1.0, 0.0)]);
    assert_eq!(two([100, 195, 0]), [(Overlap, Error, vec![0, 1], 5.0, 0.0)]);
    // One inside the other: the way out counts, not what they share.
    assert_eq!(two([100, 100, 0]), [(Overlap, Error, vec![0, 1], 100.0, 0.0)]);
    // Touching along an edge is not sharing room.
    assert_eq!(two([200, 200, 0]), []);
}

#[test]
fn less_gap_than_asked_for_is_a_warning() {
    let mut l = cubes();
    l.rules.gap = 10;
    let room = [110, 110, 100];
    let two = |pos| {
        // The one further inside goes in first, or the loading order would be wrong as well.
        let mut g = [group(0, [200, 200, 0], room, ONE), group(0, pos, room, ONE)];
        g.sort_by_key(|g| g.pos[0]);
        found(&l, &g)
    };
    assert_eq!(two([310, 200, 0]), []);
    for (pos, air) in [([304, 200, 0], 4.0), ([200, 309, 0], 9.0), ([100, 200, 0], 0.0), ([303, 306, 0], 6.0), ([97, 306, 0], 6.0)] {
        assert_eq!(two(pos), [(Overlap, Warning, vec![0, 1], air, 10.0)], "{pos:?}");
    }
    assert_eq!(two([299, 200, 0]), [(Overlap, Error, vec![0, 1], 1.0, 0.0)]);
    // A plan made before the gap was asked for: right size, too close.
    assert_eq!(found(&l, &[group(0, [0; 3], CUBE, [3, 3, 2])]), [(Overlap, Warning, vec![0], 0.0, 10.0)]);
    // The last piece needs no gap towards the wall.
    assert_eq!(found(&l, &[group(0, [890, 490, 0], room, ONE)]), []);
    assert_eq!(found(&l, &[group(0, [900, 500, 0], room, ONE)]), []);
    assert_eq!(found(&l, &[group(0, [901, 500, 0], room, ONE)]), [(Outside, Error, vec![0], 1.0, 0.0)]);
}

#[test]
fn blocked() {
    let mut l = cubes();
    // An arch, and entries that describe nothing.
    l.fleet[0].vehicle.blocked = vec![[400, 0, 0, 200, 50, 80], [0, 0, 0, 0, 600, 500], [500, 500, 0, -500, -500, 100]];
    let one = |pos| found(&l, &[group(0, pos, CUBE, ONE)]);
    assert_eq!(one([300, 0, 0]), []);
    assert_eq!(one([400, 50, 0]), []);
    assert_eq!(one([310, 0, 0]), [(Blocked, Error, vec![0], 10.0, 0.0)]);
    assert_eq!(one([450, 40, 0]), [(Blocked, Error, vec![0], 10.0, 0.0)]);
    // Nothing may stand on it either.
    assert_eq!(one([400, 0, 80]), [(Support, Error, vec![0], 0.0, 1.0)]);
}

#[test]
fn too_many() {
    let mut l = cubes();
    l.items[0].qty = 7;
    let a = group(0, [0; 3], CUBE, [4, 1, 1]);
    assert_eq!(found(&l, &[a, group(0, [400, 0, 0], CUBE, [3, 1, 1])]), []);
    assert_eq!(found(&l, &[a, group(0, [400, 0, 0], CUBE, [4, 1, 1])]), [(TooMany, Error, vec![0, 1], 8.0, 7.0)]);
    // An item nobody knows still takes up room.
    let ghost = [group(0, [0; 3], CUBE, ONE), group(9, [50, 0, 0], CUBE, ONE)];
    assert_eq!(found(&l, &ghost), [(Overlap, Error, vec![0, 1], 50.0, 0.0), (TooMany, Error, vec![1], 1.0, 0.0)]);
}

#[test]
fn absurd_plans_are_refused_without_a_panic() {
    let l = cubes();
    let huge = group(0, [0; 3], CUBE, [u32::MAX; 3]);
    assert_eq!(found(&l, &[huge]), [(TooMany, Error, vec![0], u64::MAX as f64, 500_000.0)]);
    let odd = [
        group(0, [i32::MIN; 3], [i32::MIN; 3], [3; 3]),
        group(0, [i32::MAX; 3], [i32::MAX; 3], [3; 3]),
        group(0, [0; 3], [0; 3], [2; 3]),
        group(0, [0; 3], CUBE, [0, 5, 5]),
    ];
    let bad: Vec<_> = found(&l, &odd).into_iter().filter(|i| i.0 == Orientation).map(|i| i.2).collect();
    assert_eq!(bad, [[0], [1], [2]]);
    let nowhere = VehiclePlan { fleet: 5, ..plan(vec![group(0, [0; 3], CUBE, ONE)]) };
    assert_eq!(verify::check(&l, &nowhere)[0].code, Outside);
    assert_eq!(found(&l, &[]), []);
}

/// A sliver as wide as the coordinates go, far from a tiny piece: the cells the checker
/// sorts pieces into then have to be wider than the coordinates.
#[test]
fn a_piece_far_wider_than_all_others_is_looked_at_without_a_panic() {
    let groups = [group(0, [0; 3], [1, 100_000, 1], ONE), group(0, [131_064, 0, 0], [5, 1 << 28, 1], ONE)];
    assert!(!found(&cubes(), &groups).is_empty());
}

#[test]
fn orientation() {
    let size = [300, 200, 100];
    let lies = |turn, unit| {
        let l = load(vec![Item { turn, ..item(size, 1.0, 10) }], vehicle([1000, 600, 500]));
        found(&l, &[group(0, [0; 3], unit, ONE)]).is_empty()
    };
    let ways = [[300, 200, 100], [200, 300, 100], [300, 100, 200], [100, 300, 200], [200, 100, 300], [100, 200, 300]];
    let count = |turn| ways.iter().filter(|&&w| lies(turn, w)).count();
    assert_eq!((count(Turn::Fixed), count(Turn::Upright), count(Turn::Any)), (1, 2, 6));
    assert!(lies(Turn::Fixed, ways[0]) && lies(Turn::Upright, ways[1]));
    // A piece of another size.
    let l = load(vec![item(size, 1.0, 10)], vehicle([1000, 600, 500]));
    assert_eq!(found(&l, &[group(0, [0; 3], [300, 200, 101], ONE)]), [(Orientation, Error, vec![0], 0.0, 0.0)]);
}

#[test]
fn door_opening() {
    let through = |door: [i32; 2], turn, size: [i32; 3]| {
        let v = Vehicle { door: Some(door), ..vehicle([5000, 2000, 2400]) };
        let l = load(vec![Item { turn, ..item(size, 1.0, 10) }], v);
        let f = found(&l, &[group(0, [0; 3], size, ONE)]);
        f.first().map(|i| (i.0, i.3, i.4))
    };
    assert_eq!(through([1500, 2200], Turn::Upright, [800, 1500, 2200]), None);
    assert_eq!(through([1500, 2200], Turn::Upright, [800, 1500, 2201]), Some((Door, 2201.0, 2200.0)));
    // Too wide as it stands, but there is room to turn it inside: the diagonal is 1887.
    assert_eq!(through([1500, 2200], Turn::Upright, [1000, 1600, 500]), None);
    assert_eq!(through([1500, 2200], Turn::Fixed, [1000, 1600, 500]), Some((Door, 1600.0, 1500.0)));
    // Goes in end first and then cannot be turned in a hold of 2000.
    assert_eq!(through([1500, 2200], Turn::Upright, [1400, 1600, 500]), Some((Door, 2127.0, 2000.0)));
    assert_eq!(through([1500, 2200], Turn::Upright, [1700, 1600, 500]), Some((Door, 1600.0, 1500.0)));
}

#[test]
fn support() {
    let l = load(vec![item(CUBE, 1.0, 100), item([200, 200, 100], 1.0, 100)], vehicle([1000, 600, 500]));
    let flat = [200, 200, 100];
    let on = |feet: &[[i32; 2]], pos: [i32; 2]| {
        let mut g: Vec<Group> = feet.iter().map(|f| group(0, [f[0], f[1], 0], CUBE, ONE)).collect();
        g.push(group(1, [pos[0], pos[1], 100], flat, ONE));
        found(&l, &g).into_iter().filter(|i| i.0 == Support).map(|i| (i.1, i.3)).next()
    };
    let four = [[200, 200], [300, 200], [200, 300], [300, 300]];
    assert_eq!(on(&four, [200, 200]), None);
    assert_eq!(on(&four, [202, 200]), Some((Warning, 0.99)));
    assert_eq!(on(&four, [298, 200]), Some((Warning, 0.51)));
    // From here on the middle is no longer above anything.
    assert_eq!(on(&four, [300, 200]), Some((Error, 0.5)));
    assert_eq!(on(&four, [350, 200]), Some((Error, 0.25)));
    assert_eq!(on(&four, [500, 200]), Some((Error, 0.0)));
    // Two supports: half the base on opposite edges or corners holds, side by side does not.
    assert_eq!(on(&[[100, 200], [300, 200], [100, 300], [300, 300]], [150, 200]), Some((Warning, 0.5)));
    assert_eq!(on(&[[200, 200], [300, 300]], [200, 200]), Some((Warning, 0.5)));
    assert_eq!(on(&[[200, 200], [300, 200]], [200, 200]), Some((Error, 0.5)));
    // Three legs whose outline just misses the middle.
    assert_eq!(on(&[[110, 110], [390, 110]], [200, 200]), Some((Error, 0.005)));
    // One millimetre of air is as good as none.
    let lifted = [group(0, [0; 3], CUBE, ONE), group(0, [0, 0, 101], CUBE, ONE)];
    assert_eq!(found(&l, &lifted), [(Support, Error, vec![1], 0.0, 1.0)]);
}

#[test]
fn goods_may_stick_out_as_far_as_the_rules_allow() {
    let on = |support: f64, x: i32| {
        let mut l = load(vec![item(CUBE, 1.0, 100), item([200, 200, 100], 1.0, 100)], vehicle([1000, 600, 500]));
        l.rules.support = support;
        let feet = [[200, 200], [300, 200], [200, 300], [300, 300]].map(|f| group(0, [f[0], f[1], 0], CUBE, ONE));
        found(&l, &[&feet[..], &[group(1, [x, 200, 100], [200, 200, 100], ONE)]].concat())
    };
    assert_eq!(on(0.75, 250), []);
    assert_eq!(on(0.75, 251), [(Support, Warning, vec![4], 0.745, 0.75)]);
    // What loses its balance falls, whatever the rules say.
    assert_eq!(on(0.5, 299), []);
    assert_eq!(on(0.5, 300), [(Support, Error, vec![4], 0.5, 0.5)]);
    assert_eq!(on(-3.0, 299), []);
    assert_eq!(on(-3.0, 300), [(Support, Error, vec![4], 0.5, 0.0)]);
    // A rule that makes no sense asks for everything.
    for odd in [f64::NAN, 7.0] {
        assert_eq!(on(odd, 200), []);
        assert_eq!(on(odd, 201), [(Support, Warning, vec![4], 0.995, 1.0)]);
    }
}

#[test]
fn tops_of_nearly_the_same_height_are_one_surface() {
    // A plank across a cube and a box that is four millimetres lower.
    let low = Item { turn: Turn::Upright, ..item([100, 100, 96], 1.0, 9) };
    let plank = Item { turn: Turn::Upright, stop: 1, ..item([200, 100, 50], 10.0, 9) };
    let mut l = load(vec![item(CUBE, 1.0, 9), low, plank], vehicle([1000, 600, 500]));
    let feet = [group(0, [0; 3], CUBE, ONE), group(1, [100, 0, 0], [100, 100, 96], ONE)];
    let across = [feet[0], feet[1], group(2, [0, 0, 100], [200, 100, 50], ONE)];
    // Both have to go before it, so both of them miss it when it is unloaded first.
    let stays = |g: u32| (StopOrder, Error, vec![g, 2], 1.0, 0.0);
    l.rules.level = 3;
    assert_eq!(found(&l, &across), [(Support, Error, vec![2], 0.5, 1.0), stays(0)]);
    l.rules.level = 4;
    assert_eq!(found(&l, &across), [stays(0), stays(1)]);
    // Both carry half of it.
    l.items.iter_mut().for_each(|i| (i.stop, i.top_load) = (0, Some(5.0)));
    assert_eq!(found(&l, &across), []);
    l.items.iter_mut().for_each(|i| i.top_load = Some(4.9));
    assert_eq!(found(&l, &across), [(Crushed, Error, vec![0, 2], 5.0, 4.9), (Crushed, Error, vec![1, 2], 5.0, 4.9)]);
    l.items.iter_mut().for_each(|i| i.top_load = None);
    // The floor is a surface like any other.
    l.items[0].floor_only = true;
    let lifted = |l: &Load, z: i32| found(l, &[group(0, [0, 0, z], CUBE, ONE)]);
    assert_eq!(lifted(&l, 4), []);
    assert_eq!(lifted(&l, 5), [(Support, Error, vec![0], 0.0, 1.0), (Floor, Error, vec![0], 5.0, 0.0)]);
    // What is as thick as a step cannot disappear in it.
    l.rules.level = 1_000;
    assert_eq!(l.level(), 49);
    l.items.push(item([300, 200, 4], 0.1, 1));
    assert_eq!(l.level(), 3);
    assert_eq!(lifted(&l, 4).len(), 2);
    l.rules.level = -5;
    assert_eq!((l.level(), lifted(&l, 0).len(), lifted(&l, 1).len()), (0, 0, 2));
}

#[test]
fn gaps_inside_a_layer_are_not_missing_support() {
    let mut l = load(vec![item(CUBE, 1.0, 100), item([210, 210, 100], 1.0, 100)], vehicle([1000, 600, 500]));
    l.rules.gap = 10;
    let g = [group(0, [0; 3], [110, 110, 100], [2, 2, 1]), group(1, [0, 0, 100], [220, 220, 100], ONE)];
    assert_eq!(found(&l, &g), []);
    let moved = [g[0], group(1, [11, 0, 100], [220, 220, 100], ONE)];
    assert_eq!(found(&l, &moved), [(Support, Warning, vec![1], 0.95, 1.0)]);
}

#[test]
fn crushed() {
    let weak = |top_load, w| {
        let v = vehicle([1000, 600, 500]);
        load(vec![Item { top_load: Some(top_load), ..item(CUBE, w, 100) }, item([200, 100, 100], 30.0, 9)], v)
    };
    let tower = [group(0, [0; 3], CUBE, [1, 1, 5])];
    assert_eq!(found(&weak(40.0, 10.0), &tower), []);
    assert_eq!(found(&weak(39.9, 10.0), &tower), [(Crushed, Error, vec![0], 40.0, 39.9)]);
    assert_eq!(found(&weak(0.0, 0.0), &tower), []);
    // Half of the wide box rests on each of the two under it.
    let shared = [group(0, [0; 3], CUBE, [2, 1, 1]), group(1, [0, 0, 100], [200, 100, 100], [1, 1, 2])];
    assert_eq!(found(&weak(30.0, 10.0), &shared), []);
    assert_eq!(found(&weak(29.0, 10.0), &shared), [(Crushed, Error, vec![0, 1], 30.0, 29.0)]);
    // Without the second leg all of it does, even though the box hangs over.
    let one_leg = [group(0, [0; 3], CUBE, ONE), group(1, [0, 0, 100], [200, 100, 100], ONE)];
    let f = found(&weak(29.0, 10.0), &one_leg);
    assert!(f.contains(&(Crushed, Error, vec![0, 1], 30.0, 29.0)), "{f:?}");
}

#[test]
fn weight_goes_straight_down_through_a_box_that_stands_on_two() {
    // The heavy cube stands over the left half of the plank, so the right cube feels only
    // its share of the plank.
    let l = load(
        vec![
            Item { top_load: Some(66.0), ..item(CUBE, 1.0, 9) },
            Item { top_load: Some(6.0), ..item(CUBE, 1.0, 9) },
            item([200, 100, 100], 12.0, 9),
            item(CUBE, 60.0, 9),
        ],
        vehicle([1000, 600, 500]),
    );
    let g = [
        group(0, [0; 3], CUBE, ONE),
        group(1, [100, 0, 0], CUBE, ONE),
        group(2, [0, 0, 100], [200, 100, 100], ONE),
        group(3, [0, 0, 200], CUBE, ONE),
    ];
    assert_eq!(found(&l, &g), []);
}

#[test]
fn floor_only() {
    let mut l = cubes();
    l.items.push(Item { floor_only: true, ..item(CUBE, 1.0, 9) });
    assert_eq!(found(&l, &[group(1, [0; 3], CUBE, [3, 3, 1]), group(0, [0, 0, 100], CUBE, [3, 3, 1])]), []);
    assert_eq!(found(&l, &[group(1, [0; 3], CUBE, [1, 1, 2])]), [(Floor, Error, vec![0], 100.0, 0.0)]);
    let on = [group(0, [0; 3], CUBE, [1, 1, 2]), group(1, [0, 0, 200], CUBE, ONE)];
    assert_eq!(found(&l, &on), [(Floor, Error, vec![1], 200.0, 0.0)]);
}

fn two_stops() -> Load {
    let v = vehicle([1000, 600, 500]);
    load(vec![Item { stop: 0, ..item(CUBE, 1.0, 99) }, Item { stop: 1, ..item(CUBE, 1.0, 99) }], v)
}

#[test]
fn stop_order() {
    let mut l = two_stops();
    let (first, last) = (0, 1);
    // Loaded last, unloaded first.
    let good = [group(last, [0; 3], CUBE, [2, 6, 5]), group(first, [200, 0, 0], CUBE, [2, 6, 5])];
    assert_eq!(found(&l, &good), []);
    let bad = [group(first, [0; 3], CUBE, [2, 6, 5]), group(last, [500, 0, 0], CUBE, [1, 1, 2])];
    // Two rows of two cubes each hide behind the late ones.
    assert_eq!(found(&l, &bad), [(StopOrder, Error, vec![0, 1], 4.0, 0.0)]);
    // Side by side, or higher up, nothing is in the way.
    let lanes = [group(first, [0; 3], CUBE, [1, 3, 2]), group(last, [500, 300, 0], CUBE, [1, 3, 2])];
    assert_eq!(found(&l, &lanes), []);
    let above = [group(last, [0; 3], CUBE, ONE), group(first, [0, 0, 100], CUBE, ONE)];
    assert_eq!(found(&l, &above), []);
    let under = [group(first, [0; 3], CUBE, ONE), group(last, [0, 0, 100], CUBE, ONE)];
    assert_eq!(found(&l, &under), [(StopOrder, Error, vec![0, 1], 1.0, 0.0)]);
    // Only worth knowing when the user does not mind handling goods twice.
    l.rules.keep_order = false;
    assert_eq!(found(&l, &under), [(StopOrder, Note, vec![0, 1], 1.0, 0.0)]);
}

#[test]
fn load_order() {
    let l = cubes();
    let (back, front, top) = (group(0, [0; 3], CUBE, ONE), group(0, [500, 50, 0], CUBE, ONE), group(0, [0, 0, 100], CUBE, ONE));
    assert_eq!(found(&l, &[back, top, front]), []);
    assert_eq!(found(&l, &[back, front, top]), []);
    assert_eq!(found(&l, &[front, back, top]), [(LoadOrder, Error, vec![1, 0], 1.0, 0.0)]);
    assert_eq!(found(&l, &[top, back, front]), [(LoadOrder, Error, vec![0, 1], 1.0, 0.0)]);
    // In another lane the order does not matter.
    let aside = group(0, [500, 100, 0], CUBE, ONE);
    assert_eq!(found(&l, &[aside, back, top]), []);
}

#[test]
fn payload() {
    let mut l = cubes();
    l.fleet[0].vehicle.payload = 50.0;
    assert_eq!(found(&l, &[group(0, [0; 3], CUBE, [5, 1, 1])]), []);
    assert_eq!(found(&l, &[group(0, [0; 3], CUBE, [6, 1, 1])]), [(Weight, Error, vec![], 60.0, 50.0)]);
}

#[test]
fn axles() {
    let at = |kg: f64, x: i32| {
        let l = load(vec![item([1000, 2480, 1000], kg, 1)], semi());
        let v = check(&l, &[group(0, [x - 500, 0, 0], [1000, 2480, 1000], ONE)]);
        v.into_iter().map(|i| (i.code, i.severity, i.axle, i.value.round(), i.limit.round())).collect::<Vec<_>>()
    };
    assert_eq!(at(20_000.0, 6_500), []);
    // Everything on the trailer axles: they take 4.9 + 20 t, and the tractor is left with its
    // own weight, less than a quarter of 34.5 t on the driven axle.
    let drive = (AxleLight, Warning, Some(AxleGroup::Drive), 4_300.0, 8_625.0);
    assert_eq!(at(20_000.0, 9_300), [(Axle, Error, Some(AxleGroup::Trailer), 24_900.0, 24_000.0), drive]);
    // Right over the kingpin: 600 of 3800 mm ahead of the driven axle.
    assert_eq!(at(12_000.0, 1_600), [(Axle, Error, Some(AxleGroup::Drive), 14_405.0, 11_500.0)],);
    // Far behind the axles the trailer lifts the tractor off its driven axle.
    let light: Vec<_> = at(24_000.0, 11_500).into_iter().filter(|i| i.0 == AxleLight).collect();
    assert_eq!(light[0].1, Error);
    assert_eq!(light[0].2, Some(AxleGroup::Drive));
}

#[test]
fn axle_data_that_cannot_be_right_is_an_error() {
    let mut v = semi();
    if let Axles::Semi { kingpin, group, .. } = &mut v.axles {
        *group = *kingpin;
    }
    let l = load(vec![item(CUBE, 10.0, 1)], v);
    assert!(found(&l, &[group(0, [0; 3], CUBE, ONE)]).contains(&(Axle, Error, vec![], 0.0, 0.0)));
}

#[test]
fn side_balance() {
    let l = cubes();
    let at = |y| check(&l, &[group(0, [0, y, 0], CUBE, ONE)]);
    assert_eq!(at(220), []);
    assert_eq!(at(280), []);
    let i = &at(219)[0];
    assert_eq!((i.code, i.severity, i.value, i.limit), (SideBalance, Warning, 31.0, 30.0));
    assert_eq!(at(281)[0].value, 31.0);
}

#[test]
fn length_balance() {
    let mut l = cubes();
    let at = |l: &Load, x| found(l, &[group(0, [x, 250, 0], CUBE, ONE)]);
    assert_eq!(at(&l, 0), []);
    l.fleet[0].vehicle.kind = VehicleKind::Container;
    for x in [400, 500] {
        assert_eq!(at(&l, x), []);
    }
    for x in [399, 501] {
        assert_eq!(at(&l, x), [(LengthBalance, Warning, vec![], 51.0, 50.0)]);
    }
    assert_eq!(at(&l, 350), [(LengthBalance, Warning, vec![], 100.0, 50.0)]);
    assert_eq!(at(&l, 349), [(LengthBalance, Error, vec![], 101.0, 100.0)]);
    // The same on a chassis: at the port the container is lifted off it.
    l.fleet[0].vehicle.axles = semi().axles;
    assert!(at(&l, 0).iter().any(|i| i.0 == LengthBalance && i.1 == Error));
}

/// Goods that a person has put there and others around them: only what the others bring
/// about counts.
#[test]
fn what_comes_on_top_of_goods_loaded_by_hand() {
    let mut l = load(vec![Item { top_load: Some(15.0), ..item(CUBE, 10.0, 99) }, item(CUBE, 10.0, 99)], vehicle([1000, 600, 500]));
    let added = |l: &Load, by_hand: &[Group], more: &[Group]| {
        let all = plan([by_hand, more].concat());
        let new = verify::check_added(l, &all, by_hand).into_iter().filter(|i| i.code != SideBalance);
        new.map(|i| (i.code, i.severity, i.groups, i.value, i.limit)).collect::<Vec<_>>()
    };
    // Two pieces overlap, one floats, one sticks out, and one carries too much.
    let messy = [
        group(1, [0; 3], CUBE, ONE),
        group(1, [50, 0, 0], CUBE, ONE),
        group(1, [300, 0, 50], CUBE, ONE),
        group(1, [0, 550, 0], CUBE, ONE),
        group(0, [500, 300, 0], CUBE, [1, 1, 3]),
    ];
    assert_eq!(check(&l, &messy).iter().filter(|i| i.severity == Error).count(), 4);
    assert_eq!(added(&l, &messy, &[]), []);
    assert_eq!(added(&l, &messy, &[group(1, [700, 0, 0], CUBE, [3, 3, 2])]), []);
    // The same mistakes once more are new ones, even where they involve the old goods.
    assert_eq!(added(&l, &messy, &[group(1, [700, 550, 0], CUBE, ONE)]), [(Outside, Error, vec![5], 50.0, 0.0)]);
    assert_eq!(added(&l, &messy, &[group(1, [340, 0, 0], CUBE, ONE)]), [(Overlap, Error, vec![2, 5], 50.0, 0.0)]);
    // More on top of what carries too much already.
    let more = [group(1, [500, 300, 300], CUBE, ONE)];
    assert_eq!(added(&l, &messy, &more), [(Crushed, Error, vec![4], 30.0, 15.0)]);
    // Unless it weighs nothing.
    let half = [50, 100, 100];
    l.items.extend([item(half, 20.0, 9), item(half, 0.0, 9)]);
    let (crushed, light) = ([group(0, [0; 3], CUBE, ONE), group(2, [0, 0, 100], half, ONE)], |i| group(i, [50, 0, 100], half, ONE));
    assert_eq!(added(&l, &crushed, &[light(3)]), []);
    assert_eq!(added(&l, &crushed, &[light(2)]), [(Crushed, Error, vec![0, 1, 2], 40.0, 15.0)]);
    l.items.truncate(2);
    // Support for what hung in the air makes it better, not worse. It has to go in first.
    let below = [group(1, [30, 0, 0], CUBE, ONE)];
    assert_eq!(added(&l, &[group(1, [0, 0, 100], CUBE, ONE)], &below), [(LoadOrder, Error, vec![0, 1], 1.0, 0.0)]);
    // Goods for the first stop, shut in by one box or by both.
    l.items.push(Item { stop: 1, ..item(CUBE, 10.0, 99) });
    l.stops = vec![Stop { name: "a".into() }, Stop { name: "b".into() }];
    let shut_in = [group(1, [0; 3], CUBE, [1, 2, 1]), group(2, [200, 0, 0], CUBE, [1, 2, 1])];
    assert_eq!(added(&l, &shut_in, &[]), []);
    let more = [group(2, [400, 0, 0], CUBE, [1, 2, 1])];
    assert_eq!(added(&l, &shut_in, &more), [(StopOrder, Error, vec![0, 1, 2], 2.0, 0.0)]);
    // Weight that was too much from the start may not grow.
    l.fleet[0].vehicle.payload = 15.0;
    let heavy = [group(1, [0; 3], CUBE, [2, 1, 1])];
    assert_eq!(added(&l, &heavy, &[]), []);
    assert_eq!(added(&l, &heavy, &[group(1, [200, 0, 0], CUBE, ONE)]), [(Weight, Error, vec![], 30.0, 15.0)]);
}
