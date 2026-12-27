//! Makes a load lighter until the vehicle may carry it.
//!
//! Pieces come off the top, never from under something. Taking them evenly leaves a low,
//! flat load; when the axles need it, one end of the load gives up more than the other.

use crate::engine::{Limit, excess};
use crate::geom::Cuboid;
use crate::model::Group;
use std::cmp::Ordering;
use std::collections::BinaryHeap;

/// What the vehicle may carry.
pub struct Burden<'a> {
    pub payload: f64,
    pub limits: &'a [Limit],
    /// Weight and lengthwise moment of goods that stay where they are.
    pub fixed: [f64; 2],
    /// Inside length and height of the hold.
    pub length: i32,
    pub height: i32,
    /// Room kept beside every piece, which weighs nothing.
    pub gap: i32,
}

impl Burden<'_> {
    /// How far the limits are missed with this weight and moment on board.
    fn over(&self, w: f64, m: f64) -> f64 {
        excess(self.limits, w, m, 0.0)
    }

    /// Goods that stay may break a limit already. Then more goods must not make it worse.
    fn legal(&self, w: f64, m: f64) -> bool {
        w <= self.payload * (1.0 + 1e-9) && self.over(w, m) <= self.over(self.fixed[0], self.fixed[1]) + 1e-9
    }

    fn total(&self, groups: &[Group], weight: &dyn Fn(u32) -> f64) -> (f64, f64) {
        groups.iter().fold((self.fixed[0], self.fixed[1]), |(w, m), g| {
            let own = weight(g.item) * g.count() as f64;
            (w + own, m + own * (g.pos[0] as f64 + (g.dim()[0] - self.gap) as f64 / 2.0))
        })
    }

    pub fn allows(&self, groups: &[Group], weight: &dyn Fn(u32) -> f64) -> bool {
        let (w, m) = self.total(groups, weight);
        self.legal(w, m)
    }
}

/// One row of a group across the hold, with everything on top of it.
struct Pile {
    group: usize,
    row: i32,
    x: f64,
    layers: u32,
    /// Piles that stand on this one and still hold something.
    on_top: u32,
    rests_on: Vec<u32>,
}

struct Next {
    key: f64,
    /// Rows at the ends go first, so that an incomplete layer stays in the middle.
    end: f64,
    pile: usize,
}

impl PartialEq for Next {
    fn eq(&self, o: &Self) -> bool {
        self.cmp(o) == Ordering::Equal
    }
}
impl Eq for Next {}
impl PartialOrd for Next {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}
impl Ord for Next {
    fn cmp(&self, o: &Self) -> Ordering {
        self.key.total_cmp(&o.key).then(self.end.total_cmp(&o.end)).then(o.pile.cmp(&self.pile))
    }
}

/// Removes as little as possible, measured by `worth`, until the burden is legal.
pub fn lighten(groups: &[Group], b: &Burden, weight: &dyn Fn(u32) -> f64, worth: &dyn Fn(u32) -> f64) -> Vec<Group> {
    if b.allows(groups, weight) {
        return groups.to_vec();
    }
    let value = |g: &[Group]| g.iter().map(|g| worth(g.item) * g.count() as f64).sum::<f64>();
    let mut best = remove(groups, b, weight, 0.0);
    if b.limits.is_empty() || b.allows(&remove_to_payload(groups, b, weight), weight) {
        return best;
    }
    // An even load is too heavy for one end of the vehicle: lean towards the other.
    let mut most = value(&best);
    for lean in [0.15, 0.4, 1.0, 2.5, 8.0] {
        for lean in [lean, -lean] {
            let g = remove(groups, b, weight, lean);
            let v = value(&g);
            if v > most * (1.0 + 1e-9) {
                most = v;
                best = g;
            }
        }
    }
    best
}

fn remove_to_payload(groups: &[Group], b: &Burden, weight: &dyn Fn(u32) -> f64) -> Vec<Group> {
    remove(groups, &Burden { limits: &[], ..*b }, weight, 0.0)
}

/// Takes rows off the top. With `lean` above zero the rows nearer to the doors go first,
/// below zero those nearer to the front wall.
fn remove(groups: &[Group], b: &Burden, weight: &dyn Fn(u32) -> f64, lean: f64) -> Vec<Group> {
    let mut piles: Vec<Pile> = Vec::new();
    let mut first = Vec::with_capacity(groups.len());
    for (k, g) in groups.iter().enumerate() {
        first.push(piles.len());
        for row in 0..g.n[0] as i32 {
            let x = g.pos[0] as f64 + (row * g.unit[0]) as f64 + (g.unit[0] - b.gap) as f64 / 2.0;
            piles.push(Pile { group: k, row, x, layers: g.n[2], on_top: 0, rests_on: vec![] });
        }
    }
    for (k, g) in groups.iter().enumerate().filter(|(_, g)| g.pos[2] > 0) {
        let upper = Cuboid::at(g.pos, g.dim());
        for (l, o) in groups.iter().enumerate() {
            let lower = Cuboid::at(o.pos, o.dim());
            if lower.b[2] != upper.a[2] || lower.footprint_overlap(&upper) == 0 {
                continue;
            }
            for row in 0..g.n[0] as i32 {
                // Rows of the lower group that this row of the upper one touches.
                let from = (g.pos[0] + row * g.unit[0] - o.pos[0]).clamp(0, o.dim()[0]);
                let to = (g.pos[0] + (row + 1) * g.unit[0] - o.pos[0]).clamp(0, o.dim()[0]);
                if from == to {
                    continue;
                }
                for under in (from / o.unit[0]) as usize..(to as usize).div_ceil(o.unit[0] as usize) {
                    piles[first[l] + under].on_top += 1;
                    piles[first[k] + row as usize].rests_on.push((first[l] + under) as u32);
                }
            }
        }
    }
    let (mut w, mut m) = b.total(groups, weight);
    let (length, height) = (b.length.max(1) as f64, b.height.max(1) as f64);
    let next = |piles: &[Pile], k: usize| {
        let p = &piles[k];
        let g = &groups[p.group];
        let top = (g.pos[2] + p.layers as i32 * g.unit[2]) as f64;
        Next { key: top / height + lean * p.x / length, end: (p.x - length / 2.0).abs(), pile: k }
    };
    let mut free: BinaryHeap<Next> = (0..piles.len()).filter(|&k| piles[k].on_top == 0).map(|k| next(&piles, k)).collect();
    // The last row to go may stay in part.
    let mut rest: Option<Group> = None;
    while !b.legal(w, m) {
        let Some(Next { pile: k, .. }) = free.pop() else { break };
        let g = &groups[piles[k].group];
        let own = weight(g.item);
        let x = piles[k].x;
        w -= own * g.n[1] as f64;
        m -= own * g.n[1] as f64 * x;
        piles[k].layers -= 1;
        if b.legal(w, m) && own > 0.0 {
            let fits = |n: u32| b.legal(w + own * n as f64, m + own * n as f64 * x);
            let keep = (1..g.n[1]).rev().find(|&n| fits(n)).unwrap_or(0);
            if keep > 0 {
                let mut part = *g;
                part.n = [1, keep, 1];
                part.pos[0] += piles[k].row * g.unit[0];
                part.pos[1] += ((g.n[1] - keep) / 2) as i32 * g.unit[1];
                part.pos[2] += piles[k].layers as i32 * g.unit[2];
                rest = Some(part);
                break;
            }
        }
        if piles[k].layers > 0 {
            free.push(next(&piles, k));
        } else {
            for u in std::mem::take(&mut piles[k].rests_on) {
                let u = u as usize;
                piles[u].on_top -= 1;
                if piles[u].on_top == 0 {
                    free.push(next(&piles, u));
                }
            }
        }
    }
    // Neighbouring rows of the same height are one group again.
    let mut out = Vec::new();
    for (k, g) in groups.iter().enumerate() {
        let rows = &piles[first[k]..first[k] + g.n[0] as usize];
        let mut from = 0;
        while from < rows.len() {
            let len = rows[from..].iter().take_while(|p| p.layers == rows[from].layers).count();
            if rows[from].layers > 0 {
                let mut part = *g;
                part.pos[0] += from as i32 * g.unit[0];
                part.n = [len as u32, g.n[1], rows[from].layers];
                out.push(part);
            }
            from += len;
        }
    }
    out.extend(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::advise::Room;
    use crate::advise::check::{cases, check, count, item};
    use proptest::prelude::*;

    fn all(groups: &[Group]) -> Vec<(u32, [i32; 3])> {
        let mut v: Vec<_> = groups.iter().flat_map(|g| g.pieces().map(|p| (g.item, p)).collect::<Vec<_>>()).collect();
        v.sort_unstable();
        v
    }

    #[test]
    fn a_legal_load_is_left_alone() {
        let g = [Group { item: 0, pos: [0; 3], unit: [100; 3], n: [3, 3, 3] }];
        let b = Burden { payload: 27.0, limits: &[], fixed: [0.0; 2], length: 1000, height: 1000, gap: 0 };
        assert_eq!(lighten(&g, &b, &|_| 1.0, &|_| 1.0), g);
        // Goods that stay on board count as well.
        assert_eq!(count(&lighten(&g, &Burden { fixed: [5.0, 0.0], ..b }, &|_| 1.0, &|_| 1.0)), 22);
    }

    #[test]
    fn an_overloaded_end_gives_up_more_than_the_other() {
        // No more than 60 kg may rest on a support at the far end of a 1 m beam.
        let limits = [Limit { base: 0.0, per_kg: 0.0, per_moment: 1.0 / 1000.0, max: 60.0 }];
        let b = Burden { payload: 1e9, limits: &limits, fixed: [0.0; 2], length: 1000, height: 1000, gap: 0 };
        let g = [Group { item: 0, pos: [0; 3], unit: [100; 3], n: [10, 2, 10] }];
        let left = lighten(&g, &b, &|_| 1.0, &|_| 1.0);
        assert!(b.allows(&left, &|_| 1.0));
        // Taking whole layers off keeps 120 of the 200 boxes, leaning towards the front more.
        assert!(count(&left) > 140, "{}", count(&left));
        check(&Room { limits: limits.to_vec(), ..Room::new([1000, 200, 1000], 1e9) }, &[item([100; 3], 1.0)], &|_| 0, &left).unwrap();
    }

    proptest! {
        #![proptest_config(cases(300))]

        /// What is left was there before, stands on something, and is as much as is allowed.
        #[test]
        fn pieces_only_come_off_the_top(
            n in [1..5u32, 1..4u32, 1..5u32],
            m in [1..5u32, 1..5u32, 1..4u32],
            weight in 1.0..30.0f64,
            payload in 0.0..3_000.0f64,
            axle in prop::option::of(100.0..2_000.0f64),
        ) {
            let kinds = [item([400, 300, 200], weight), item([300, 400, 250], 7.0)];
            // The second stack stands on the first where it is wide enough.
            let first = Group { item: 0, pos: [0; 3], unit: [400, 300, 200], n };
            let d = first.dim();
            let m = [m[0].min(d[0] as u32 / 300), m[1].min(d[1] as u32 / 400), m[2]];
            let mut groups = vec![first];
            if m[0] > 0 && m[1] > 0 {
                groups.push(Group { item: 1, pos: [0, 0, d[2]], unit: [300, 400, 250], n: m });
            }
            let limits: Vec<Limit> = axle.map(|max| Limit { base: 0.0, per_kg: 0.0, per_moment: 1e-3, max }).into_iter().collect();
            let room = Room { limits: limits.clone(), ..Room::new([2_000, 1_200, 2_000], payload) };
            let b = Burden { payload, limits: &limits, fixed: [0.0; 2], length: 2_000, height: 2_000, gap: 0 };
            let of = |i: u32| kinds[i as usize].weight;
            let left = lighten(&groups, &b, &of, &|_| 1.0);
            let ok = check(&room, &kinds, &|_| 0, &left);
            prop_assert!(ok.is_ok(), "{:?}", ok);
            let before = all(&groups);
            prop_assert!(all(&left).iter().all(|p| before.binary_search(p).is_ok()));
            if axle.is_none() && m[0] * m[1] == 0 {
                let most = (payload / weight * (1.0 + 1e-9)) as u32;
                prop_assert_eq!(count(&left), most.min(first.count()));
            }
        }
    }
}
