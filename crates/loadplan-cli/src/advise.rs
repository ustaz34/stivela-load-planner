//! `loadplan advise load.json`: how many cartons of one kind fill a vehicle, and which slightly
//! different carton would fill it better.

use crate::options::{Options, size};
use crate::plan::fail;
use cpu_time::ThreadTime;
use loadplan_core::advise::{Carton, Room, Share, Sweep, best_changes, capacity_in, carton_map};
use loadplan_core::model::Item;

pub const USAGE: &str = "loadplan advise load.json [--item 0] [--vehicle 0] [--range 60] [--step 5] [--volume -2,5] [--top 5] [--map]";

pub fn run(args: &[String]) {
    let o = Options::read(args, USAGE, &["--item", "--vehicle", "--range", "--step", "--volume", "--top"], &["--map"]);
    let load = o.load();
    let (item, vehicle): (usize, usize) = (o.number("--item").unwrap_or(0), o.number("--vehicle").unwrap_or(0));
    let it = load.items.get(item).unwrap_or_else(|| fail(&format!("the load has no goods with number {item}")));
    let v = &load.fleet.get(vehicle).unwrap_or_else(|| fail(&format!("the load has no vehicle with number {vehicle}"))).vehicle;
    let usual = Sweep::default();
    let volume = o.numbers("--volume").map_or(usual.volume, |v: Vec<f64>| match v[..] {
        [from, to] => [from / 100.0, to / 100.0],
        _ => fail("--volume takes two percentages, for example -2,5"),
    });
    let sweep =
        Sweep { range: o.number("--range").unwrap_or(usual.range), step: o.number("--step").unwrap_or(usual.step), volume, ..usual };
    if !(0..=500).contains(&sweep.range) || !(1..=500).contains(&sweep.step) {
        fail("--range goes from 0 to 500 mm, --step from 1 to 500 mm");
    }

    let (room, carton) = (Room::of(v, &load.rules), Carton::from(it));
    let now = capacity_in(&room, &carton);
    let limit = if now.limited_by_weight { ", as many as it may carry" } else { "" };
    let share = 100.0 * now.count as f64 * it.volume_m3() / v.volume_m3();
    println!("{}, {}, {} kg", it.name, size(it.size), it.weight);
    println!("{}: {} pieces{limit}, {share:.1} % of the room, {:.0} kg", v.name, now.count, now.count as f64 * it.weight);

    let t = ThreadTime::now();
    let better = best_changes(&room, &carton, &sweep, o.number("--top").unwrap_or(5), Share::ALL);
    let ms = t.elapsed().as_secs_f64() * 1e3;
    let [from, to] = sweep.volume.map(|v| v * 100.0);
    println!("sides changed by up to {} mm, volume by {from:+} % to {to:+} %:", sweep.range);
    if better.is_empty() {
        println!("  no other size brings more pieces into the vehicle");
    }
    for c in better {
        let by = c.by.map(|d| format!("{d:+}")).join(" ");
        println!(
            "  {} ({by}): {} pieces, {:+} ({:+.1} %), volume {:+.1} %",
            size(c.size),
            c.count,
            c.gain,
            c.gain_share * 100.0,
            c.volume * 100.0
        );
    }
    println!("{ms:.0} ms");
    if o.has("--map") {
        map(&room, &carton, &sweep, it);
    }
}

/// Pieces per vehicle by length (down) and width (across), with the height as it is.
fn map(room: &Room, carton: &Carton, sweep: &Sweep, it: &Item) {
    let side = sweep.side();
    let cells = carton_map(room, carton, sweep, 0..sweep.cells());
    println!("\npieces by length (down) and width (across), height {} mm", it.size[2]);
    // Cells of sides that shrink to nothing have no size of their own.
    let at = |k: usize, line: usize| it.size[k] + (line as i32 - side as i32 / 2) * sweep.step;
    let widths: String = (0..side).map(|n| format!("{:>6}", at(1, n))).collect();
    println!("{:>6}{widths}", "");
    for (n, row) in cells.chunks(side).enumerate() {
        let counts: String = row.iter().map(|c| c.count.map_or(format!("{:>6}", "."), |n| format!("{n:>6}"))).collect();
        println!("{:>6}{counts}", at(0, n));
    }
}
