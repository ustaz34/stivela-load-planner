//! Finds blocks that make a tight pair.
//!
//! Two blocks may stand side by side when hardly any room is lost between them, so the two
//! dimensions across the joint have to be nearly equal. How nearly follows from the least
//! fill a block must have and from the lengths of the two: the longer the partner, the
//! less it may differ. Blocks are therefore sorted by length into shelves, and on each
//! shelf by their two other dimensions into the cells of a grid. A block then only meets
//! the partners in the few cells around its own size. Out of tens of millions of possible
//! pairs this leaves little more than the few thousand that fit.

use super::blocks::Block;

/// Each cell of the grid covers sizes that differ by about this much.
const CELL: f64 = 1.06;

/// Number of the grid line for every size along one axis of the hold.
pub struct Scale {
    line: Vec<u8>,
    lines: usize,
}

impl Scale {
    pub fn new(blocks: &[Block], axis: usize, size: i32) -> Self {
        let mut line = vec![0u8; size.max(0) as usize + 1];
        let least = blocks.iter().map(|b| b.dim[axis]).min().unwrap_or(1).max(1);
        let mut from = least as usize;
        let mut n = 0u8;
        while from < line.len() {
            let to = (from + 1).max((from as f64 * CELL) as usize).min(line.len());
            // The last line takes whatever is left, should there ever be too many.
            let to = if n == u8::MAX { line.len() } else { to };
            line[from..to].fill(n);
            from = to;
            if from < line.len() {
                n += 1;
            }
        }
        Self { line, lines: n as usize + 1 }
    }

    #[inline]
    fn of(&self, d: i32) -> usize {
        self.line[(d.max(0) as usize).min(self.line.len() - 1)] as usize
    }
}

/// How many partners are tested at once.
const LANES: usize = 8;

/// More than the few steps of the quick test can be off by in single precision.
const MARGIN: f32 = 1.000_002;

/// All blocks in the order needed to find partners along one axis.
pub struct Partners<'a> {
    pub axis: usize,
    /// Scales of the two dimensions that have to match, and which these are.
    scale: [&'a Scale; 2],
    across: [usize; 2],
    min_fill: f64,
    /// Size of the hold along the axis.
    room: i32,
    shelves: Vec<Shelf>,
    /// First entry of every cell, shelf by shelf and row by row.
    start: Vec<u32>,
    /// What the quick test needs, in columns: both dimensions that have to match, the
    /// length and the volume.
    columns: [Vec<f32>; 4],
    ids: Vec<u32>,
}

/// Blocks whose lengths differ by less than a factor of four.
struct Shelf {
    shortest: i32,
    longest: i32,
    /// Number of its first cell.
    base: usize,
}

impl<'a> Partners<'a> {
    pub fn new(blocks: &[Block], axis: usize, size: [i32; 3], scales: &'a [Scale; 3], min_fill: f64) -> Self {
        let across = [(axis + 1) % 3, (axis + 2) % 3];
        let scale = across.map(|a| &scales[a]);
        let cells = scale[0].lines * scale[1].lines;
        // Without any slack the length does not matter and one shelf will do.
        let class = |len: i32| if min_fill >= 1.0 { 0 } else { len.max(1).ilog2() as usize / 2 };
        let mut span = [(i32::MAX, 0); 16];
        for b in blocks {
            let len = b.dim[axis];
            let s = &mut span[class(len)];
            *s = (s.0.min(len), s.1.max(len));
        }
        let mut shelves = Vec::new();
        let mut base = [0; 16];
        for (&(shortest, longest), base) in span.iter().zip(&mut base) {
            if shortest <= longest {
                *base = shelves.len() * cells;
                shelves.push(Shelf { shortest, longest, base: *base });
            }
        }
        // Counting first tells where every cell begins.
        let cell = |b: &Block| {
            let [u, v] = across.map(|a| b.dim[a]);
            base[class(b.dim[axis])] + scale[0].of(u) * scale[1].lines + scale[1].of(v)
        };
        let of: Vec<u32> = blocks.iter().map(|b| cell(b) as u32).collect();
        let mut start = vec![0u32; shelves.len() * cells + 1];
        for &c in &of {
            start[c as usize + 1] += 1;
        }
        for c in 1..start.len() {
            start[c] += start[c - 1];
        }
        let mut next = start.clone();
        // A few unused entries at the end let every group of lanes be read in one piece.
        let mut columns = [(); 4].map(|_| vec![0f32; blocks.len() + LANES]);
        let mut ids = vec![0u32; blocks.len()];
        for (i, (b, &c)) in blocks.iter().zip(&of).enumerate() {
            let at = next[c as usize] as usize;
            next[c as usize] += 1;
            for (column, d) in columns.iter_mut().zip([across[0], across[1], axis]) {
                column[at] = b.dim[d] as f32;
            }
            columns[3][at] = b.volume as f32;
            ids[at] = i as u32;
        }
        Self { axis, scale, across, min_fill, room: size[axis], shelves, start, columns, ids }
    }

    /// Calls `found` with every block that makes a tight pair with block `p` along the axis.
    #[inline]
    pub fn find(&self, blocks: &[Block], p: usize, mut found: impl FnMut(usize)) {
        let p = &blocks[p];
        let len = p.dim[self.axis];
        let room = self.room - len;
        let [pu, pv] = self.across.map(|a| p.dim[a]);
        let f = self.min_fill;
        // Length of a solid block of the same cross-section and volume.
        let own = p.volume as f64 / (pu as f64 * pv as f64);
        for s in &self.shelves {
            if room < s.shortest {
                continue;
            }
            // A partner that is smaller across the joint leaves a gap beside itself, a
            // larger one leaves a gap beside `p`. The gap may take what the least fill
            // allows. That bounds the ratio of the two sizes from below, most loosely for
            // the shortest partner, and from above, most loosely for the longest.
            let least = f - (own - f * len as f64).max(0.0) / s.shortest as f64;
            let most = (f * len as f64 - (1.0 - f) * room.min(s.longest) as f64) / own;
            let most = if most > 0.0 { 1.0 / most } else { f64::MAX };
            let lines = |scale: &Scale, d: i32| {
                let (lo, hi) = (d as f64 * least - 1e-6, d as f64 * most + 1e-6);
                (scale.of(lo as i32), scale.of(hi as i32))
            };
            let (u0, u1) = lines(self.scale[0], pu);
            let (v0, v1) = lines(self.scale[1], pv);
            for u in u0..=u1 {
                let row = s.base + u * self.scale[1].lines;
                let (from, to) = (self.start[row + v0] as usize, self.start[row + v1 + 1] as usize);
                for at in (from..to).step_by(LANES) {
                    let hit = self.quick(p, at, room);
                    if hit == [0; LANES] {
                        continue;
                    }
                    for (&id, _) in self.ids[at..to].iter().zip(&hit).filter(|h| *h.1 != 0) {
                        let q = &blocks[id as usize];
                        let across = self.across.map(|a| p.dim[a].max(q.dim[a]) as f64);
                        let bound = (len + q.dim[self.axis]) as f64 * across[0] * across[1];
                        if (p.volume + q.volume) as f64 >= f * bound {
                            found(id as usize);
                        }
                    }
                }
            }
        }
    }

    /// Marks those of the next few entries that may be tight partners of `p`. Written so
    /// that compilers turn it into vector instructions.
    #[inline]
    fn quick(&self, p: &Block, at: usize, room: i32) -> [i32; LANES] {
        let mut hit = [0; LANES];
        let [Some(us), Some(vs), Some(ls), Some(volumes)] = self.columns.each_ref().map(|c| c[at..].first_chunk::<LANES>()) else {
            return hit;
        };
        let [pu, pv] = self.across.map(|a| p.dim[a] as f32);
        let (len, room, volume) = (p.dim[self.axis] as f32, room as f32, p.volume as f32);
        let fill = self.min_fill as f32 / MARGIN;
        for i in 0..LANES {
            let u = if us[i] > pu { us[i] } else { pu };
            let v = if vs[i] > pv { vs[i] } else { pv };
            let tight = volume + volumes[i] >= (len + ls[i]) * u * v * fill;
            hit[i] = -((tight & (ls[i] <= room)) as i32);
        }
        hit
    }
}

#[cfg(test)]
mod tests {
    use super::super::blocks::Build;
    use super::super::testing::Rng;
    use super::*;

    fn block(dim: [i32; 3], volume: i64) -> Block {
        Block {
            dim,
            boxes: 1,
            value: 0.0,
            volume,
            weight: 0.0,
            press: 0.0,
            top: 0.0,
            lid: [dim[0], dim[1]],
            floor_only: false,
            stage: 0,
            on_pallets: false,
            pallet_top: 0,
            lid_pallets: false,
            com_x: 0.0,
            need: vec![],
            build: Build::Join { axis: 0, a: 0, b: 0 },
        }
    }

    #[test]
    fn finds_exactly_the_tight_partners() {
        let mut r = Rng(1);
        let mut pairs = 0;
        for round in 0..80 {
            let size = [r.range(50, 14_000), r.range(50, 2_500), r.range(50, 2_700)];
            let min_fill = [0.9, 0.95, 0.98, 0.99, 1.0][round % 5];
            // Few different sizes, some of them off by a little, so that many pairs are close.
            let sizes = size.map(|s| (0..4).map(|_| r.range(1, s)).collect::<Vec<i32>>());
            let blocks: Vec<Block> = (0..r.range(1, 200))
                .map(|_| {
                    let dim = [0, 1, 2].map(|a| (r.pick(&sizes[a]) * r.range(97, 100) / 100).max(1));
                    let solid: i64 = dim.iter().map(|&d| d as i64).product();
                    let waste = (solid as f64 * (1.0 - min_fill)) as i64;
                    block(dim, solid - r.pick(&[0, waste / 3, waste]))
                })
                .collect();
            let scales = [0, 1, 2].map(|a| Scale::new(&blocks, a, size[a]));
            for axis in 0..3 {
                let partners = Partners::new(&blocks, axis, size, &scales, min_fill);
                for (i, p) in blocks.iter().enumerate() {
                    let mut found = Vec::new();
                    partners.find(&blocks, i, |q| found.push(q));
                    found.sort_unstable();
                    let tight = |q: &Block| {
                        let mut dim = [0, 1, 2].map(|a| p.dim[a].max(q.dim[a]));
                        dim[axis] = p.dim[axis] + q.dim[axis];
                        let around: f64 = dim.iter().map(|&d| d as f64).product();
                        dim[axis] <= size[axis] && (p.volume + q.volume) as f64 >= min_fill * around
                    };
                    let expected: Vec<usize> = (0..blocks.len()).filter(|&q| tight(&blocks[q])).collect();
                    assert_eq!(found, expected, "round {round}, axis {axis}, block {i}");
                    pairs += found.len();
                }
            }
        }
        assert!(pairs > 10_000, "only {pairs} pairs, the test looks at nothing");
    }
}
