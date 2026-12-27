//! The load as the securing calculation sees it: rows between the cross cuts that no piece
//! crosses, sections of like rows, spans in which the same blocks stand side by side, the
//! stacks standing on the floor, contact with the walls, and the outline a strap follows.

use std::collections::BTreeSet;

use crate::geom::{Cuboid, overlap};
use crate::model::{Group, Item, Vehicle};

/// Goods this close to each other touch.
const TOUCH: i32 = 20;
/// Sum of the voids in one direction up to which goods count as blocked: EU guide p. 72.
pub const VOID: i32 = 150;
/// Rows closer in height than this look like one block.
const STEP: f64 = 150.0;
/// Shorter sections join a neighbour, unless they differ from it by more than this many
/// steps, like a last row with a single pallet.
const SHORT: i32 = 1_000;
const APART: f64 = 4.0;

/// The pieces of one block that lie inside a row.
#[derive(Clone, Copy, Debug)]
pub struct Part {
    pub item: usize,
    pub kg: f64,
    pub g: Group,
}

/// Goods between two neighbouring cross cuts.
#[derive(Clone, Debug)]
pub struct Row {
    pub from: i32,
    pub to: i32,
    pub parts: Vec<Part>,
    pub kg: f64,
    /// Mean void along the vehicle between the goods on the floor.
    pub hollow: i32,
}

/// A stretch of the vehicle in which the same blocks stand side by side.
#[derive(Clone, Debug)]
pub struct Span {
    pub from: i32,
    pub to: i32,
    /// Blocks in it, and the part of each that belongs to this stretch.
    pub parts: Vec<(Part, f64)>,
    pub top: i32,
    /// Width left free on the floor, all voids across together.
    pub free: i32,
    /// Height up to which the goods fill the width, with voids of at most [`VOID`].
    pub contact: i32,
    /// Height up to which goods stand on at least half of the width.
    pub back: i32,
    /// Outline a strap follows in the middle of it.
    pub path: Vec<[i32; 2]>,
}

/// Everything that rests on one piece on the floor, as one stack that could tilt.
#[derive(Clone, Copy, Debug)]
pub struct Tower {
    pub kg: f64,
    /// Height of the centre of gravity, and its distance from the nearer edge of the piece
    /// on the floor, along and across.
    pub d: f64,
    pub bx: f64,
    pub by: f64,
    pub x: [i32; 2],
    /// Item on the floor, stacks side by side at its middle, and the span it belongs to.
    pub item: usize,
    pub across: u32,
    pub span: usize,
}

#[derive(Clone, Debug)]
pub struct Section {
    pub from: i32,
    pub to: i32,
    /// Empty floor between it and the goods, or the wall, in front of it.
    pub gap: i32,
    pub rows: Vec<Row>,
    pub spans: Vec<Span>,
    pub kg: f64,
    pub top: i32,
    /// Heights on which goods stand; the floor comes first.
    pub levels: Vec<i32>,
    pub towers: Vec<Tower>,
}

/// Contact of the first or last goods with the wall they face.
#[derive(Clone, Copy, Debug, Default)]
pub struct Face {
    pub gap: i32,
    /// Height up to which at least half of the width stands against the wall.
    pub height: i32,
    /// Part of the width in contact, 1 when only the allowed void is missing.
    pub width: f64,
}

#[derive(Clone, Debug)]
pub struct Shape {
    pub hold: [i32; 3],
    pub kg: f64,
    pub sections: Vec<Section>,
    pub front: Face,
    pub rear: Face,
}

impl Shape {
    pub fn new(items: &[Item], v: &Vehicle, groups: &[Group]) -> Shape {
        let [length, width, _] = v.inner;
        let fixed: Vec<Cuboid> = v.blocked.iter().map(|b| Cuboid::at([b[0], b[1], b[2]], [b[3], b[4], b[5]])).collect();
        let rows = cut(items, groups);
        let (from, to) = (rows.first().map_or(0, |r| r.from), rows.last().map_or(0, |r| r.to));
        let parts = || rows.iter().flat_map(|r| &r.parts).copied();
        // Goods within reach of the wall, or of the plane the first goods stand in.
        let near = |gap: i32| if gap > VOID { gap + VOID } else { VOID };
        let front = against(parts().filter(|p| p.g.pos[0] <= near(from)).collect(), from, width);
        let gap = (length - to).max(0);
        let rear = against(parts().filter(|p| length - p.end() <= near(gap)).collect(), gap, width);
        let sections = join(items, rows, &fixed, width);
        Shape { hold: v.inner, kg: sections.iter().map(|s| s.kg).sum(), sections, front, rear }
    }
}

impl Part {
    pub fn end(&self) -> i32 {
        self.g.pos[0] + self.g.dim()[0]
    }
    pub fn right(&self) -> i32 {
        self.g.pos[1] + self.g.dim()[1]
    }
    pub fn top(&self) -> i32 {
        self.g.pos[2] + self.g.dim()[2]
    }
    /// Layers whose underside lies below `z`.
    fn below(&self, z: i32) -> i32 {
        let up = z.saturating_sub(self.g.pos[2]).max(0);
        (up / self.g.unit[2] + (up % self.g.unit[2] > 0) as i32).min(self.g.n[2] as i32)
    }
    /// Weight of the pieces whose underside lies at `z` or higher.
    fn above(&self, z: i32) -> f64 {
        let [nx, ny, nz] = self.g.n;
        self.kg * (nz as i32 - self.below(z)) as f64 * nx as f64 * ny as f64
    }
}

impl Span {
    pub fn len(&self) -> i32 {
        self.to - self.from
    }
    pub fn kg_above(&self, z: i32) -> f64 {
        self.parts.iter().map(|(p, share)| p.above(z) * share).sum()
    }
    /// Lowest height at or over `z` on which pieces stand.
    pub fn level(&self, z: i32) -> Option<i32> {
        let next = |p: &Part| (p.below(z) < p.g.n[2] as i32).then(|| p.g.pos[2] + p.below(z) * p.g.unit[2]);
        self.parts.iter().filter_map(|(p, _)| next(p)).min()
    }
}

impl Section {
    pub fn len(&self) -> i32 {
        self.to - self.from
    }
    pub fn parts(&self) -> impl Iterator<Item = &Part> {
        self.rows.iter().flat_map(|r| &r.parts)
    }
    pub fn kg_above(&self, z: i32) -> f64 {
        self.parts().map(|p| p.above(z)).sum()
    }

    /// Places for `n` straps. With fewer straps than rows the first and the last row get
    /// one and the others are spread between them (CTU Code p. 251); with more, every row
    /// gets one and the rest goes where the weight is.
    pub fn seats(&self, n: u32, width: i32) -> Vec<i32> {
        let (n, rows) = (n as usize, self.rows.len());
        let mut each = vec![(n >= rows) as u32; rows];
        let middle = |i: usize| (self.rows[i].from + self.rows[i].to) as f64 / 2.0;
        for k in 0..if n < rows { n } else { n - rows } {
            let row = if n >= rows {
                let load = |i: usize| self.rows[i].kg / (each[i] + 1) as f64;
                (0..rows).max_by(|&a, &b| load(a).total_cmp(&load(b)).then(b.cmp(&a)))
            } else {
                let (first, last) = (middle(0), middle(rows - 1));
                let ideal = if n == 1 { (self.from + self.to) as f64 / 2.0 } else { first + (last - first) * k as f64 / (n - 1) as f64 };
                (0..rows).filter(|&i| each[i] == 0).min_by(|&a, &b| (middle(a) - ideal).abs().total_cmp(&(middle(b) - ideal).abs()))
            };
            each[row.unwrap()] += 1;
        }
        self.rows.iter().zip(each).flat_map(|(r, n)| r.seats(n, width)).collect()
    }
}

impl Row {
    /// Evenly spread over the row, each on the middle of pieces, never over a gap.
    fn seats(&self, n: u32, width: i32) -> Vec<i32> {
        let share = (self.to - self.from) as f64 / n.max(1) as f64;
        (0..n)
            .map(|i| {
                let ideal = self.from as f64 + (i as f64 + 0.5) * share;
                let (lo, hi) = ((ideal - 0.45 * share).ceil() as i32, (ideal + 0.45 * share).floor() as i32);
                let score = |x: i32| seat(&self.parts, x, width) - 1.2 * (x as f64 - ideal).abs() / share;
                let tries = [ideal as i32].into_iter().chain((lo..=hi).step_by(10)).map(|x| (score(x), x));
                tries.reduce(|a, b| if b.0 > a.0 { b } else { a }).unwrap().1
            })
            .collect()
    }

    pub fn outline(&self, x: i32, width: i32) -> Vec<[i32; 2]> {
        outline(self.parts.iter().filter(|p| p.g.pos[0] <= x && x <= p.end()), width)
    }
}

/// Outline of goods side by side, from the left rail over them to the right one, as
/// `[y, z]`: their upper convex hull.
fn outline<'a>(parts: impl Iterator<Item = &'a Part>, width: i32) -> Vec<[i32; 2]> {
    let mut at = vec![[-1, 0], [width + 1, 0]];
    parts.for_each(|p| at.extend([[p.g.pos[1], p.top()], [p.right(), p.top()]]));
    at.sort_unstable();
    let mut hull: Vec<[i32; 2]> = Vec::new();
    for p in at {
        while let [.., a, b] = hull[..] {
            let turn = (b[0] - a[0]) as i64 * (p[1] - b[1]) as i64 - (b[1] - a[1]) as i64 * (p[0] - b[0]) as i64;
            if turn < 0 {
                break;
            }
            hull.pop();
        }
        hull.push(p);
    }
    hull
}

/// How well a strap lies at `x`: 1 in the middle of the pieces it bends over, 0 on an edge.
fn seat(parts: &[Part], x: i32, width: i32) -> f64 {
    let here = || parts.iter().filter(|p| p.g.pos[0] <= x && x <= p.end());
    let path = outline(here(), width);
    let mut worst = if path.len() > 2 { 1.0 } else { -1.0 };
    for p in here().filter(|p| path.contains(&[p.g.pos[1], p.top()]) || path.contains(&[p.right(), p.top()])) {
        let r = (x - p.g.pos[0]).rem_euclid(p.g.unit[0]);
        let clear = r.min(p.g.unit[0] - r);
        // All of the 50 mm of a strap lies on the piece.
        worst = f64::min(worst, if clear < 40 { -1.0 } else { 2.0 * clear as f64 / p.g.unit[0] as f64 });
    }
    worst
}

/// Smaller of the two angles at which a strap crosses the height `z`.
pub fn angle_at(path: &[[i32; 2]], z: i32) -> f64 {
    let climb = |a: [i32; 2], b: [i32; 2]| ((b[1] - a[1]) as f64).atan2((b[0] - a[0]).abs() as f64).to_degrees();
    let left = path.windows(2).find(|w| w[0][1] <= z && z < w[1][1]).map(|w| climb(w[0], w[1]));
    let right = path.windows(2).rev().find(|w| w[1][1] <= z && z < w[0][1]).map(|w| climb(w[1], w[0]));
    left.unwrap_or(0.0).min(right.unwrap_or(0.0))
}

// ------------------------------------------------------------------ rows and spans

fn cut(items: &[Item], groups: &[Group]) -> Vec<Row> {
    let mut planes = BTreeSet::new();
    for g in groups {
        planes.extend((0..=g.n[0] as i32).map(|k| g.pos[0] + k * g.unit[0]));
    }
    planes.retain(|&p| {
        groups.iter().all(|g| {
            let from = g.pos[0];
            p <= from || p >= from + g.dim()[0] || (p - from) % g.unit[0] == 0
        })
    });
    let planes: Vec<i32> = planes.into_iter().collect();
    planes.windows(2).filter_map(|w| row(items, groups, w[0], w[1])).collect()
}

fn row(items: &[Item], groups: &[Group], from: i32, to: i32) -> Option<Row> {
    let mut parts = Vec::new();
    for g in groups {
        let (lo, hi) = (g.pos[0].max(from), (g.pos[0] + g.dim()[0]).min(to));
        if lo < hi {
            let g = Group { pos: [lo, g.pos[1], g.pos[2]], n: [((hi - lo) / g.unit[0]) as u32, g.n[1], g.n[2]], ..*g };
            parts.push(Part { item: g.item as usize, kg: items[g.item as usize].weight, g });
        }
    }
    if parts.is_empty() {
        return None;
    }
    let floor = || parts.iter().filter(|p| p.g.pos[2] == 0);
    let lanes = union(floor().map(|p| [p.g.pos[1], p.right()]).collect()) as i64;
    let area: i64 = floor().map(|p| p.g.dim()[0] as i64 * p.g.dim()[1] as i64).sum();
    let hollow = if lanes > 0 { (to - from) - (area / lanes) as i32 } else { 0 };
    Some(Row { from, to, kg: parts.iter().map(|p| p.above(0)).sum(), hollow, parts })
}

fn spans(rows: &[Row], fixed: &[Cuboid], width: i32) -> Vec<Span> {
    let mut out = Vec::new();
    for r in rows {
        let ends: BTreeSet<i32> = r.parts.iter().flat_map(|p| [p.g.pos[0], p.end()]).collect();
        let ends: Vec<i32> = ends.into_iter().collect();
        for w in ends.windows(2) {
            let (from, to) = (w[0], w[1]);
            let parts: Vec<(Part, f64)> = r
                .parts
                .iter()
                .filter(|p| p.g.pos[0] < to && from < p.end())
                .map(|p| (*p, (to - from) as f64 / p.g.dim()[0] as f64))
                .collect();
            if parts.is_empty() {
                continue;
            }
            let here = || parts.iter().map(|(p, _)| p);
            let taken = |z: i32| {
                let goods: i32 = here().filter(|p| p.g.pos[2] <= z && z < p.top()).map(|p| p.g.dim()[1]).sum();
                let walls =
                    fixed.iter().filter(|c| c.a[2] <= z && z < c.b[2] && c.a[0] < to && from < c.b[0]).map(|c| c.size(1)).sum::<i32>();
                goods + walls
            };
            out.push(Span {
                from,
                to,
                top: here().map(Part::top).max().unwrap(),
                free: (width - taken(0)).max(0),
                contact: reach(here(), |z| width - taken(z) <= VOID),
                back: reach(here(), |z| 2 * taken(z) >= width),
                path: outline(here(), width),
                parts,
            });
        }
    }
    out
}

/// Height reached from the floor while `full` holds.
fn reach<'a>(parts: impl Iterator<Item = &'a Part>, full: impl Fn(i32) -> bool) -> i32 {
    let mut breaks = BTreeSet::from([0]);
    parts.for_each(|p| breaks.extend([p.g.pos[2], p.top()]));
    let breaks: Vec<i32> = breaks.into_iter().collect();
    breaks.windows(2).take_while(|w| full(w[0])).last().map_or(0, |w| w[1])
}

/// Length covered by a set of intervals.
fn union(mut v: Vec<[i32; 2]>) -> i32 {
    v.sort_unstable();
    let (mut sum, mut end) = (0, i32::MIN);
    for [a, b] in v {
        sum += (b - a.max(end)).max(0);
        end = end.max(b);
    }
    sum
}

fn against(parts: Vec<Part>, gap: i32, width: i32) -> Face {
    let taken = |z: i32| union(parts.iter().filter(|p| p.g.pos[2] <= z && z < p.top()).map(|p| [p.g.pos[1], p.right()]).collect());
    let height = reach(parts.iter(), |z| 2 * taken(z) >= width);
    let mut breaks = BTreeSet::from([0, height]);
    parts.iter().for_each(|p| breaks.extend([p.g.pos[2].min(height), p.top().min(height)]));
    let breaks: Vec<i32> = breaks.into_iter().collect();
    let area: f64 = breaks.windows(2).map(|w| (w[1] - w[0]) as f64 * taken(w[0]) as f64).sum();
    let width = if height > 0 { (area / height as f64 / (width - VOID).max(1) as f64).min(1.0) } else { 0.0 };
    Face { gap, height, width }
}

// ------------------------------------------------------------------ sections

/// What a run of rows looks like from outside.
struct Look {
    from: i32,
    to: i32,
    stops: BTreeSet<u32>,
    kinds: BTreeSet<u8>,
    /// Means along the run: height, free width on the floor, load per mm.
    top: f64,
    free: f64,
    load: f64,
}

fn look(items: &[Item], rows: &[Row], width: i32) -> Look {
    let parts = || rows.iter().flat_map(|r| &r.parts);
    let len = |r: &Row| (r.to - r.from) as f64;
    let total: f64 = rows.iter().map(len).sum();
    let floor: f64 = parts().filter(|p| p.g.pos[2] == 0).map(|p| p.g.dim()[0] as f64 * p.g.dim()[1] as f64).sum();
    Look {
        from: rows[0].from,
        to: rows[rows.len() - 1].to,
        stops: parts().map(|p| items[p.item].stop).collect(),
        kinds: parts().filter(|p| p.g.pos[2] == 0).map(|p| items[p.item].kind as u8).collect(),
        top: rows.iter().map(|r| r.parts.iter().map(Part::top).max().unwrap() as f64 * len(r)).sum::<f64>() / total,
        free: width as f64 - floor / total,
        load: rows.iter().map(|r| r.kg).sum::<f64>() / total,
    }
}

impl Look {
    /// Difference to the next run, 1 where the eye sees another block; none when the two
    /// may not be one section.
    fn differs(&self, next: &Look) -> Option<f64> {
        if next.from - self.to > TOUCH || self.stops != next.stops || self.kinds != next.kinds {
            return None;
        }
        let heavy = (self.load - next.load).abs() / self.load.max(next.load).max(1e-9) / 0.25;
        Some(((self.top - next.top).abs() / STEP).max((self.free - next.free).abs() / STEP).max(heavy))
    }
}

fn join(items: &[Item], rows: Vec<Row>, fixed: &[Cuboid], width: i32) -> Vec<Section> {
    let mut runs: Vec<(Vec<Row>, Look)> = Vec::new();
    for r in rows {
        let next = look(items, std::slice::from_ref(&r), width);
        match runs.last_mut() {
            Some((run, l)) if l.differs(&next).is_some_and(|d| d <= 1.0) => {
                run.push(r);
                *l = look(items, run, width);
            }
            _ => runs.push((vec![r], next)),
        }
    }
    // Short remains join the neighbour that looks most like them, the shortest first.
    loop {
        let differs = |i: usize| runs[i].1.differs(&runs[i + 1].1);
        let near = |i: usize| {
            let left = (i > 0).then(|| differs(i - 1)).flatten().map(|d| (d, i));
            let right = (i + 1 < runs.len()).then(|| differs(i)).flatten().map(|d| (d, i + 1));
            left.into_iter().chain(right).filter(|n| n.0 <= APART).min_by(|a, b| a.0.total_cmp(&b.0)).map(|(_, second)| second)
        };
        let len = |i: usize| runs[i].1.to - runs[i].1.from;
        let Some(second) = (0..runs.len()).filter(|&i| len(i) < SHORT).filter_map(|i| Some((len(i), near(i)?))).min().map(|(_, s)| s)
        else {
            break;
        };
        let (tail, _) = runs.remove(second);
        let (run, l) = &mut runs[second - 1];
        run.extend(tail);
        *l = look(items, run, width);
    }
    let mut end = 0;
    runs.into_iter()
        .map(|(rows, l)| {
            let gap = l.from - end;
            end = l.to;
            section(gap, rows, fixed, width)
        })
        .collect()
}

fn section(gap: i32, rows: Vec<Row>, fixed: &[Cuboid], width: i32) -> Section {
    let mut levels = BTreeSet::from([0]);
    for p in rows.iter().flat_map(|r| &r.parts) {
        levels.extend((0..p.g.n[2] as i32).map(|k| p.g.pos[2] + k * p.g.unit[2]));
    }
    let spans = spans(&rows, fixed, width);
    let kg: f64 = rows.iter().map(|r| r.kg).sum();
    let mut towers: Vec<Tower> = rows.iter().flat_map(stacks).collect();
    // Goods that overhang the floor pieces below them must not get lost.
    let seen: f64 = towers.iter().map(|t| t.kg).sum();
    for t in &mut towers {
        t.kg *= kg / seen;
        let mid = (t.x[0] + t.x[1]) / 2;
        t.span = spans.iter().position(|s| mid < s.to).unwrap_or(0);
    }
    Section {
        from: rows[0].from,
        to: rows[rows.len() - 1].to,
        gap,
        kg,
        top: spans.iter().map(|s| s.top).max().unwrap_or(0),
        levels: levels.into_iter().collect(),
        towers,
        rows,
        spans,
    }
}

fn stacks(r: &Row) -> Vec<Tower> {
    let mut out = Vec::new();
    for base in r.parts.iter().filter(|p| p.g.pos[2] == 0) {
        let foot = Cuboid::at(base.g.pos, base.g.dim());
        let over: Vec<&Part> = r
            .parts
            .iter()
            .filter(|p| p.g.pos[2] > 0 && foot.footprint_overlap(&Cuboid::at(p.g.pos, p.g.dim())) > 0)
            .chain([base])
            .collect();
        let [ux, uy, _] = base.g.unit;
        for i in 0..base.g.n[0] as i32 {
            for j in 0..base.g.n[1] as i32 {
                let (x0, y0) = (base.g.pos[0] + i * ux, base.g.pos[1] + j * uy);
                let (x1, y1) = (x0 + ux, y0 + uy);
                let (mut kg, mut mx, mut my, mut mz) = (0.0, 0.0, 0.0, 0.0);
                for p in &over {
                    let (px, py) = (p.g.pos[0], p.g.pos[1]);
                    let (dx, dy) = (overlap(x0, x1, px, p.end()) as f64, overlap(y0, y1, py, p.right()) as f64);
                    let w = p.kg * p.g.n[2] as f64 * dx * dy / (p.g.unit[0] as f64 * p.g.unit[1] as f64);
                    kg += w;
                    mx += w * (x0.max(px) as f64 + dx / 2.0);
                    my += w * (y0.max(py) as f64 + dy / 2.0);
                    mz += w * (p.g.pos[2] + p.top()) as f64 / 2.0;
                }
                if kg > 0.0 {
                    let near = |m: f64, a: i32, b: i32| (m / kg - a as f64).min(b as f64 - m / kg);
                    out.push(Tower {
                        kg,
                        d: mz / kg,
                        bx: near(mx, x0, x1),
                        by: near(my, y0, y1),
                        x: [x0, x1],
                        item: base.item,
                        across: 1,
                        span: 0,
                    });
                }
            }
        }
    }
    let ends: Vec<[i32; 2]> = out.iter().map(|t| t.x).collect();
    for t in &mut out {
        let mid = t.x[0] + t.x[1];
        t.across = ends.iter().filter(|x| 2 * x[0] < mid && mid < 2 * x[1]).count() as u32;
    }
    out
}
