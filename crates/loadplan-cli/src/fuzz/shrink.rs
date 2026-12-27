//! Makes a failing task as small and plain as possible.

use super::Task;
use cpu_time::ThreadTime;
use loadplan_core::model::*;
use std::time::Duration;

/// Repeats simplifications for as long as `still_fails` says that the same thing goes wrong.
pub fn shrink(task: &Task, patience: Duration, still_fails: impl Fn(&Task) -> bool) -> Task {
    let t = ThreadTime::now();
    let mut best = task.clone();
    loop {
        let before = best.clone();
        for change in changes(&best) {
            if t.elapsed() > patience {
                return best;
            }
            let mut next = best.clone();
            if change(&mut next) && next != best && still_fails(&next) {
                best = next;
            }
        }
        if best == before {
            return best;
        }
    }
}

type Change = Box<dyn Fn(&mut Task) -> bool>;

fn on_load(change: impl Fn(&mut Load) -> bool + 'static) -> Change {
    Box::new(move |t| change(&mut t.load))
}

/// Every simplification worth a try, the bold ones first. Each returns false when it does
/// not apply any more because an earlier one went through.
fn changes(task: &Task) -> Vec<Change> {
    let mut v = less_by_hand(&task.loaded);
    let load = &task.load;
    let mut part = load.items.len() / 2;
    while part > 0 {
        for from in (0..load.items.len()).step_by(part) {
            v.push(Box::new(move |t| {
                let to = (from + part).min(t.load.items.len());
                let ok = from < to && t.load.items.len() > to - from;
                if ok {
                    t.load.items.drain(from..to);
                    for l in &mut t.loaded {
                        l.groups.retain(|g| !(from..to).contains(&(g.item as usize)));
                        l.groups.iter_mut().filter(|g| g.item as usize >= to).for_each(|g| g.item -= (to - from) as u32);
                    }
                }
                ok
            }));
        }
        part /= 2;
    }
    for i in 0..load.fleet.len() {
        v.push(Box::new(move |t| {
            let ok = i < t.load.fleet.len() && t.load.fleet.len() > 1;
            if ok {
                t.load.fleet.remove(i);
                t.loaded.retain(|l| l.fleet as usize != i);
                t.loaded.iter_mut().filter(|l| l.fleet as usize > i).for_each(|l| l.fleet -= 1);
            }
            ok
        }));
    }
    v.push(on_load(|l| {
        l.stops.clear();
        l.items.iter_mut().for_each(|i| i.stop = 0);
        true
    }));
    v.push(on_load(|l| {
        l.rules = Rules { gap: l.rules.gap, ..Rules::default() };
        true
    }));
    v.push(Box::new(|t| {
        let gap = std::mem::take(&mut t.load.rules.gap);
        for g in t.loaded.iter_mut().flat_map(|l| &mut l.groups) {
            g.unit = [g.unit[0].saturating_sub(gap), g.unit[1].saturating_sub(gap), g.unit[2]];
        }
        true
    }));
    v.push(on_load(|l| {
        l.rules.use_axles = false;
        true
    }));
    v.push(on_load(|l| {
        (l.rules.support, l.rules.level) = (1.0, 0);
        true
    }));
    for i in 0..load.fleet.len() {
        let at = move |l: &mut Load, f: &dyn Fn(&mut FleetEntry)| l.fleet.get_mut(i).map(f).is_some();
        v.push(on_load(move |l| at(l, &|f| f.vehicle.axles = Axles::None)));
        v.push(on_load(move |l| at(l, &|f| f.vehicle.door = None)));
        v.push(on_load(move |l| at(l, &|f| f.vehicle.blocked.clear())));
        v.push(on_load(move |l| {
            at(l, &|f| {
                f.vehicle.blocked.pop();
            })
        }));
        v.push(on_load(move |l| {
            at(l, &|f| {
                if !f.vehicle.blocked.is_empty() {
                    f.vehicle.blocked.remove(0);
                }
            })
        }));
        v.push(on_load(move |l| at(l, &|f| f.cost = 0.0)));
        v.push(on_load(move |l| at(l, &|f| f.count = Some(1))));
        v.push(on_load(move |l| at(l, &|f| f.vehicle.payload = 1e6)));
        for axis in 0..3 {
            for to in smaller(load.fleet[i].vehicle.inner[axis]) {
                v.push(on_load(move |l| at(l, &|f| f.vehicle.inner[axis] = to)));
            }
        }
    }
    for i in 0..load.items.len() {
        let at = move |l: &mut Load, f: &dyn Fn(&mut Item)| l.items.get_mut(i).map(f).is_some();
        let it = &load.items[i];
        for qty in smaller(it.qty.min(i32::MAX as u32) as i32) {
            v.push(on_load(move |l| at(l, &|i| i.qty = qty as u32)));
        }
        v.push(on_load(move |l| at(l, &|i| i.top_load = None)));
        v.push(on_load(move |l| at(l, &|i| i.floor_only = false)));
        v.push(on_load(move |l| at(l, &|i| i.turn = Turn::Fixed)));
        v.push(on_load(move |l| at(l, &|i| i.turn = Turn::Upright)));
        v.push(on_load(move |l| at(l, &|i| i.stop = 0)));
        v.push(on_load(move |l| at(l, &|i| i.weight = 1.0)));
        v.push(on_load(move |l| at(l, &|i| i.weight = i.weight.ceil())));
        v.push(on_load(move |l| at(l, &|i| i.top_load = i.top_load.map(f64::ceil))));
        for axis in 0..3 {
            for to in smaller(it.size[axis]) {
                v.push(Box::new(move |t| resize(t, i, axis, to)));
            }
        }
    }
    v
}

/// Another size for an item, also for the pieces of it that were loaded by hand.
fn resize(t: &mut Task, item: usize, axis: usize, to: i32) -> bool {
    let Some(it) = t.load.items.get_mut(item) else { return false };
    let old = std::mem::replace(&mut it.size[axis], to);
    for g in t.loaded.iter_mut().flat_map(|l| &mut l.groups).filter(|g| g.item as usize == item) {
        let gap = |k: usize| if k < 2 { t.load.rules.gap } else { 0 };
        if let Some(k) = (0..3).find(|&k| g.unit[k].checked_sub(gap(k)) == Some(old)) {
            g.unit[k] = to + gap(k);
        }
    }
    true
}

/// Fewer and plainer blocks in the vehicles started by hand.
fn less_by_hand(loaded: &[Loaded]) -> Vec<Change> {
    let mut v: Vec<Change> = vec![Box::new(|t| !std::mem::take(&mut t.loaded).is_empty())];
    for (i, l) in loaded.iter().enumerate() {
        v.push(Box::new(move |t| {
            let ok = i < t.loaded.len();
            if ok {
                t.loaded.remove(i);
            }
            ok
        }));
        let n = l.groups.len();
        let mut part = n.div_ceil(2);
        while part > 0 {
            for from in (0..n).step_by(part) {
                v.push(Box::new(move |t| {
                    let Some(l) = t.loaded.get_mut(i) else { return false };
                    let to = (from + part).min(l.groups.len());
                    let ok = from < to;
                    if ok {
                        l.groups.drain(from..to);
                    }
                    ok
                }));
            }
            part = if part > 1 { part.div_ceil(2) } else { 0 };
        }
        for (k, g) in l.groups.iter().enumerate() {
            let at = move |t: &mut Task, f: &dyn Fn(&mut Group)| t.loaded.get_mut(i).and_then(|l| l.groups.get_mut(k)).map(f).is_some();
            for axis in 0..3 {
                v.push(Box::new(move |t| at(t, &|g| g.n[axis] = 1)));
                for to in smaller(g.pos[axis]).into_iter().chain([0]) {
                    v.push(Box::new(move |t| at(t, &|g| g.pos[axis] = to)));
                }
            }
        }
    }
    v
}

/// Rounder and smaller values, the smallest first.
fn smaller(v: i32) -> Vec<i32> {
    let mut out = vec![1, 2, v / 4, v / 2, v / 1000 * 1000, v / 100 * 100, v / 10 * 10, v - v / 8, v - 1];
    out.retain(|&s| s > 0 && s < v);
    out.dedup();
    out
}
