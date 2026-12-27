//! The checks once more, written for clarity only: every piece against every other, and
//! weight followed down square by square. Slow, but there is little to get wrong.

use loadplan_core::model::*;
use loadplan_core::verify;
use std::collections::{BTreeMap, BTreeSet};

pub struct Piece {
    pub a: [i32; 3],
    pub b: [i32; 3],
    pub group: u32,
    pub stop: u32,
    pub weight: f64,
}

pub fn pieces(load: &Load, plan: &VehiclePlan) -> Vec<Piece> {
    let gap = load.rules.gap;
    let mut out = Vec::new();
    for (i, g) in plan.groups.iter().enumerate() {
        let it = &load.items[g.item as usize];
        for a in g.pieces() {
            let b = [a[0] + g.unit[0] - gap, a[1] + g.unit[1] - gap, a[2] + g.unit[2]];
            let stop = it.stop.min(load.stops.len().max(1) as u32 - 1);
            out.push(Piece { a, b, group: i as u32, stop, weight: it.weight });
        }
    }
    out
}

fn overlap(a: &Piece, b: &Piece, axis: usize, grow: i32) -> bool {
    a.a[axis] < b.b[axis] + grow && b.a[axis] < a.b[axis] + grow
}

fn push(a: &Piece, b: &Piece) -> i32 {
    (0..3).map(|k| (a.b[k] - b.a[k]).min(b.b[k] - a.a[k])).min().unwrap()
}

/// Squares of one millimetre that a piece takes up on the floor plan, the gap included.
fn squares(p: &Piece, gap: i32) -> Vec<[i32; 2]> {
    let ys = p.a[1]..p.b[1] + gap;
    (p.a[0]..p.b[0] + gap).flat_map(|x| ys.clone().map(move |y| [x, y])).collect()
}

/// `above` begins where `below` ends, give or take what counts as level.
fn meets(below: &Piece, above: &Piece, level: i32) -> bool {
    (0..=level).contains(&(above.a[2] - below.b[2]))
}

/// `below` ends where `above` begins and their bodies share ground.
fn carries(below: &Piece, above: &Piece, level: i32) -> bool {
    meets(below, above, level) && overlap(below, above, 0, 0) && overlap(below, above, 1, 0)
}

/// `front` stands between `behind` and the doors.
fn hides(front: &Piece, behind: &Piece) -> bool {
    front.a[0] >= behind.b[0] && overlap(front, behind, 1, 0) && overlap(front, behind, 2, 0)
}

pub struct Stand {
    /// Supported fraction of every piece.
    pub support: Vec<f64>,
    /// Kilograms on top of every piece.
    pub on_top: Vec<f64>,
}

/// What counts as level: the rule, unless goods are thinner than that.
pub fn level(load: &Load) -> i32 {
    let heights = load.items.iter().flat_map(|i| i.orientations()).map(|o| o[2]);
    load.rules.level.min(heights.min().unwrap() - 1)
}

/// Follows the weight from the top of the load to the floor.
pub fn stand(all: &[Piece], gap: i32, level: i32) -> Stand {
    let mut down: Vec<BTreeMap<[i32; 2], f64>> = all.iter().map(|_| BTreeMap::new()).collect();
    let mut r = Stand { support: vec![1.0; all.len()], on_top: vec![0.0; all.len()] };
    let mut by_height: Vec<usize> = (0..all.len()).collect();
    by_height.sort_by_key(|&i| std::cmp::Reverse(all[i].a[2]));
    for i in by_height {
        let p = &all[i];
        let mine = squares(p, gap);
        let mut arriving: BTreeMap<[i32; 2], f64> = mine.iter().map(|&s| (s, 0.0)).collect();
        for (j, q) in all.iter().enumerate() {
            if meets(p, q, level) {
                for (s, kg) in &down[j] {
                    if let Some(k) = arriving.get_mut(s) {
                        *k += kg;
                    }
                }
            }
        }
        let total: f64 = arriving.values().sum();
        r.on_top[i] = total;
        // What sinks into the floor is outside, but it does not float.
        let held: BTreeSet<[i32; 2]> = if p.a[2] <= level {
            mine.iter().copied().collect()
        } else {
            let under: BTreeSet<[i32; 2]> = all.iter().filter(|q| meets(q, p, level)).flat_map(|q| squares(q, gap)).collect();
            mine.iter().copied().filter(|s| under.contains(s)).collect()
        };
        r.support[i] = held.len() as f64 / mine.len() as f64;
        let whole = held.len() == mine.len();
        for s in &held {
            let kg = if whole { arriving[s] + p.weight / mine.len() as f64 } else { (total + p.weight) / held.len() as f64 };
            down[i].insert(*s, kg);
        }
    }
    r
}

/// Whether some line through the middle of a piece has all of its support on one side.
/// Tries every direction through a corner of a supported square.
fn falls(p: &Piece, all: &[Piece], gap: i32, level: i32) -> bool {
    let under: BTreeSet<[i32; 2]> = all.iter().filter(|q| meets(q, p, level)).flat_map(|q| squares(q, gap)).collect();
    let m = [p.a[0] + p.b[0] + gap, p.a[1] + p.b[1] + gap];
    let mut corners = Vec::new();
    for s in squares(p, gap).iter().filter(|s| under.contains(*s)) {
        for d in [[0, 0], [1, 0], [0, 1], [1, 1]] {
            corners.push([2 * (s[0] + d[0]) - m[0], 2 * (s[1] + d[1]) - m[1]]);
        }
    }
    corners.is_empty() || corners.iter().any(|k| *k != [0, 0] && corners.iter().all(|c| k[0] * c[1] - k[1] * c[0] >= 0))
}

/// Expected issues that depend on how pieces stand to each other or to the hold.
pub fn check(load: &Load, plan: &VehiclePlan) -> Vec<Issue> {
    let (gap, level) = (load.rules.gap, level(load));
    let v = &load.fleet[plan.fleet as usize].vehicle;
    let all = pieces(load, plan);
    let mut out = Vec::new();
    let mut add = |code, severity, groups: Vec<u32>, value: f64, limit: f64| {
        out.push(Issue { code, severity, groups, value, limit, axle: None });
    };

    // Hold and blocked parts.
    let mut far: BTreeMap<u32, i32> = BTreeMap::new();
    let mut dent: BTreeMap<u32, i32> = BTreeMap::new();
    let mut high: BTreeMap<u32, i32> = BTreeMap::new();
    for p in &all {
        for k in 0..3 {
            let d = (-p.a[k]).max(p.b[k] - v.inner[k]);
            if d > 0 {
                far.entry(p.group).and_modify(|m| *m = d.max(*m)).or_insert(d);
            }
        }
        for b in &v.blocked {
            let wall = Piece { a: [b[0], b[1], b[2]], b: [b[0] + b[3], b[1] + b[4], b[2] + b[5]], group: 0, stop: 0, weight: 0.0 };
            if (0..3).all(|k| overlap(p, &wall, k, 0)) {
                let d = push(p, &wall);
                dent.entry(p.group).and_modify(|m| *m = d.max(*m)).or_insert(d);
            }
        }
        if load.items[plan.groups[p.group as usize].item as usize].floor_only && p.a[2] > level {
            high.entry(p.group).and_modify(|m| *m = p.a[2].max(*m)).or_insert(p.a[2]);
        }
    }
    for (code, found) in [(IssueCode::Outside, far), (IssueCode::Blocked, dent), (IssueCode::Floor, high)] {
        for (g, d) in found {
            add(code, Severity::Error, vec![g], d as f64, 0.0);
        }
    }

    // Overlap, or less room between two pieces than asked for.
    let mut close: BTreeMap<(u32, u32), i32> = BTreeMap::new();
    for (i, p) in all.iter().enumerate() {
        for q in &all[..i] {
            if overlap(p, q, 0, gap) && overlap(p, q, 1, gap) && overlap(p, q, 2, 0) {
                let key = (p.group.min(q.group), p.group.max(q.group));
                let d = push(p, q);
                close.entry(key).and_modify(|m| *m = d.max(*m)).or_insert(d);
            }
        }
    }
    let crowded = !close.is_empty();
    for ((g, h), d) in close {
        let groups = if g == h { vec![g] } else { vec![g, h] };
        if d > 0 {
            add(IssueCode::Overlap, Severity::Error, groups, d as f64, 0.0);
        } else {
            add(IssueCode::Overlap, Severity::Warning, groups, -d as f64, gap as f64);
        }
    }

    // Weight and support. Square by square makes no sense when goods share squares.
    if !crowded {
        let s = stand(&all, gap, level);
        let share = load.rules.support;
        for g in 0..plan.groups.len() as u32 {
            let of = || all.iter().enumerate().filter(move |p| p.1.group == g);
            let down = |i: usize, p: &Piece| s.support[i] < 1.0 && falls(p, &all, gap, level);
            let bad: Vec<(f64, bool)> =
                of().map(|(i, p)| (s.support[i], down(i, p))).filter(|&(held, down)| down || held + 1e-9 < share).collect();
            if !bad.is_empty() {
                let severity = if bad.iter().any(|b| b.1) { Severity::Error } else { Severity::Warning };
                let least = bad.iter().map(|b| b.0).fold(1.0, f64::min);
                add(IssueCode::Support, severity, vec![g], least, share);
            }
            let Some(limit) = load.items[plan.groups[g as usize].item as usize].top_load else { continue };
            let most = of().map(|(i, _)| s.on_top[i]).fold(0.0, f64::max);
            if most > limit * 1.0001 + 1e-9 {
                let mut by = BTreeSet::new();
                for (i, p) in of().filter(|(i, _)| s.on_top[*i] > limit * 1.0001 + 1e-9) {
                    for (j, q) in all.iter().enumerate() {
                        let on = meets(p, q, level) && overlap(p, q, 0, gap) && overlap(p, q, 1, gap);
                        if i != j && on && q.group != g {
                            by.insert(q.group);
                        }
                    }
                }
                add(IssueCode::Crushed, Severity::Error, std::iter::once(g).chain(by).collect(), most, limit);
            }
        }
    }

    // Unloading and loading.
    let mut stay: BTreeMap<u32, (BTreeSet<usize>, BTreeSet<u32>)> = BTreeMap::new();
    let mut wait: BTreeMap<u32, (BTreeSet<usize>, BTreeSet<u32>)> = BTreeMap::new();
    for (i, p) in all.iter().enumerate() {
        for q in &all {
            if q.stop > p.stop && (hides(q, p) || carries(p, q, level)) {
                let e = stay.entry(p.group).or_default();
                e.0.insert(i);
                e.1.insert(q.group);
            }
            if (q.group < p.group && hides(q, p)) || (q.group > p.group && carries(q, p, level)) {
                let e = wait.entry(p.group).or_default();
                e.0.insert(i);
                e.1.insert(q.group);
            }
        }
    }
    let rule = if load.rules.keep_order { Severity::Error } else { Severity::Note };
    for (code, severity, found) in [(IssueCode::StopOrder, rule, stay), (IssueCode::LoadOrder, Severity::Error, wait)] {
        for (g, (stuck, by)) in found {
            let groups = std::iter::once(g).chain(by.into_iter().filter(|&b| b != g)).collect();
            add(code, severity, groups, stuck.len() as f64, 0.0);
        }
    }
    out.sort_by(|a, b| b.severity.cmp(&a.severity).then(a.code.cmp(&b.code)).then_with(|| a.groups.cmp(&b.groups)));
    out
}

/// Codes this version knows about.
fn comparable(issues: &[Issue], crowded: bool) -> Vec<Issue> {
    use IssueCode::*;
    let known = |i: &&Issue| match i.code {
        Support | Crushed => !crowded,
        SideBalance | LengthBalance | Weight | Axle | AxleLight | TooMany | Orientation | Door => false,
        _ => true,
    };
    issues.iter().filter(known).cloned().collect()
}

/// Fails when the two implementations disagree. Returns what the fast one found.
pub fn must_agree(load: &Load, plan: &VehiclePlan) -> Vec<Issue> {
    let slow = check(load, plan);
    let all = verify::check(load, plan);
    let fast = comparable(&all, slow.iter().any(|i| i.code == IssueCode::Overlap));
    let strip = |v: &[Issue]| v.iter().map(|i| (i.code, i.severity, i.groups.clone(), i.limit)).collect::<Vec<_>>();
    assert_eq!(strip(&fast), strip(&slow), "fast on the left\n{load:?}\n{plan:?}");
    for (f, s) in fast.iter().zip(&slow) {
        assert!((f.value - s.value).abs() < 1e-6 * s.value.abs().max(1.0), "{f:?} {s:?}");
    }
    all
}
