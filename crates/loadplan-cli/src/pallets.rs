//! `loadplan pallets load.json`: stacks loose goods on pallets before a vehicle is planned.

use crate::options::{Options, explain, size};
use crate::plan::fail;
use cpu_time::ThreadTime;
use loadplan_core::model::{LeftReason, Load};
use loadplan_core::pallet::{PalletRules, PalletType, Palletized, Unusable, palletize};

pub const USAGE: &str = "loadplan pallets load.json [--pallet \"EPAL 1\"] [--height 1800] [--overhang 0] [--gap 0] [--strength 1] [--stack 1000] [--items 0,3] [--tries 2000] [--out new.json]";

pub fn run(args: &[String]) {
    let valued = ["--pallet", "--height", "--overhang", "--gap", "--strength", "--stack", "--items", "--tries", "--out"];
    let o = Options::read(args, USAGE, &valued, &[]);
    let load = o.load();
    let types = PalletType::common();
    let name = o.text("--pallet").unwrap_or(&types[0].name);
    let Some(pallet) = types.iter().find(|t| t.name.eq_ignore_ascii_case(name)) else {
        fail(&format!("there is no pallet {name}, only {}", types.iter().map(|t| t.name.as_str()).collect::<Vec<_>>().join(", ")))
    };
    let rules = PalletRules {
        overhang: o.number("--overhang").unwrap_or(0),
        gap: o.number("--gap").unwrap_or(0),
        strength: o.number("--strength").unwrap_or(1.0),
        stack: o.number("--stack"),
        items: o.numbers("--items"),
        ..PalletRules::new(pallet.clone(), o.number("--height").unwrap_or(1_800))
    };
    let t = ThreadTime::now();
    let p = palletize(&load, &rules, o.number("--tries").unwrap_or(2_000)).unwrap_or_else(|e| fail(&refusal(&load, &e)));
    let ms = t.elapsed().as_secs_f64() * 1e3;
    print(&load, &rules, &p);
    println!("{ms:.0} ms");
    if let Some(out) = o.text("--out") {
        std::fs::write(out, serde_json::to_string(&p.load).unwrap()).unwrap_or_else(|e| fail(&format!("{out}: {e}")));
    }
}

fn refusal(load: &Load, e: &Unusable) -> String {
    match e {
        Unusable::Pallet => "the pallet makes no sense".into(),
        Unusable::Height => "no room is left between the pallet and the greatest height".into(),
        Unusable::Rules => "overhang, gap, strength or the load on top make no sense".into(),
        Unusable::Goods(e) => explain(load, e),
    }
}

fn print(load: &Load, rules: &PalletRules, p: &Palletized) {
    println!("{}, {}, at most {} mm high", rules.pallet.name, size(rules.pallet.size), rules.height);
    let title = |i: u32| {
        let it = &load.items[i as usize];
        if it.name.trim().is_empty() { size(it.size) } else { it.name.clone() }
    };
    // The finished pallets come first in the new load, in the same order.
    for (b, it) in p.builds.iter().zip(&p.load.items) {
        let goods: Vec<String> = b.contents().iter().map(|&(i, n)| format!("{n} x {}", title(i))).collect();
        let top = if b.top_load > 0.0 { format!("{:.0} kg on top", b.top_load) } else { "nothing on top".into() };
        println!("{:>5}  {:>4} x  {}, {:.0} kg, {top}: {}", it.id, b.count, size(b.size), b.gross, goods.join(" + "));
    }
    for l in &p.left {
        let why = match l.reason {
            LeftReason::TooBig => "larger than the pallet allows",
            LeftReason::TooHeavy => "too heavy for the pallet",
            _ => "no place found",
        };
        println!("on no pallet: {} x {} ({why})", l.qty, title(l.item));
    }
    let mixed: u32 = p.builds.iter().filter(|b| b.contents().len() > 1).map(|b| b.count).sum();
    let pieces: u32 = p.builds.iter().map(|b| b.pieces() * b.count).sum();
    let gross: f64 = p.builds.iter().map(|b| b.gross * b.count as f64).sum();
    println!("{} pallets, {mixed} of them mixed, with {pieces} pieces and {gross:.0} kg", p.pallets());
}
