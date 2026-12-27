//! The same task, seen otherwise: from the other side, or in another unit of length.

use super::Task;
use loadplan_core::model::*;

pub fn mirror(task: &Task) -> Task {
    let mut t = task.clone();
    for f in &mut t.load.fleet {
        let wide = f.vehicle.inner[1];
        for b in &mut f.vehicle.blocked {
            b[1] = wide.saturating_sub(b[1]).saturating_sub(b[4]);
        }
    }
    t.loaded.iter_mut().for_each(|l| mirror_goods(&task.load, l.fleet, &mut l.groups));
    t
}

pub fn mirror_plan(load: &Load, plan: &Plan) -> Plan {
    let mut p = plan.clone();
    p.vehicles.iter_mut().for_each(|v| mirror_goods(load, v.fleet, &mut v.groups));
    p
}

/// The gap belongs to the far side of every piece, so that it changes sides with it.
fn mirror_goods(load: &Load, fleet: u32, groups: &mut [Group]) {
    // Goods in a vehicle that does not exist are refused wherever they are.
    let Some(f) = load.fleet.get(fleet as usize) else { return };
    let gap = load.rules.gap.max(0);
    let wide = f.vehicle.inner[1].saturating_add(gap);
    for g in groups {
        // The last piece does not end where its unit says if it was drawn wrong: smaller
        // than the gap, or without it. Its body and the gap behind it are what turns over.
        let sorted = |mut d: [i32; 3]| {
            d.sort_unstable();
            d
        };
        let bare = [g.unit[0].saturating_sub(gap).max(1), g.unit[1].saturating_sub(gap).max(1), g.unit[2]];
        let own = load.items.get(g.item as usize).map(|i| sorted(i.size));
        let body = if own != Some(sorted(bare)) && own == Some(sorted(g.unit)) { g.unit[1] } else { bare[1] };
        let before = i32::try_from(g.n[1].saturating_sub(1)).unwrap_or(i32::MAX);
        let long = g.unit[1].saturating_mul(before).saturating_add(body).saturating_add(gap);
        g.pos[1] = wide.saturating_sub(g.pos[1]).saturating_sub(long);
    }
}

/// All lengths `k` times as long. `None` when that leaves the range the planner accepts.
pub fn scale(task: &Task, k: i32) -> Option<Task> {
    let mut t = task.clone();
    let level = task.load.level();
    let l = &mut t.load;
    // Of the tolerance only the part that counts, for that is what grows with the goods.
    l.rules.level = level;
    let mut lengths: Vec<&mut i32> = vec![&mut l.rules.gap, &mut l.rules.level];
    for f in &mut l.fleet {
        lengths.extend(f.vehicle.inner.iter_mut());
        lengths.extend(f.vehicle.blocked.iter_mut().flatten());
        lengths.extend(f.vehicle.door.iter_mut().flatten());
        match &mut f.vehicle.axles {
            Axles::None => {}
            Axles::Semi { kingpin, group, wheelbase, fifth, .. } => {
                [kingpin, group, wheelbase, fifth].into_iter().for_each(|x| *x *= k as f64)
            }
            Axles::Rigid { front, rear, .. } => [front, rear].into_iter().for_each(|x| *x *= k as f64),
        }
    }
    lengths.extend(l.items.iter_mut().flat_map(|i| i.size.iter_mut()));
    lengths.extend(t.loaded.iter_mut().flat_map(|l| &mut l.groups).flat_map(|g| g.pos.iter_mut().chain(&mut g.unit)));
    for v in lengths {
        if v.unsigned_abs() >= 1_000_000 / k as u32 {
            return None;
        }
        *v *= k;
    }
    (t.load.level() == level * k).then_some(t)
}

pub fn scale_plan(plan: &Plan, k: i32) -> Plan {
    let mut p = plan.clone();
    for g in p.vehicles.iter_mut().flat_map(|v| v.groups.iter_mut()) {
        g.pos = g.pos.map(|v| v * k);
        g.unit = g.unit.map(|v| v * k);
    }
    p
}
