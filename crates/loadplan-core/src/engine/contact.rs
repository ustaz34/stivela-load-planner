//! How much of a block's surface would touch walls or goods already in place.
//!
//! Blocks with much contact leave smooth walls behind, so contact is the main term of the
//! score. Everything that touches a space is collected once per space, as rectangles on
//! its six sides; judging one block then only cuts these rectangles to the block's size.

use super::slab::Slab;

const MAX_RECTS: usize = 48;

/// Rectangles in contact with one side of a space, in coordinates local to the anchor.
#[derive(Clone, Copy)]
pub struct Side {
    pub wall: bool,
    /// Upper bound of the area that can be in contact.
    most: i64,
    pub n: usize,
    /// Start and end along both axes of the side, then the gap to the side itself.
    pub r: [[i32; 5]; MAX_RECTS],
}

impl Side {
    #[inline]
    fn reset(&mut self, wall: bool) {
        self.wall = wall;
        self.most = if wall { i64::MAX } else { 0 };
        self.n = 0;
    }

    const EMPTY: Side = Side { wall: false, most: 0, n: 0, r: [[0; 5]; MAX_RECTS] };

    /// Area in contact with a face of `u` by `v`, of neighbours no further than `slack`.
    #[inline]
    pub fn area(&self, u: i32, v: i32, slack: i32) -> i64 {
        let whole = u as i64 * v as i64;
        if self.wall {
            return whole;
        }
        let mut s = 0i64;
        for r in &self.r[..self.n] {
            let du = (r[1].min(u) - r[0]).max(0);
            let dv = (r[3].min(v) - r[2]).max(0);
            if r[4] <= slack {
                s += du as i64 * dv as i64;
            }
        }
        // Neighbours at different distances may hide each other.
        s.min(whole)
    }
}

/// The surroundings of a space, seen from the corner a block would be put into.
pub struct Around {
    pub near: [Side; 3],
    pub far: [Side; 3],
}

impl Default for Around {
    fn default() -> Self {
        Self { near: [Side::EMPTY; 3], far: [Side::EMPTY; 3] }
    }
}

impl Around {
    /// Collects everything within `touch` of the six sides of `c`. `flip` names the axes
    /// along which the anchor is at the upper end.
    pub fn look(&mut self, c: &Slab, tops: &[Slab], hold: &[i32; 3], touch: &[i32; 3], flip: &[bool; 3]) {
        for ax in 0..3 {
            let (low, high) = (c.lo[ax] == 0, c.hi[ax] == hold[ax]);
            let (near, far) = if flip[ax] { (high, low) } else { (low, high) };
            self.near[ax].reset(near);
            self.far[ax].reset(far);
        }
        let mut zone = c.probe();
        for (ax, t) in touch.iter().enumerate() {
            zone.lo[ax] -= t + 1;
            zone.hi[ax] += t + 1;
        }
        for p in tops {
            if p.meets(&zone) {
                self.add(c, p, touch, flip);
            }
        }
    }

    fn add(&mut self, c: &Slab, p: &Slab, touch: &[i32; 3], flip: &[bool; 3]) {
        // Placed goods never reach into a space. Those that face one of its sides are
        // apart from it along exactly one axis; the others touch an edge or a corner.
        let below = [c.lo[0] - p.hi[0], c.lo[1] - p.hi[1], c.lo[2] - p.hi[2]];
        let beyond = [p.lo[0] - c.hi[0], p.lo[1] - c.hi[1], p.lo[2] - c.hi[2]];
        let apart = |k: usize| (below[k] >= 0) | (beyond[k] >= 0);
        let ax = match (apart(0), apart(1), apart(2)) {
            (true, false, false) => 0,
            (false, true, false) => 1,
            (false, false, true) => 2,
            _ => return,
        };
        let (gap, is_low) = if below[ax] >= 0 { (below[ax], true) } else { (beyond[ax], false) };
        let side = if is_low != flip[ax] { &mut self.near[ax] } else { &mut self.far[ax] };
        if gap > touch[ax] || side.wall || side.n == MAX_RECTS {
            return;
        }
        let local = |k: usize| {
            let (a, b) = if flip[k] { (c.hi[k] - p.hi[k], c.hi[k] - p.lo[k]) } else { (p.lo[k] - c.lo[k], p.hi[k] - c.lo[k]) };
            (a.max(0), b.min(c.hi[k] - c.lo[k]))
        };
        let (u, v) = if ax == 0 {
            (1, 2)
        } else if ax == 1 {
            (0, 2)
        } else {
            (0, 1)
        };
        let ((u0, u1), (v0, v1)) = (local(u), local(v));
        side.r[side.n] = [u0, u1, v0, v1, gap];
        side.n += 1;
        side.most += (u1 - u0) as i64 * (v1 - v0) as i64;
    }

    /// Quick upper bound of [`Around::area`] for a block whose faces across the three
    /// axes have the areas `faces`.
    #[inline]
    pub fn most(&self, faces: [i64; 3], spare: [i32; 3], touch: &[i32; 3]) -> i64 {
        let mut sum = 0;
        for k in 0..3 {
            let far = if spare[k] <= touch[k] { self.far[k].most } else { 0 };
            sum += faces[k].min(self.near[k].most) + faces[k].min(far);
        }
        sum
    }

    /// Contact area of a block of size `dim` put into the anchor corner. `spare` is the
    /// room left along each axis; the far sides count where it is within `touch`.
    #[inline]
    pub fn area(&self, dim: [i32; 3], spare: [i32; 3], touch: &[i32; 3]) -> i64 {
        let [x, y, z] = dim;
        let mut sum = self.near[0].area(y, z, i32::MAX) + self.near[1].area(x, z, i32::MAX) + self.near[2].area(x, y, i32::MAX);
        if spare[0] <= touch[0] {
            sum += self.far[0].area(y, z, touch[0] - spare[0]);
        }
        if spare[1] <= touch[1] {
            sum += self.far[1].area(x, z, touch[1] - spare[1]);
        }
        if spare[2] <= touch[2] {
            sum += self.far[2].area(x, y, touch[2] - spare[2]);
        }
        sum
    }
}
