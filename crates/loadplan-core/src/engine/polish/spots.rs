//! Finds the places where a box that was left out would push out little compared with the
//! free room around it.
//!
//! A box is only tried where it touches something along the length and along the width, and
//! stands on, or hangs under, something. That still makes hundreds of thousands of places,
//! so whole columns of them are ruled out at once by the free volume around them, and the
//! boxes in the way are read off with bit sets.

use super::{AIR, EASE, HITS, Mask, PAIRS, Polish, RATIO, SIDES, SPOTS, Spot, WORDS};
use crate::geom::{Cuboid, overlap};

/// Free volume of any region, read from running sums over a coarse grid.
#[derive(Default)]
pub(super) struct Air {
    /// Nearest grid line of every coordinate, by axis.
    line: [Vec<u16>; 3],
    n: [usize; 3],
    step: [f32; 3],
    /// Free volume below three grid lines, in the order x, y, z.
    sum: Vec<f32>,
}

/// Most grid lines across the height, with room for the shift by `& (LAYERS - 1)`.
const LAYERS: usize = 32;

impl Air {
    const CELLS: [usize; 3] = [48, 20, 20];

    pub(super) fn new(size: &[i32; 3]) -> Self {
        let n = [0, 1, 2].map(|a| Self::CELLS[a].min(size[a].max(1) as usize));
        let step = [0, 1, 2].map(|a| size[a] as f32 / n[a] as f32);
        let line = [0, 1, 2].map(|a| (0..=size[a]).map(|c| (c as f32 / step[a] + 0.5) as u16).collect());
        Self { line, n, step, sum: Vec::new() }
    }

    pub(super) fn fill(&mut self, boxes: &[Cuboid]) {
        let [nx, ny, nz] = self.n;
        let (sy, sx) = (nz + 1, (nz + 1) * (ny + 1));
        self.sum.clear();
        self.sum.resize(sx * (nx + 1), 0.0);
        let whole = self.step[0] * self.step[1] * self.step[2];
        for x in 1..=nx {
            for y in 1..=ny {
                let row = x * sx + y * sy;
                self.sum[row + 1..row + nz + 1].fill(whole);
            }
        }
        let mut part: [Vec<(usize, f32)>; 3] = Default::default();
        for b in boxes {
            for (a, part) in part.iter_mut().enumerate() {
                part.clear();
                let (lo, hi) = (b.a[a] as f32 / self.step[a], b.b[a] as f32 / self.step[a]);
                let mut i = lo as usize;
                while (i as f32) < hi && i < self.n[a] {
                    part.push((i + 1, (hi.min(i as f32 + 1.0) - lo.max(i as f32)).max(0.0) * self.step[a]));
                    i += 1;
                }
            }
            for &(x, dx) in &part[0] {
                for &(y, dy) in &part[1] {
                    let row = x * sx + y * sy;
                    for &(z, dz) in &part[2] {
                        self.sum[row + z] -= dx * dy * dz;
                    }
                }
            }
        }
        for x in 1..=nx {
            for y in 1..=ny {
                let row = x * sx + y * sy;
                let mut run = 0.0;
                for z in 1..=nz {
                    run += self.sum[row + z];
                    self.sum[row + z] = run + self.sum[row + z - sy] + self.sum[row + z - sx] - self.sum[row + z - sx - sy];
                }
            }
        }
    }
}

/// Where the boxes of a plan begin and end along one axis.
#[derive(Default)]
pub(super) struct Edges {
    /// Different coordinates at which boxes begin, with the boxes that do.
    starts: Vec<(i32, Mask)>,
    ends: Vec<(i32, Mask)>,
    /// `begun[k]`: boxes that begin at one of the first `k` starts.
    begun: Vec<Mask>,
    /// `over[k]`: boxes that end at one of the first `k` ends.
    over: Vec<Mask>,
    /// Number of starts below a coordinate, and of ends not above it.
    starts_below: Vec<u16>,
    ends_upto: Vec<u16>,
}

impl Edges {
    pub(super) fn fill(&mut self, a: usize, size: i32, boxes: &[Cuboid], order: &mut Vec<(i32, u16)>) {
        let mut group = |of: &dyn Fn(&Cuboid) -> i32, list: &mut Vec<(i32, Mask)>, sums: &mut Vec<Mask>| {
            order.clear();
            order.extend(boxes.iter().enumerate().map(|(i, b)| (of(b), i as u16)));
            order.sort_unstable();
            list.clear();
            sums.clear();
            let mut all = [0u64; WORDS];
            sums.push(all);
            for &(c, i) in order.iter() {
                if list.last().is_none_or(|l| l.0 != c) {
                    list.push((c, [0; WORDS]));
                    sums.push(all);
                }
                let (w, bit) = (i as usize / 64, 1u64 << (i % 64));
                list.last_mut().unwrap().1[w] |= bit;
                all[w] |= bit;
                *sums.last_mut().unwrap() = all;
            }
        };
        group(&|b| b.a[a], &mut self.starts, &mut self.begun);
        group(&|b| b.b[a], &mut self.ends, &mut self.over);
        self.starts_below.clear();
        self.ends_upto.clear();
        let (mut s, mut e) = (0, 0);
        for c in 0..=size {
            while s < self.starts.len() && self.starts[s].0 < c {
                s += 1;
            }
            while e < self.ends.len() && self.ends[e].0 <= c {
                e += 1;
            }
            self.starts_below.push(s as u16);
            self.ends_upto.push(e as u16);
        }
    }

    /// Boxes that begin exactly at `c`.
    fn starting(&self, c: i32) -> Mask {
        let k = self.starts_below[c as usize] as usize;
        self.starts.get(k).filter(|s| s.0 == c).map_or([0; WORDS], |s| s.1)
    }

    /// Boxes that end exactly at `c`.
    fn ending(&self, c: i32) -> Mask {
        let k = self.ends_upto[c as usize] as usize;
        if k > 0 && self.ends[k - 1].0 == c { self.ends[k - 1].1 } else { [0; WORDS] }
    }
}

/// All positions along one axis that are worth a look for a box of a given length.
#[derive(Default)]
pub(super) struct Line {
    at: Vec<i32>,
    /// Boxes that share this stretch of the axis.
    inside: Vec<Mask>,
    /// Boxes that give the position a reason: neighbours it touches and, with full support,
    /// boxes below it whose edge it follows.
    touch: Vec<Mask>,
    /// Boxes that end where this one begins. Along the height these carry it.
    under: Vec<Mask>,
    wall: Vec<bool>,
    /// Grid lines around the widened stretch.
    grid: Vec<[u16; 2]>,
    /// Changed regions within reach.
    near: Vec<u64>,
}

fn join(a: Mask, b: &Mask) -> Mask {
    std::array::from_fn(|w| a[w] | b[w])
}

impl Line {
    #[allow(clippy::too_many_arguments)]
    fn fill(&mut self, a: usize, len: i32, size: i32, margin: i32, full: bool, e: &Edges, air: &Air, fresh: &[Cuboid]) {
        let end = size - len;
        self.at.clear();
        self.at.push(0);
        self.at.extend(e.ends.iter().map(|v| v.0).filter(|&x| x <= end));
        if !full || a < 2 {
            self.at.push(end);
            self.at.extend(e.starts.iter().map(|v| v.0 - len).filter(|&x| x >= 0));
        }
        if full && a < 2 {
            self.at.extend(e.starts.iter().map(|v| v.0).filter(|&x| x <= end));
            self.at.extend(e.ends.iter().map(|v| v.0 - len).filter(|&x| x >= 0));
        }
        self.at.sort_unstable();
        self.at.dedup();
        self.inside.clear();
        self.touch.clear();
        self.under.clear();
        self.wall.clear();
        self.grid.clear();
        self.near.clear();
        for &x in &self.at {
            let begun = &e.begun[e.starts_below[(x + len) as usize] as usize];
            let over = &e.over[e.ends_upto[x as usize] as usize];
            self.inside.push(std::array::from_fn(|w| begun[w] & !over[w]));
            let under = e.ending(x);
            let mut touch = join(under, &e.starting(x + len));
            if full {
                touch = join(join(touch, &e.starting(x)), &e.ending(x + len));
            }
            self.under.push(under);
            self.touch.push(touch);
            self.wall.push(x == 0 || x == end);
            let g = |c: i32| air.line[a][c.clamp(0, size) as usize];
            self.grid.push([g(x - margin), g(x + len + margin)]);
            let mut near = 0;
            for (k, f) in fresh.iter().take(64).enumerate() {
                near |= ((f.a[a] <= x + len && f.b[a] >= x) as u64) << k;
            }
            self.near.push(near);
        }
    }
}

impl Polish {
    /// Collects the best places for the boxes left out, best first. When `fresh` holds
    /// regions that have just changed, only places near them are looked at.
    pub(super) fn find_spots(&mut self, fresh: &[Cuboid]) {
        self.spots.clear();
        self.seen.clear();
        let mut order = Vec::new();
        for a in 0..3 {
            self.edges[a].fill(a, self.size[a], &self.boxes, &mut order);
        }
        self.find_carried();
        match self.boxes.len().div_ceil(64) {
            0..=2 => self.scan_spots::<2>(fresh),
            3 => self.scan_spots::<3>(fresh),
            4 => self.scan_spots::<4>(fresh),
            _ => self.scan_spots::<WORDS>(fresh),
        }
        let n = self.spots.len();
        let last = self.thin_spots(SPOTS);
        if fresh.is_empty() {
            // Plans of one search are alike, so the next one can ignore from the start what
            // was not good enough here.
            self.bar = if n < SPOTS { self.bar * EASE } else { last };
        }
        self.spots.sort_unstable_by(by_merit);
    }

    /// Keeps the best `m` spots and returns the merit of the last of them.
    fn thin_spots(&mut self, m: usize) -> f32 {
        if self.spots.len() <= m {
            return 0.0;
        }
        self.spots.select_nth_unstable_by(m, by_merit);
        self.spots.truncate(m);
        self.spots.iter().map(|s| s.merit).fold(f32::INFINITY, f32::min)
    }

    /// With full support: which boxes have to go too when one is taken away, because they
    /// stand on it directly or by way of others.
    fn find_carried(&mut self) {
        self.carried.clear();
        if !self.full {
            return;
        }
        self.carried.resize(self.boxes.len(), [0; WORDS]);
        let mut order: Vec<u16> = (0..self.boxes.len() as u16).collect();
        order.sort_unstable_by_key(|&i| (-self.boxes[i as usize].a[2], i));
        for &i in &order {
            let c = self.boxes[i as usize];
            if c.b[2] == self.size[2] {
                continue;
            }
            let on = self.edges[2].starting(c.b[2]);
            let mut all = [0; WORDS];
            each(&on, |j| {
                if c.footprint_overlap(&self.boxes[j]) > 0 {
                    all = join(all, &self.carried[j]);
                    all[j / 64] |= 1 << (j % 64);
                }
            });
            self.carried[i as usize] = all;
        }
    }

    fn scan_spots<const W: usize>(&mut self, fresh: &[Cuboid]) {
        /// A height no box stops at.
        const NONE: u16 = (4 * WORDS * 64) as u16;
        let values: Vec<f64> = self.item.iter().map(|&i| self.kinds.get(i as usize).map_or(0.0, |k| k.value)).collect();
        let mut still = [0u64; W];
        for i in 0..self.still {
            still[i / 64] |= 1 << (i % 64);
        }
        let mut worst = if fresh.is_empty() { self.bar } else { 0.0 };
        let kinds: Vec<usize> = (0..self.kinds.len()).filter(|&k| self.left[k] > 0 && self.kinds[k].value > 0.0).collect();
        let ways: usize = kinds.iter().map(|&k| self.kinds[k].orients.len()).sum();
        let budget = (PAIRS / ways.max(1)).max(1);
        let [gy, gz] = [self.air.n[1] + 1, self.air.n[2] + 1];
        let mut slab = vec![0.0f32; gy * gz];
        let mut row = [0.0f32; LAYERS];
        for kind in kinds {
            let k = &self.kinds[kind];
            let value = k.value as f32;
            let most = value * RATIO;
            let density = value / k.orients[0].iter().map(|&d| d as f32).product::<f32>();
            // How little a box of the same size can be worth.
            let poor = (self.poorest / density).min(1.0);
            let mut have = [[false; SIDES]; 3];
            for (o, dim) in k.orients.iter().enumerate() {
                let slot = [0, 1, 2].map(|a| k.sides[a].iter().position(|&s| s == dim[a]).unwrap());
                for a in 0..3 {
                    if have[a][slot[a]] {
                        continue;
                    }
                    have[a][slot[a]] = true;
                    let line = &mut self.lines[a][slot[a]];
                    line.fill(a, dim[a], self.size[a], self.least[a] / 2, self.full, &self.edges[a], &self.air, fresh);
                    if a == 2 {
                        // Where along the height every box makes the new one stop.
                        let end = self.size[2] - dim[2];
                        let find = |z: i32| {
                            if z < 0 || z > end { NONE } else { line.at.binary_search(&z).unwrap() as u16 }
                        };
                        let full = self.full;
                        let stops = &mut self.stops[slot[2]];
                        stops.clear();
                        stops.extend(self.boxes.iter().map(|b| [find(b.b[2]), if full { NONE } else { find(b.a[2] - dim[2]) }]));
                    }
                }
                let [lx, ly, lz] = [0, 1, 2].map(|a| &self.lines[a][slot[a]]);
                let stops = &self.stops[slot[2]];
                let last = lz.at.len() - 1;
                // Most grid layers a widened box can cover.
                let high = lz.grid.iter().map(|g| (g[1] - g[0]) as usize).max().unwrap().min(gz - 1);
                let volume = dim.iter().map(|&d| d as f32).product::<f32>();
                let base = dim[0] as i64 * dim[1] as i64;
                let press = k.weight / base as f32;
                // What is not empty where the box goes has to go out, so the merit is at most
                // `free / (volume - free) / poor`.
                let enough = |worst: f32| AIR.max(worst * poor / (1.0 + worst * poor)) * volume;
                let mut least = enough(worst);
                // More positions than the budget allows are sampled at even steps.
                let open = |l: &Line| {
                    if fresh.is_empty() { l.at.len() } else { l.near.iter().filter(|&&n| n != 0).count() }
                };
                let step = (open(lx) * open(ly)).div_ceil(budget).max(1);
                self.luck = self.luck.wrapping_mul(0x5851_F42D_4C95_7F2D).wrapping_add(0x1405_7B7E_F767_814F);
                let mut turn = (self.luck >> 33) as usize % step;
                for x in 0..lx.at.len() {
                    if !fresh.is_empty() && lx.near[x] == 0 {
                        continue;
                    }
                    turn += 1;
                    if turn < step {
                        continue;
                    }
                    turn = 0;
                    // Free volume of the slice between two grid lines, summed up over y and z.
                    let [x0, x1] = lx.grid[x].map(|g| g as usize * gy * gz);
                    for (s, (a, b)) in slab.iter_mut().zip(self.air.sum[x1..x1 + gy * gz].iter().zip(&self.air.sum[x0..x0 + gy * gz])) {
                        *s = a - b;
                    }
                    for y in 0..ly.at.len() {
                        let [y0, y1] = ly.grid[y].map(|g| g as usize * gz);
                        if slab[y1 + gz - 1] - slab[y0 + gz - 1] < least {
                            continue;
                        }
                        let reach = lx.near[x] & ly.near[y];
                        if !fresh.is_empty() && reach == 0 {
                            continue;
                        }
                        // The emptiest stretch of this column as high as the box.
                        for (r, (a, b)) in row.iter_mut().zip(slab[y1..y1 + gz].iter().zip(&slab[y0..y0 + gz])) {
                            *r = a - b;
                        }
                        let top = row[..gz - high].iter().zip(&row[high..gz]).fold(0.0f32, |m, (a, b)| m.max(b - a));
                        if top < least {
                            continue;
                        }
                        let mut both = [0u64; W];
                        let mut tx = [0u64; W];
                        let mut ty = [0u64; W];
                        let (mut anyx, mut anyy) = (0, 0);
                        for w in 0..W {
                            both[w] = lx.inside[x][w] & ly.inside[y][w];
                            tx[w] = lx.touch[x][w] & ly.inside[y][w];
                            ty[w] = ly.touch[y][w] & lx.inside[x][w];
                            anyx |= tx[w];
                            anyy |= ty[w];
                        }
                        if (anyx == 0 && !lx.wall[x]) || (anyy == 0 && !ly.wall[y]) {
                            continue;
                        }
                        // Heights worth a look: on top of something in the way, or below it.
                        // The spare last word takes the misses.
                        let mut zs = [0u64; 4 * WORDS + 1];
                        zs[0] = 1;
                        if !self.full {
                            zs[last / 64] |= 1 << (last % 64);
                        }
                        for (w, m) in both.iter().enumerate() {
                            let mut m = *m;
                            while m != 0 {
                                let [p, q] = stops[w * 64 + m.trailing_zeros() as usize];
                                m &= m - 1;
                                zs[p as usize / 64] |= 1 << (p % 64);
                                zs[q as usize / 64] |= 1 << (q % 64);
                            }
                        }
                        for (word, bits) in zs[..=last / 64].iter_mut().enumerate() {
                            while *bits != 0 {
                                let z = word * 64 + bits.trailing_zeros() as usize;
                                *bits &= *bits - 1;
                                let [z0, z1] = lz.grid[z].map(|g| g as usize);
                                let free = row[z1 & (LAYERS - 1)] - row[z0 & (LAYERS - 1)];
                                if free < least || (!fresh.is_empty() && reach & lz.near[z] == 0) {
                                    continue;
                                }
                                let (inz, under) = (&lz.inside[z], &lz.under[z]);
                                let (mut okx, mut oky) = (lx.wall[x], ly.wall[y]);
                                let mut count = 0;
                                let mut hit = [0u64; W];
                                for w in 0..W {
                                    let there = if self.full { inz[w] | under[w] } else { inz[w] };
                                    okx |= tx[w] & there != 0;
                                    oky |= ty[w] & there != 0;
                                    hit[w] = both[w] & inz[w];
                                    count += hit[w].count_ones();
                                }
                                if !okx || !oky || count as usize > HITS {
                                    continue;
                                }
                                let pos = [lx.at[x], ly.at[y], lz.at[z]];
                                // Pallets above the floor end below the door.
                                let stacked = k.pallet && pos[2] > 0;
                                if stacked && pos[2] + dim[2] > self.door {
                                    continue;
                                }
                                if self.full {
                                    if k.floor_only && pos[2] > 0 {
                                        continue;
                                    }
                                    if pos[2] > 0 {
                                        let mut have = 0;
                                        let mut cap = f32::INFINITY;
                                        let below: [u64; W] = std::array::from_fn(|w| both[w] & under[w]);
                                        each(&below, |i| {
                                            let b = &self.boxes[i];
                                            if stacked && !self.top(i).pallet {
                                                return;
                                            }
                                            have += overlap(pos[0], pos[0] + dim[0], b.a[0], b.b[0]) as i64
                                                * overlap(pos[1], pos[1] + dim[1], b.a[1], b.b[1]) as i64;
                                            cap = cap.min(self.cap[i]);
                                        });
                                        if have < base || cap <= 0.0 || press > cap * 1.000_01 {
                                            continue;
                                        }
                                    }
                                    // What stands on the boxes in the way has to go as well.
                                    let mut all = hit;
                                    each(&hit, |i| {
                                        for (a, c) in all.iter_mut().zip(&self.carried[i]) {
                                            *a |= c;
                                        }
                                    });
                                    hit = all;
                                    if hit.iter().map(|h| h.count_ones()).sum::<u32>() as usize > HITS {
                                        continue;
                                    }
                                }
                                if hit.iter().zip(&still).any(|(h, s)| h & s != 0) {
                                    continue;
                                }
                                let mut hits = [0u16; HITS];
                                let mut n = 0;
                                let mut out = 0.0f64;
                                let mut mark = (kind as u64) << 8 | o as u64;
                                for h in &hit {
                                    mark = (mark ^ h).wrapping_mul(0x9E37_79B9_7F4A_7C15);
                                    mark ^= mark >> 29;
                                }
                                each(&hit, |i| {
                                    out += values[i];
                                    hits[n] = i as u16;
                                    n += 1;
                                });
                                let merit = free * density / (out as f32).max(0.1 * value);
                                if out as f32 > most || merit <= worst || !self.seen.insert(mark) {
                                    continue;
                                }
                                self.spots.push(Spot { kind: kind as u32, dim: *dim, pos, n: n as u8, hits, out, merit });
                                if self.spots.len() >= 4 * SPOTS {
                                    self.spots.select_nth_unstable_by(SPOTS, by_merit);
                                    self.spots.truncate(SPOTS);
                                    worst = self.spots.iter().map(|s| s.merit).fold(f32::INFINITY, f32::min).max(worst);
                                    least = enough(worst);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/// Calls `f` with every box of a set.
#[inline]
fn each(set: &[u64], mut f: impl FnMut(usize)) {
    for (w, m) in set.iter().enumerate() {
        let mut m = *m;
        while m != 0 {
            f(w * 64 + m.trailing_zeros() as usize);
            m &= m - 1;
        }
    }
}

fn by_merit(a: &Spot, b: &Spot) -> std::cmp::Ordering {
    b.merit.total_cmp(&a.merit).then((a.kind, a.pos, a.dim).cmp(&(b.kind, b.pos, b.dim)))
}
