//! A cuboid laid out for comparing four numbers at once.
//!
//! The search spends much of its time asking whether two boxes meet or whether one lies
//! inside the other. With four numbers per corner each question is two vector compares.
//! The spare fourth lane of the upper corner carries the pressure the floor of a space
//! (or the top of a block) can still take, so "inside, and no stronger" is one question too.
//! The one of the lower corner is set where something other than a pallet lies under the
//! floor of a space (or on top of a block): no pallet stands there.

use crate::geom::Cuboid;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C, align(16))]
pub struct Slab {
    pub lo: [i32; 4],
    pub hi: [i32; 4],
}

// Written without short cuts on purpose: compilers turn these into one vector compare.
#[inline(always)]
fn all_less(a: &[i32; 4], b: &[i32; 4]) -> bool {
    (a[0] < b[0]) & (a[1] < b[1]) & (a[2] < b[2]) & (a[3] < b[3])
}

#[inline(always)]
fn all_at_most(a: &[i32; 4], b: &[i32; 4]) -> bool {
    (a[0] <= b[0]) & (a[1] <= b[1]) & (a[2] <= b[2]) & (a[3] <= b[3])
}

#[inline(always)]
fn any_equal(a: &[i32; 4], b: &[i32; 4]) -> bool {
    (a[0] == b[0]) | (a[1] == b[1]) | (a[2] == b[2]) | (a[3] == b[3])
}

/// Bit patterns of floats that are not negative sort like the floats themselves.
#[inline]
fn cap_bits(cap: f32) -> i32 {
    if cap > 0.0 { cap.to_bits() as i32 } else { 0 }
}

impl Slab {
    /// `cap` is a pressure in kg per square unit, possibly infinite.
    #[inline]
    pub fn new(lo: [i32; 3], hi: [i32; 3], cap: f32) -> Self {
        Self { lo: [lo[0], lo[1], lo[2], 0], hi: [hi[0], hi[1], hi[2], cap_bits(cap)] }
    }

    #[inline]
    pub fn at(pos: [i32; 3], dim: [i32; 3], cap: f32) -> Self {
        Self::new(pos, [pos[0] + dim[0], pos[1] + dim[1], pos[2] + dim[2]], cap)
    }

    #[inline]
    pub fn of(c: &Cuboid, cap: f32) -> Self {
        Self::new(c.a, c.b, cap)
    }

    #[inline]
    pub fn cap(&self) -> f32 {
        f32::from_bits(self.hi[3] as u32)
    }

    #[inline]
    pub fn size(&self, axis: usize) -> i32 {
        self.hi[axis] - self.lo[axis]
    }

    #[inline]
    pub fn dims(&self) -> [i32; 3] {
        [self.size(0), self.size(1), self.size(2)]
    }

    #[inline]
    pub fn volume(&self) -> i64 {
        self.size(0) as i64 * self.size(1) as i64 * self.size(2) as i64
    }

    /// Whether no pallet may stand on this floor.
    #[inline]
    pub fn barred(&self) -> bool {
        self.lo[3] != 0
    }

    /// The same box with a floor that pallets may or may not stand on.
    #[inline]
    pub fn bar(mut self, barred: bool) -> Self {
        self.lo[3] = barred as i32;
        self
    }

    /// The same box with a spare lane that never decides [`Slab::meets`].
    #[inline]
    pub fn probe(&self) -> Slab {
        let mut p = *self;
        p.lo[3] = i32::MIN;
        p.hi[3] = i32::MAX;
        p
    }

    /// Whether a block of this footprint at `pos` shares ground with this slab.
    #[inline]
    pub fn under(&self, pos: [i32; 3], dim: &[i32; 3]) -> bool {
        self.lo[0] < pos[0] + dim[0] && pos[0] < self.hi[0] && self.lo[1] < pos[1] + dim[1] && pos[1] < self.hi[1]
    }

    /// True when the insides overlap; touching does not count.
    #[inline(always)]
    pub fn meets(&self, probe: &Slab) -> bool {
        all_less(&self.lo, &probe.hi) & all_less(&probe.lo, &self.hi)
    }

    /// True when `o` lies inside and this floor carries at least as much, pallets too if
    /// that one does.
    #[inline(always)]
    pub fn covers(&self, o: &Slab) -> bool {
        all_at_most(&self.lo, &o.lo) & all_at_most(&o.hi, &self.hi)
    }

    /// True when one side lies in the same plane as the opposite side of `probe`. Boxes
    /// that touch pass; so do some that only line up.
    #[inline(always)]
    pub fn abuts(&self, probe: &Slab) -> bool {
        any_equal(&self.hi, &probe.lo) | any_equal(&self.lo, &probe.hi)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_spare_lane_compares_like_the_pressure() {
        let caps = [0.0, -0.0, 1e-30, 0.02, 0.5, 1.0, 3.7e5, f32::MAX, f32::INFINITY];
        for a in caps {
            for b in caps {
                let (x, y) = (Slab::new([0; 3], [5; 3], a), Slab::new([1; 3], [5; 3], b));
                assert_eq!(x.covers(&y), a >= b, "{a} over {b}");
                assert_eq!(x.cap(), a);
                assert!(x.meets(&y.probe()));
            }
        }
    }
}
