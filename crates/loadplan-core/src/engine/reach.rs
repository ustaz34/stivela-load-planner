//! Reachable lengths: for every gap `c`, the longest run of boxes that still fits in it.
//! A gap that no combination of boxes can use is lost, and the block score uses this
//! table to see the loss before it happens.

/// `table[c]` is the largest sum of `lengths` (repetition allowed) not exceeding `c`.
pub fn table(cap: i32, lengths: &[i32]) -> Vec<i32> {
    let cap = cap.max(0) as usize;
    let words = cap / 64 + 1;
    let mut bits = vec![0u64; words];
    bits[0] = 1;
    let mut tmp = vec![0u64; words];
    let mut lens: Vec<usize> = lengths.iter().filter(|&&d| d > 0).map(|&d| d as usize).collect();
    lens.sort_unstable();
    lens.dedup();
    for d in lens {
        // Doubling: after the loop every multiple of `d` has been added.
        let mut s = d;
        while s <= cap {
            shift_left(&bits, s, &mut tmp);
            for (b, t) in bits.iter_mut().zip(&tmp) {
                *b |= *t;
            }
            s *= 2;
        }
    }
    let mut out = Vec::with_capacity(cap + 1);
    let mut last = 0;
    for c in 0..=cap {
        if bits[c / 64] >> (c % 64) & 1 == 1 {
            last = c as i32;
        }
        out.push(last);
    }
    out
}

fn shift_left(src: &[u64], by: usize, dst: &mut [u64]) {
    let (w, b) = (by / 64, by % 64);
    for i in (0..dst.len()).rev() {
        let mut v = 0;
        if i >= w {
            v = src[i - w] << b;
            if b > 0 && i > w {
                v |= src[i - w - 1] >> (64 - b);
            }
        }
        dst[i] = v;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn slow(cap: usize, lens: &[i32]) -> Vec<i32> {
        let mut ok = vec![false; cap + 1];
        ok[0] = true;
        for c in 1..=cap {
            ok[c] = lens.iter().any(|&d| d > 0 && c >= d as usize && ok[c - d as usize]);
        }
        let mut last = 0;
        (0..=cap)
            .map(|c| {
                if ok[c] {
                    last = c as i32;
                }
                last
            })
            .collect()
    }

    #[test]
    fn matches_the_plain_definition() {
        for (cap, lens) in [(587, vec![108, 76, 30]), (233, vec![25, 33, 47, 91]), (130, vec![64, 65]), (63, vec![]), (64, vec![1])] {
            assert_eq!(table(cap, &lens), slow(cap as usize, &lens), "cap {cap} lens {lens:?}");
        }
    }
}
