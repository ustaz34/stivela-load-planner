//! Loading order.
//!
//! A group can only be loaded when nothing stands between its place and the doors, and
//! when everything below it is already there. Goods are unloaded in the opposite order, so
//! whatever leaves at a later stop has to go in first. Among the groups that are free to go
//! in, the one closest to the front wall comes first, then the lowest: the order in which a
//! crew would build the load row by row.
//!
//! Some loads have no such order. A beam rests on a low box in front of a tall one, and
//! carries a wide box behind it: no crew can build that. Or goods for the last stop stand in
//! front of goods for the first. What the planner came up with then gives way, as little of
//! it as possible. What a person put there stays; the checker tells them what is wrong.

use crate::geom::{Cuboid, overlap};
use crate::model::Group;
use std::cmp::Reverse;
use std::collections::BinaryHeap;

fn cuboid(g: &Group) -> Cuboid {
    Cuboid::at(g.pos, g.dim())
}

/// `a` has to be in place before `b` can be loaded.
pub fn must_precede(a: &Cuboid, b: &Cuboid) -> bool {
    let x = overlap(a.a[0], a.b[0], b.a[0], b.b[0]) > 0;
    let y = overlap(a.a[1], a.b[1], b.a[1], b.b[1]) > 0;
    let z = overlap(a.a[2], a.b[2], b.a[2], b.b[2]) > 0;
    let below = x && y && a.b[2] <= b.a[2];
    let behind = y && z && a.b[0] <= b.a[0];
    below || behind
}

/// Sorts `groups` into a loading order that a crew can follow, stage after stage. `stage`
/// gives the loading stage of an item (earlier stages first). Groups that lock each other
/// are split up, and what makes an order impossible is missing from the result.
pub fn arrange(groups: Vec<Group>, stage: impl Fn(u32) -> u8) -> Vec<Group> {
    arrange_around(vec![], groups, stage)
}

/// The same when every piece has to stay. Where no order keeps to the stages the result
/// goes against them, and only where nobody could load the goods at all does it say
/// something that cannot be done.
pub fn sequence(groups: Vec<Group>, stage: impl Fn(u32) -> u8) -> Vec<Group> {
    arrange_around(groups, vec![], stage)
}

/// The same for goods that were loaded `by_hand`, all of which stay, and others around them,
/// which give way.
pub fn arrange_around(by_hand: Vec<Group>, others: Vec<Group>, stage: impl Fn(u32) -> u8) -> Vec<Group> {
    let parts = |groups: Vec<Group>, stays: bool| {
        merge(groups).into_iter().map(|g| Part { g, c: cuboid(&g), stage: stage(g.item), stays }).collect::<Vec<_>>()
    };
    let together = |groups: Vec<Group>| {
        let all = parts(groups, false);
        sort(&all).ok().map(|order| order.into_iter().map(|i| all[i].g).collect::<Vec<_>>())
    };
    // Nearly always there is an order for the largest groups that can be made of all goods.
    if let Some(out) = together([&by_hand[..], &others].concat()) {
        return out;
    }
    let mut all = parts(by_hand, true);
    all.extend(parts(others, false));
    let order = loop {
        match sort(&all) {
            Ok(order) => break order,
            Err(knot) => all = loosen(all, &knot),
        }
    };
    let out: Vec<Group> = order.into_iter().map(|i| all[i].g).collect();
    // What was taken apart on the way may go in together after all.
    together(out.clone()).unwrap_or_else(|| tidy(out))
}

/// A group on its way into the order.
#[derive(Clone, Copy)]
struct Part {
    g: Group,
    c: Cuboid,
    stage: u8,
    /// Loaded by hand. It is not left out, whatever comes of it.
    stays: bool,
}

impl Part {
    /// Has to go in before `o`, although `o` belongs to an earlier stage and one of the two
    /// could give way.
    fn jumps(&self, o: &Part) -> bool {
        self.stage > o.stage && !(self.stays && o.stays) && must_precede(&self.c, &o.c)
    }
}

/// An order in which all parts can be loaded, or else the parts that make it impossible:
/// those that go against the stages, or those that wait for each other in a circle.
fn sort(all: &[Part]) -> Result<Vec<usize>, Vec<usize>> {
    let n = all.len();
    let mut before: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut after = before.clone();
    let mut against = vec![false; n];
    for i in 0..n {
        for j in 0..n {
            if i != j && must_precede(&all[i].c, &all[j].c) {
                before[j].push(i);
                after[i].push(j);
                if all[i].jumps(&all[j]) {
                    (against[i], against[j]) = (true, true);
                }
            }
        }
    }
    if against.contains(&true) {
        return Err((0..n).filter(|&i| against[i]).collect());
    }
    let stages = stages(all, &before);
    let key = |i: usize| Reverse((stages[i], all[i].c.a[0], all[i].c.a[2], all[i].c.a[1], i));
    let mut waits: Vec<usize> = before.iter().map(Vec::len).collect();
    let mut ready: BinaryHeap<_> = (0..n).filter(|&i| waits[i] == 0).map(key).collect();
    let mut is_out = vec![false; n];
    let mut out = Vec::with_capacity(n);
    loop {
        while let Some(Reverse((.., i))) = ready.pop() {
            is_out[i] = true;
            out.push(i);
            for &j in &after[i] {
                waits[j] -= 1;
                if waits[j] == 0 && !is_out[j] {
                    ready.push(key(j));
                }
            }
        }
        if out.len() == n {
            return Ok(out);
        }
        let knot = circles(&before, &after, &is_out);
        if knot.iter().any(|&i| !all[i].stays || all[i].g.count() > 1) {
            return Err(knot);
        }
        // Single pieces that a person put there: one of them has to be named first.
        ready.extend(knot.into_iter().map(key).max());
    }
}

/// The stage in which every part goes in. That is its own, unless goods of an earlier stage
/// have to wait for it, which only goods loaded by hand bring about.
fn stages(all: &[Part], before: &[Vec<usize>]) -> Vec<u8> {
    let mut earliest_first: Vec<usize> = (0..all.len()).collect();
    earliest_first.sort_by_key(|&i| all[i].stage);
    let mut out = vec![None; all.len()];
    for first in earliest_first {
        let mut todo = vec![first];
        while let Some(i) = todo.pop() {
            if out[i].is_none() {
                out[i] = Some(all[first].stage);
                todo.extend(&before[i]);
            }
        }
    }
    out.into_iter().flatten().collect()
}

/// The parts that are not out yet and wait for each other in a circle.
fn circles(before: &[Vec<usize>], after: &[Vec<usize>], is_out: &[bool]) -> Vec<usize> {
    // Parts that nobody waits for are only held up by the circle, not part of it.
    let mut gone = is_out.to_vec();
    let mut waiting: Vec<usize> = after.iter().map(|a| a.iter().filter(|&&j| !is_out[j]).count()).collect();
    let mut ends: Vec<usize> = (0..gone.len()).filter(|&i| !gone[i] && waiting[i] == 0).collect();
    while let Some(j) = ends.pop() {
        gone[j] = true;
        for &i in before[j].iter().filter(|&&i| !is_out[i]) {
            waiting[i] -= 1;
            if waiting[i] == 0 {
                ends.push(i);
            }
        }
    }
    (0..gone.len()).filter(|&i| !gone[i]).collect()
}

/// Takes the groups of a knot apart. When only single pieces are left in it, one of those
/// that may give way goes, with everything that rests on it.
fn loosen(all: Vec<Part>, knot: &[usize]) -> Vec<Part> {
    let single = |of: &[usize]| of.iter().all(|&i| all[i].g.count() == 1);
    if !single(knot) {
        return split(all, knot);
    }
    let loose: Vec<usize> = knot.iter().copied().filter(|&i| !all[i].stays).collect();
    // No whole group should have to go because one of its pieces rests on the knot.
    let above = with_all_above(&all, &loose);
    if single(&above) { unlock(all, knot, &loose) } else { split(all, &above) }
}

/// These parts and everything above them, directly or not, that may give way. Not only what
/// touches them: tops need not be quite level, and goods may stick out.
fn with_all_above(all: &[Part], of: &[usize]) -> Vec<usize> {
    let mut out = of.to_vec();
    let mut k = 0;
    while k < out.len() {
        let below = all[out[k]].c;
        for (j, p) in all.iter().enumerate() {
            if p.c.a[2] >= below.b[2] && !p.stays && p.c.footprint_overlap(&below) > 0 && !out.contains(&j) {
                out.push(j);
            }
        }
        k += 1;
    }
    out
}

fn split(all: Vec<Part>, which: &[usize]) -> Vec<Part> {
    let mut out = Vec::with_capacity(all.len() * 2);
    for (i, p) in all.into_iter().enumerate() {
        if p.g.count() == 1 || !which.contains(&i) {
            out.push(p);
            continue;
        }
        // Rows first, then layers, then columns.
        let ax = if p.g.n[0] > 1 {
            0
        } else if p.g.n[2] > 1 {
            2
        } else {
            1
        };
        for k in 0..p.g.n[ax] {
            let mut g = p.g;
            g.n[ax] = 1;
            g.pos[ax] += k as i32 * g.unit[ax];
            out.push(Part { g, c: cuboid(&g), ..p });
        }
    }
    out
}

/// Takes out one of the `loose` pieces of a knot, together with everything that rests on it:
/// whichever undoes the most for the room it leaves empty.
fn unlock(mut all: Vec<Part>, knot: &[usize], loose: &[usize]) -> Vec<Part> {
    let mut best: Option<(f64, Vec<usize>)> = None;
    for &i in loose {
        let stack = with_all_above(&all, &[i]);
        let jams = |i: usize| knot.iter().filter(|&&j| all[i].jumps(&all[j]) || all[j].jumps(&all[i])).count();
        let undone = stack.iter().map(|&i| jams(i)).sum::<usize>().max(1);
        let worth = undone as f64 / stack.iter().map(|&i| all[i].c.volume()).sum::<i64>() as f64;
        if best.as_ref().is_none_or(|b| worth > b.0) {
            best = Some((worth, stack));
        }
    }
    let mut gone = best.map_or(vec![], |b| b.1);
    gone.sort_unstable();
    for i in gone.into_iter().rev() {
        all.remove(i);
    }
    all
}

/// Joins groups that follow each other and form one tight stack. Whoever had to wait for
/// one of them has waited for both, so the order can still be followed.
fn tidy(order: Vec<Group>) -> Vec<Group> {
    let mut out: Vec<Group> = Vec::new();
    for mut g in order {
        while let Some(joined) = out.last().and_then(|last| try_merge(last, &g)) {
            out.pop();
            g = joined;
        }
        out.push(g);
    }
    out
}

/// Joins neighbouring groups of the same goods that form one larger tight stack.
pub fn merge(mut groups: Vec<Group>) -> Vec<Group> {
    loop {
        let mut joined = false;
        let mut i = 0;
        while i < groups.len() {
            let mut j = i + 1;
            while j < groups.len() {
                if let Some(g) = try_merge(&groups[i], &groups[j]) {
                    groups[i] = g;
                    groups.swap_remove(j);
                    joined = true;
                    j = i + 1;
                } else {
                    j += 1;
                }
            }
            i += 1;
        }
        if !joined {
            return groups;
        }
    }
}

fn try_merge(a: &Group, b: &Group) -> Option<Group> {
    if a.item != b.item || a.unit != b.unit {
        return None;
    }
    for ax in 0..3 {
        let (u, v) = ((ax + 1) % 3, (ax + 2) % 3);
        if a.pos[u] != b.pos[u] || a.pos[v] != b.pos[v] || a.n[u] != b.n[u] || a.n[v] != b.n[v] {
            continue;
        }
        let (lo, hi) = if a.pos[ax] < b.pos[ax] { (a, b) } else { (b, a) };
        if lo.pos[ax] + lo.dim()[ax] == hi.pos[ax] {
            let mut g = *lo;
            g.n[ax] += hi.n[ax];
            return Some(g);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn g(item: u32, pos: [i32; 3], unit: [i32; 3], n: [u32; 3]) -> Group {
        Group { item, pos, unit, n }
    }

    #[test]
    fn neighbours_become_one_stack() {
        let v = merge(vec![
            g(0, [0, 0, 0], [10, 10, 10], [1, 2, 2]),
            g(0, [10, 0, 0], [10, 10, 10], [3, 2, 2]),
            g(1, [40, 0, 0], [10, 10, 10], [1, 2, 2]),
        ]);
        assert_eq!(v.len(), 2);
        assert!(v.iter().any(|x| x.item == 0 && x.n == [4, 2, 2]));
    }

    #[test]
    fn nothing_is_loaded_before_what_it_stands_on_or_hides_behind() {
        let v = arrange(
            vec![
                g(0, [100, 0, 0], [50, 100, 50], [1, 1, 1]),
                g(1, [0, 0, 50], [100, 100, 50], [1, 1, 1]),
                g(2, [0, 0, 0], [100, 100, 50], [1, 1, 1]),
            ],
            |_| 0,
        );
        assert_eq!(v.iter().map(|x| x.item).collect::<Vec<_>>(), [2, 1, 0]);
    }

    #[test]
    fn one_of_several_pieces_that_lock_each_other_is_left_out() {
        // The beam (3) needs the low box (2) under its end, which would shut in the tall one
        // (1), which would shut in the wide one (0), which needs the beam.
        let boxes = vec![
            g(0, [0, 0, 100], [100, 200, 100], [1, 1, 1]),
            g(1, [100, 0, 0], [100, 100, 110], [1, 1, 1]),
            g(2, [200, 0, 0], [100, 200, 10], [1, 1, 1]),
            g(3, [0, 100, 10], [210, 100, 90], [1, 1, 1]),
            // What the wide box and the beam rest on otherwise, and somebody in front.
            g(4, [0, 0, 0], [100, 100, 100], [1, 1, 1]),
            g(5, [0, 100, 0], [100, 100, 10], [1, 1, 1]),
            g(6, [300, 0, 0], [50, 100, 10], [1, 1, 1]),
        ];
        let v = arrange(boxes, |_| 0);
        // The tall one is the smallest of those that carry nothing.
        assert_eq!(v.iter().map(|x| x.item).collect::<Vec<_>>(), [4, 5, 2, 3, 0, 6]);
        for (i, a) in v.iter().enumerate() {
            assert!(v[..i].iter().all(|b| !must_precede(&cuboid(a), &cuboid(b))));
        }
    }

    #[test]
    fn goods_for_the_last_stop_do_not_shut_in_goods_for_the_first() {
        // Stage 1 leaves first. Its two rows stand behind a wall of stage 0, of which only
        // the right half is in the way.
        let early = g(1, [0, 100, 0], [50, 50, 50], [2, 2, 1]);
        let late = g(0, [100, 0, 0], [50, 50, 50], [1, 4, 1]);
        let v = arrange(vec![early, late], |i| i as u8);
        // Taking two boxes off the wall costs less than taking four from behind it.
        let count = |i: u32| v.iter().filter(|g| g.item == i).map(|g| g.count()).sum::<u32>();
        assert_eq!((count(0), count(1)), (2, 4));
        assert_eq!(v, [g(0, [100, 0, 0], [50, 50, 50], [1, 2, 1]), early]);
        // Nobody has to give way when the stops do not matter.
        let v = arrange(vec![early, late], |_| 0);
        assert_eq!(v, [early, late]);
    }

    #[test]
    fn what_was_loaded_by_hand_stays_and_the_others_give_way() {
        let early = g(1, [0, 100, 0], [50, 50, 50], [2, 2, 1]);
        let late = g(0, [100, 0, 0], [50, 50, 50], [1, 4, 1]);
        let stage = |i: u32| i as u8;
        let count = |v: &[Group], i: u32| v.iter().filter(|g| g.item == i).map(|g| g.count()).sum::<u32>();
        // Only the boxes behind the wall give way when the wall was there first, and only
        // the right half of the wall when the boxes were.
        let v = arrange_around(vec![late], vec![early], stage);
        assert_eq!((count(&v, 0), count(&v, 1)), (4, 0));
        let v = arrange_around(vec![early], vec![late], stage);
        assert_eq!((count(&v, 0), count(&v, 1)), (2, 4));
        // With everything by hand the order goes against the stops, not through the wall.
        assert_eq!(sequence(vec![late, early], stage), [early, late]);
        // Goods that have nothing to do with it are loaded in their turn.
        let (more_late, more_early) = (g(0, [0, 0, 0], [50; 3], [1; 3]), g(1, [300, 0, 0], [50; 3], [1; 3]));
        let v = arrange_around(vec![late, early], vec![more_early, more_late], stage);
        assert_eq!(v, [more_late, early, late, more_early]);
    }

    #[test]
    fn what_nobody_could_load_is_still_there() {
        // The circle from above: wide box, tall box, low box, beam.
        let circle = [
            g(0, [0, 0, 100], [100, 200, 100], [1, 1, 1]),
            g(1, [100, 0, 0], [100, 100, 110], [1, 1, 1]),
            g(2, [200, 0, 0], [100, 200, 10], [1, 1, 1]),
            g(3, [0, 100, 10], [210, 100, 90], [1, 1, 1]),
        ];
        let under = [g(4, [0, 0, 0], [100, 100, 100], [1, 1, 1]), g(5, [0, 100, 0], [100, 100, 10], [1, 1, 1])];
        let v = sequence(
            [circle, [under[0], under[1], g(6, [300, 0, 0], [50, 100, 10], [1, 1, 1]), g(7, [300, 100, 0], [50, 50, 50], [2, 1, 1])]]
                .concat(),
            |_| 0,
        );
        assert_eq!(v.len(), 8);
        // One of the four goes in too early; that is the only mistake.
        let wrong = (0..8).filter(|&i| v[i + 1..].iter().any(|b| must_precede(&cuboid(b), &cuboid(&v[i])))).count();
        assert_eq!(wrong, 1, "{v:?}");
        // Whoever comes along later breaks the circle.
        let v = arrange_around([&circle[..3], &under].concat(), vec![circle[3]], |_| 0);
        assert_eq!(v.len(), 5);
        assert!(v.iter().all(|g| g.item != 3));
    }

    #[test]
    fn a_long_row_beside_short_ones_is_opened_up_when_it_blocks() {
        // The long group passes under a box that itself hides behind the group's far end.
        let v = arrange(vec![g(0, [0, 0, 0], [50, 50, 50], [4, 1, 1]), g(1, [0, 0, 50], [50, 50, 50], [1, 1, 1])], |_| 0);
        for (i, a) in v.iter().enumerate() {
            for b in &v[..i] {
                assert!(!must_precede(&cuboid(a), &cuboid(b)));
            }
        }
    }
}
