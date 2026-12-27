//! Reader for the public container loading problem files (OR-Library `thpack` format).

use crate::engine::EngineItem;

#[derive(Clone, Debug)]
pub struct Problem {
    pub id: u32,
    pub size: [i32; 3],
    pub items: Vec<EngineItem>,
}

impl Problem {
    pub fn volume(&self) -> i64 {
        self.size.iter().map(|&d| d as i64).product()
    }
}

/// Orientations allowed by the `0/1` flags: a dimension may point upwards when its flag is set.
pub fn orientations(d: [i32; 3], up: [bool; 3]) -> Vec<[i32; 3]> {
    let mut v: Vec<[i32; 3]> = Vec::with_capacity(6);
    for h in 0..3 {
        if !up[h] {
            continue;
        }
        let (a, b) = ((h + 1) % 3, (h + 2) % 3);
        for (l, w) in [(d[a], d[b]), (d[b], d[a])] {
            let o = [l, w, d[h]];
            if !v.contains(&o) {
                v.push(o);
            }
        }
    }
    v
}

/// Files `thpack1`..`thpack7` and the BR8..BR15 files in the same layout.
pub fn parse_br(text: &str) -> Vec<Problem> {
    let mut n = text.split_ascii_whitespace().map(|t| t.parse::<i64>().expect("number"));
    let mut next = || n.next().expect("file ended early") as i32;
    let count = next();
    let mut out = Vec::new();
    for _ in 0..count {
        let id = next() as u32;
        let _seed = next();
        let size = [next(), next(), next()];
        let kinds = next();
        let mut items = Vec::new();
        for _ in 0..kinds {
            let _no = next();
            let (l, fl, w, fw, h, fh, c) = (next(), next(), next(), next(), next(), next(), next());
            items.push(EngineItem::plain(orientations([l, w, h], [fl == 1, fw == 1, fh == 1]), c as u32));
        }
        out.push(Problem { id, size, items });
    }
    out
}

/// File `thpack9`: the multi container problems of Ivancic, Mathur and Mohanty.
///
/// Three lines of the published file lack the flag of their second dimension. Every other
/// line of the file allows all orientations, so the missing flag is read as a 1.
pub fn parse_imm(text: &str) -> Vec<Problem> {
    let mut rows = text
        .lines()
        .map(|l| l.split_ascii_whitespace().map(|t| t.parse::<i32>().expect("number")).collect::<Vec<_>>())
        .filter(|r| !r.is_empty());
    let mut next = || rows.next().expect("file ended early");
    let count = next()[0];
    let mut out = Vec::new();
    for _ in 0..count {
        let id = next()[0] as u32;
        let size: [i32; 3] = next().try_into().expect("length, width and height");
        let kinds = next()[0];
        let mut items = Vec::new();
        for _ in 0..kinds {
            let mut r = next();
            if r.len() == 7 {
                r.insert(4, 1);
            }
            let [_, l, fl, w, fw, h, fh, c]: [i32; 8] = r.try_into().expect("eight numbers per kind of box");
            items.push(EngineItem::plain(orientations([l, w, h], [fl == 1, fw == 1, fh == 1]), c as u32));
        }
        out.push(Problem { id, size, items });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_multi_container_file_is_read_whole() {
        let all = parse_imm(include_str!("../../../bench/data/thpack9.txt"));
        assert_eq!(all.len(), 47);
        // Sum of the volume bounds in Table 3 of CIRRELT-2018-26.
        let bounds: i64 =
            all.iter().map(|p| (p.items.iter().map(|i| i.value as i64 * i.count as i64).sum::<i64>() + p.volume() - 1) / p.volume()).sum();
        assert_eq!(bounds, 579);
        assert!(all.iter().flat_map(|p| &p.items).all(|i| i.orients.len() == 6 || i.orients.len() == 3 || i.orients.len() == 1));
    }
}
