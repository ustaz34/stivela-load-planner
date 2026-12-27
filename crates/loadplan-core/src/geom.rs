//! Axis aligned integer geometry. Everything inside the engine is measured in whole
//! units (millimetres for real loads), so there is no rounding to reason about.

use serde::{Deserialize, Serialize};

/// Axis aligned box given by its lower and upper corner.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Cuboid {
    pub a: [i32; 3],
    pub b: [i32; 3],
}

impl Cuboid {
    #[inline]
    pub fn new(a: [i32; 3], b: [i32; 3]) -> Self {
        Self { a, b }
    }

    #[inline]
    pub fn at(pos: [i32; 3], dim: [i32; 3]) -> Self {
        Self { a: pos, b: [pos[0] + dim[0], pos[1] + dim[1], pos[2] + dim[2]] }
    }

    #[inline]
    pub fn size(&self, axis: usize) -> i32 {
        self.b[axis] - self.a[axis]
    }

    #[inline]
    pub fn dims(&self) -> [i32; 3] {
        [self.size(0), self.size(1), self.size(2)]
    }

    #[inline]
    pub fn volume(&self) -> i64 {
        self.size(0) as i64 * self.size(1) as i64 * self.size(2) as i64
    }

    /// Common part, if there is any.
    pub fn intersection(&self, o: &Cuboid) -> Option<Cuboid> {
        self.intersects(o).then(|| Cuboid::new([0, 1, 2].map(|k| self.a[k].max(o.a[k])), [0, 1, 2].map(|k| self.b[k].min(o.b[k]))))
    }

    /// True when the interiors overlap (touching faces do not count).
    #[inline]
    pub fn intersects(&self, o: &Cuboid) -> bool {
        self.a[0] < o.b[0] && o.a[0] < self.b[0] && self.a[1] < o.b[1] && o.a[1] < self.b[1] && self.a[2] < o.b[2] && o.a[2] < self.b[2]
    }

    #[inline]
    pub fn contains(&self, o: &Cuboid) -> bool {
        self.a[0] <= o.a[0]
            && self.a[1] <= o.a[1]
            && self.a[2] <= o.a[2]
            && self.b[0] >= o.b[0]
            && self.b[1] >= o.b[1]
            && self.b[2] >= o.b[2]
    }

    /// Area shared by the footprints of two boxes, seen from above.
    #[inline]
    pub fn footprint_overlap(&self, o: &Cuboid) -> i64 {
        let dx = (self.b[0].min(o.b[0]) - self.a[0].max(o.a[0])).max(0) as i64;
        let dy = (self.b[1].min(o.b[1]) - self.a[1].max(o.a[1])).max(0) as i64;
        dx * dy
    }
}

/// Length of the overlap of two 1D intervals.
#[inline]
pub fn overlap(a0: i32, a1: i32, b0: i32, b1: i32) -> i32 {
    (a1.min(b1) - a0.max(b0)).max(0)
}
