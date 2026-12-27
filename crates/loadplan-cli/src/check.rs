//! `loadplan check load.json plan.json`: judges a finished plan without trusting whoever made it.
//!
//! Leaves with 0 when nothing is wrong, 1 when there is an error, 2 when it could not look.

use cpu_time::ThreadTime;
use loadplan_core::model::{Issue, IssueCode, Load, Plan, Severity, VehiclePlan};
use loadplan_core::verify::{Fault, PlanReport, check_plan};

const USAGE: &str = "usage: loadplan check load.json plan.json [--repeat 1]";

pub fn run(args: &[String]) {
    let mut paths = Vec::new();
    let mut repeat = 1u32;
    let mut rest = args.iter();
    while let Some(a) = rest.next() {
        match a.as_str() {
            "--repeat" => repeat = rest.next().and_then(|v| v.parse().ok()).filter(|&n| n > 0).unwrap_or_else(|| give_up(USAGE)),
            _ if a.starts_with("--") => give_up(USAGE),
            _ => paths.push(a),
        }
    }
    let [load, plan] = paths[..] else { give_up(USAGE) };
    let load: Load = read(load);
    // Also the whole answer of the server, which holds the plan beside other things.
    let mut said: serde_json::Value = read(plan);
    let bare = said.get_mut("plan").map(serde_json::Value::take).unwrap_or(said);
    let plan: Plan = serde_json::from_value(bare).unwrap_or_else(|e| give_up(&format!("{plan}: {e}")));
    let t = ThreadTime::now();
    let mut report = check_plan(&load, &plan);
    for _ in 1..repeat {
        report = std::hint::black_box(check_plan(&load, std::hint::black_box(&plan)));
    }
    let ms = t.elapsed().as_secs_f64() * 1e3 / repeat as f64;
    print(&load, &plan, &report);
    let pieces: u64 = report.counts.iter().map(|c| c.loaded).sum();
    println!("checked {pieces} pieces in {ms:.2} ms");
    if !report.is_ok() {
        std::process::exit(1);
    }
}

fn give_up(msg: &str) -> ! {
    eprintln!("{msg}");
    std::process::exit(2)
}

fn read<T: serde::de::DeserializeOwned>(path: &str) -> T {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| give_up(&format!("{path}: {e}")));
    serde_json::from_str(&text).unwrap_or_else(|e| give_up(&format!("{path}: {e}")))
}

fn print(load: &Load, plan: &Plan, report: &PlanReport) {
    for (i, (v, issues)) in plan.vehicles.iter().zip(&report.vehicles).enumerate() {
        let name = load.fleet.get(v.fleet as usize).map_or("unknown vehicle", |f| &f.vehicle.name);
        println!("{}. {name}: {}", i + 1, if issues.is_empty() { "nothing to report" } else { "" });
        for k in issues {
            println!("   {}", explain(load, v, k));
        }
    }
    for f in &report.faults {
        println!("error    {}", explain_fault(load, f));
    }
    let sum = |f: fn(&loadplan_core::verify::Count) -> u64| report.counts.iter().map(f).sum::<u64>();
    println!("{} pieces ordered, {} loaded, {} left behind", sum(|c| c.ordered), sum(|c| c.loaded), sum(|c| c.left));
}

fn item_name(load: &Load, item: u32) -> String {
    load.items.get(item as usize).map_or_else(|| format!("unknown item {item}"), |it| it.name.clone())
}

/// One line about one issue, in words.
pub fn explain(load: &Load, plan: &VehiclePlan, k: &Issue) -> String {
    let goods = |i: &u32| {
        let g = &plan.groups[*i as usize];
        format!("group {i} ({})", item_name(load, g.item))
    };
    let first = k.groups.first().map(goods).unwrap_or_default();
    let mut others = k.groups.iter().skip(1).take(3).map(goods).collect::<Vec<_>>().join(", ");
    if k.groups.len() > 4 {
        others += &format!(" and {} more", k.groups.len() - 4);
    }
    let (v, l) = (k.value, k.limit);
    let axle = k.axle.map_or("axle data".to_string(), |a| format!("{a:?}").to_lowercase());
    let text = match k.code {
        IssueCode::Outside => format!("{first} sticks out of the hold by {v:.0} mm"),
        IssueCode::Overlap if k.severity == Severity::Error => format!("{first} and {others} overlap by {v:.0} mm"),
        IssueCode::Overlap => format!("{first} {others}: {v:.0} mm apart instead of {l:.0} mm"),
        IssueCode::Blocked => format!("{first} reaches {v:.0} mm into a part of the hold that is not free"),
        IssueCode::TooMany => format!("{first}: {v:.0} pieces planned, {l:.0} ordered"),
        IssueCode::Orientation => format!("{first} lies in a way it must not"),
        IssueCode::Door => format!("{first} does not get in through the doors: {v:.0} mm where there are {l:.0} mm"),
        IssueCode::Support => format!("{first} rests on only {:.1} % of its base", v * 100.0),
        IssueCode::Crushed if others.is_empty() => format!("{first} carries {v:.1} kg of its own and can take {l:.1} kg"),
        IssueCode::Crushed => format!("{first} carries {v:.1} kg and can take {l:.1} kg, under {others}"),
        IssueCode::Floor => format!("{first} has to stand on the floor and is {v:.0} mm above it"),
        IssueCode::PalletBase => format!("{first} stands with {:.0} % of its base on {others}, which is no pallet", v * 100.0),
        IssueCode::StackDoor => format!("{first}: pallets stacked {v:.0} mm high, the door is {l:.0} mm"),
        IssueCode::StopOrder => format!("{first}: {v:.0} pieces cannot be unloaded at their stop because of {others}"),
        IssueCode::LoadOrder => format!("{first}: {v:.0} pieces cannot be loaded in their turn because of {others}"),
        IssueCode::Weight => format!("{v:.0} kg of goods, {l:.0} kg allowed"),
        IssueCode::Axle => format!("{axle}: {v:.0} kg, {l:.0} kg allowed"),
        IssueCode::AxleLight => format!("{axle}: only {v:.0} kg, should be {l:.0} kg"),
        IssueCode::SideBalance => format!("centre of gravity {v:.0} mm off the middle sideways, {l:.0} mm allowed"),
        IssueCode::LengthBalance => format!("centre of gravity {v:.0} mm off the middle lengthwise, {l:.0} mm allowed"),
    };
    let level = match k.severity {
        Severity::Error => "error",
        Severity::Warning => "warning",
        Severity::Note => "note",
    };
    format!("{level:<8} {:<13} {text}", format!("{:?}", k.code))
}

pub fn explain_fault(load: &Load, f: &Fault) -> String {
    match f {
        Fault::Count(c) => {
            format!("{}: {} ordered, but {} loaded and {} left behind", item_name(load, c.item), c.ordered, c.loaded, c.left)
        }
        Fault::Fleet { fleet, used, count } => {
            format!("{used} vehicles of kind {} planned, there are {count}", load.fleet[*fleet as usize].vehicle.name)
        }
        Fault::Reason { item, reason } => format!("{}: left behind as {reason:?}, which is not true", item_name(load, *item)),
        Fault::Figure { vehicle, name, stored, real } => {
            format!("vehicle {}: {name} is given as {stored} and comes to {real}", vehicle + 1)
        }
    }
}
