//! Figures of one loaded vehicle.

use crate::axle;
use crate::model::{Group, Item, Stats, Vehicle};

pub fn of(items: &[Item], v: &Vehicle, groups: &[Group], gap: i32) -> Stats {
    let mut s = Stats::default();
    let mut m = [0.0f64; 3];
    for g in groups {
        let it = &items[g.item as usize];
        let n = g.count();
        let w = it.weight * n as f64;
        let d = g.dim();
        s.pieces += n;
        s.volume += it.volume_m3() * n as f64;
        s.weight += w;
        // Goods loaded by hand may be drawn smaller than the gap, and still are somewhere:
        // no piece is thinner than 1 mm, as the checker has it.
        let gaps = [gap, gap, 0];
        let body: [i32; 3] = std::array::from_fn(|a| (g.unit[a] - gaps[a]).max(1));
        let span: [i32; 3] = std::array::from_fn(|a| d[a] - g.unit[a] + body[a]);
        s.length = s.length.max(g.pos[0] + span[0]);
        for a in 0..3 {
            m[a] += w * (g.pos[a] as f64 + span[a] as f64 / 2.0);
        }
    }
    if s.weight > 0.0 {
        s.cog = m.map(|v| v / s.weight);
    } else if s.pieces > 0 {
        s.cog = [v.inner[0] as f64 / 2.0, v.inner[1] as f64 / 2.0, 0.0];
    }
    s.fill = s.volume / v.volume_m3();
    s.weight_fill = if v.payload > 0.0 { s.weight / v.payload } else { 0.0 };
    s.axles = axle::loads(v, s.weight, s.cog[0]);
    s
}
