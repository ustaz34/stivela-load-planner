//! Tables keyed by numbers that are random already.

use std::collections::{HashMap, HashSet};
use std::hash::{BuildHasherDefault, Hasher};

/// Spreads the bits of `x` over the whole word (the finisher of SplitMix64).
#[inline]
pub fn mix(mut x: u64) -> u64 {
    x ^= x >> 30;
    x = x.wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x ^= x >> 27;
    x = x.wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

/// A number that sorts by `x` and then by `i`. Whole numbers sort several times faster
/// than pairs with a float in them.
#[inline]
pub fn ascending(x: f32, i: u32) -> u64 {
    let b = x.to_bits() as i32;
    // Negative floats sort backwards by their bits, and below the others.
    let b = b ^ ((b >> 31) as u32 >> 1) as i32;
    ((b as u32 ^ 1 << 31) as u64) << 32 | i as u64
}

/// The float in a number made by [`ascending`].
#[inline]
pub fn number(key: u64) -> f32 {
    let b = ((key >> 32) as u32 ^ 1 << 31) as i32;
    f32::from_bits((b ^ ((b >> 31) as u32 >> 1) as i32) as u32)
}

/// Uses a key as its own hash. Keys come out of [`mix`], so hashing them once more would
/// only cost time.
#[derive(Clone, Copy, Default)]
pub struct AsIs(u64);

impl Hasher for AsIs {
    #[inline]
    fn finish(&self) -> u64 {
        self.0
    }
    #[inline]
    fn write_u64(&mut self, x: u64) {
        self.0 = x;
    }
    fn write(&mut self, bytes: &[u8]) {
        for &b in bytes {
            self.0 = mix(self.0 ^ b as u64);
        }
    }
}

pub type KeySet = HashSet<u64, BuildHasherDefault<AsIs>>;

/// A map from keys that are spread out already to places in a list.
pub type KeyMap = HashMap<u64, u32, BuildHasherDefault<AsIs>>;

/// Remembers a number for each key, up to a given number of keys.
///
/// A long search remembers millions of plans, and in a browser half a dozen searches run
/// side by side. Two million entries take 30 MB here and 71 MB in a hash map of the standard
/// library.
pub struct Memo {
    /// Both halves of a key and the bits of its number.
    slots: Vec<[u32; 3]>,
    len: usize,
    most: usize,
}

/// Stands for the number in a free slot. As a float it is none.
const FREE: u32 = u32::MAX;

impl Memo {
    pub fn new(most: usize) -> Self {
        let mut size = Self::full(most);
        while size > 1024 {
            size = size.div_ceil(2);
        }
        Self { slots: vec![[0, 0, FREE]; size], len: 0, most }
    }

    /// Slots of the largest table. One in five always stays free, or else searching would
    /// take ever longer.
    fn full(most: usize) -> usize {
        most + most / 4 + 2
    }

    /// Where a key is, or the free slot it would go to.
    #[inline]
    fn slot(&self, key: u64) -> usize {
        // Keys are spread evenly, so the upper half of one can say how far down the table it
        // belongs. A larger table then has its entries in the same order.
        let mut at = (((key >> 32) * self.slots.len() as u64) >> 32) as usize;
        loop {
            let [low, high, number] = self.slots[at];
            if number == FREE || (low, high) == (key as u32, (key >> 32) as u32) {
                return at;
            }
            at = if at + 1 == self.slots.len() { 0 } else { at + 1 };
        }
    }

    #[inline]
    pub fn get(&self, key: u64) -> Option<f32> {
        let number = self.slots[self.slot(key)][2];
        (number != FREE).then(|| f32::from_bits(number))
    }

    /// Puts in a number that is not there yet. Nothing happens once the memo is full.
    pub fn insert(&mut self, key: u64, number: f32) {
        debug_assert!(!number.is_nan());
        if self.len == self.most {
            return;
        }
        if self.len * 5 >= self.slots.len() * 4 {
            let size = (self.slots.len() * 2).min(Self::full(self.most));
            let old = std::mem::replace(&mut self.slots, vec![[0, 0, FREE]; size]);
            for s in old.into_iter().filter(|s| s[2] != FREE) {
                let at = self.slot((s[1] as u64) << 32 | s[0] as u64);
                self.slots[at] = s;
            }
        }
        let at = self.slot(key);
        self.slots[at] = [key as u32, (key >> 32) as u32, number.to_bits()];
        self.len += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_memo_is_a_map_that_stops_at_its_limit() {
        for most in [0, 1, 5, 1000, 5000] {
            let (mut memo, mut map) = (Memo::new(most), std::collections::HashMap::new());
            // Some keys start alike, so that they have to look for another slot, even past
            // the end of the table.
            let key = |i: u64| if i.is_multiple_of(3) { u64::MAX - i } else { mix(i) };
            for i in 0..6000 {
                assert_eq!(memo.get(key(i)), None);
                memo.insert(key(i), i as f32);
                if map.len() < most {
                    map.insert(key(i), i as f32);
                }
                let seen = mix(i ^ 77) % (i + 1);
                assert_eq!(memo.get(key(seen)), map.get(&key(seen)).copied(), "{seen} after {i} of at most {most}");
            }
            assert!((0..6000).all(|i| memo.get(key(i)) == map.get(&key(i)).copied()));
            assert!(memo.slots.len() <= Memo::full(most));
        }
    }

    #[test]
    fn sorting_the_numbers_sorts_the_floats() {
        let xs = [f32::NEG_INFINITY, -3.5, -1e-30, -0.0, 0.0, 1e-30, 0.02, 1.0, 1.000_000_1, 7e8, f32::INFINITY];
        for (i, &a) in xs.iter().enumerate() {
            assert_eq!(number(ascending(a, 9)).to_bits(), a.to_bits());
            assert!(ascending(a, 3) < ascending(a, 4));
            for &b in &xs[i + 1..] {
                assert!(ascending(a, u32::MAX) < ascending(b, 0), "{a} before {b}");
            }
        }
    }
}
