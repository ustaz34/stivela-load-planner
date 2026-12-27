//! The commands as people type them.

use loadplan_core::model::{Kind, Load};
use loadplan_core::planner::Planner;
use std::path::PathBuf;
use std::process::Command;

const LOAD: &str = r#"{
    "items": [
        { "name": "Bolts", "size": [400, 300, 250], "weight": 5, "qty": 45, "turn": "upright", "topLoad": 36 },
        { "name": "", "size": [600, 400, 300], "weight": 9.5, "qty": 4, "turn": "upright" },
        { "name": "Pump", "size": [2000, 900, 900], "weight": 300, "qty": 1, "turn": "upright" }
    ],
    "fleet": [{ "vehicle": { "id": "t", "name": "Trailer", "kind": "semi", "inner": [13620, 2480, 2700], "payload": 25000 } }]
}"#;

/// A file of its own for every test: they run at the same time.
fn file(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name)
}

fn load(name: &str) -> PathBuf {
    let path = file(name);
    std::fs::write(&path, LOAD).unwrap();
    path
}

/// Exit code and everything that was printed.
fn loadplan(command: &str, load: &PathBuf, options: &[&str]) -> (i32, String) {
    let out = Command::new(env!("CARGO_BIN_EXE_loadplan")).arg(command).arg(load).args(options).output().unwrap();
    (out.status.code().unwrap(), String::from_utf8([out.stdout, out.stderr].concat()).unwrap())
}

#[test]
fn pallets_are_listed_and_written_as_a_load_that_can_be_planned() {
    let new = file("pallets-new.json");
    let options = ["--height", "1450", "--stack", "1000", "--items", "0,2", "--out", new.to_str().unwrap()];
    let (code, text) = loadplan("pallets", &load("pallets.json"), &options);
    assert_eq!(code, 0, "{text}");
    for line in [
        "P1     1 x  1200 x 800 x 1394 mm, 225 kg, 128 kg on top: 40 x Bolts",
        "P2     1 x  1200 x 800 x 394 mm, 50 kg, nothing on top: 5 x Bolts",
        "on no pallet: 1 x Pump (larger than the pallet allows)",
        "2 pallets, 0 of them mixed, with 45 pieces and 275 kg",
    ] {
        assert!(text.contains(line), "{line:?} is missing in\n{text}");
    }
    let new: Load = serde_json::from_str(&std::fs::read_to_string(new).unwrap()).unwrap();
    assert_eq!(
        new.items.iter().map(|i| (i.kind, i.qty)).collect::<Vec<_>>(),
        [(Kind::Pallet, 1), (Kind::Pallet, 1), (Kind::Carton, 4), (Kind::Carton, 1)]
    );
    assert!(Planner::new(new, 0).is_ok());
}

#[test]
fn advice_names_the_count_and_better_sizes() {
    let (code, text) = loadplan("advise", &load("advise.json"), &["--item", "1", "--range", "20", "--step", "10", "--map"]);
    assert_eq!(code, 0, "{text}");
    assert!(text.contains("Trailer: 1224 pieces"), "{text}");
    // Shorter by 10 mm, one more row fits along the trailer.
    assert!(text.contains("590 x 400 x 300 mm (-10 +0 +0): 1242 pieces, +18"), "{text}");
    // The map comes last.
    let row = |length: &str| text.lines().rev().map(|l| l.split_whitespace().collect::<Vec<_>>()).find(|l| l.first() == Some(&length));
    // Nine layers of 6 x 23 pieces, and of 2 x 32 + 3 x 23 when they are 420 mm wide.
    assert_eq!(row("590").unwrap(), ["590", ".", ".", "1242", "1242", "1197"]);
}

#[test]
fn mistakes_are_named() {
    let path = load("mistakes.json");
    for (command, options, code, words) in [
        ("pallets", vec!["--hight", "1500"], 2, "what is --hight?"),
        ("pallets", vec!["--height"], 2, "--height needs a value"),
        ("pallets", vec!["--height", "144"], 1, "no room is left"),
        ("pallets", vec!["--pallet", "EUR"], 1, "there is no pallet EUR, only EPAL 1"),
        ("pallets", vec!["--items", "0,x"], 1, "--items: x is not a number"),
        ("plan", vec!["--tim", "3"], 2, "what is --tim?"),
        ("plan", vec!["--time", "x"], 1, "--time: x is not a number"),
        ("advise", vec!["--item", "3"], 1, "no goods with number 3"),
        ("advise", vec!["--volume", "5"], 1, "--volume takes two percentages"),
    ] {
        let (found, text) = loadplan(command, &path, &options);
        assert!(found == code && text.contains(words), "{command} {options:?} left with {found}: {text}");
    }
    let (code, text) = loadplan("pallets", &file("nowhere.json"), &[]);
    assert!(code == 1 && text.contains("nowhere.json"), "{text}");
}

#[test]
fn a_plan_is_checked_bare_and_inside_the_answer_of_the_server() {
    let (load, plan, answer) = (load("check.json"), file("check-plan.json"), file("check-answer.json"));
    let (code, text) = loadplan("plan", &load, &["--time", "0.2", "--out", plan.to_str().unwrap()]);
    assert_eq!(code, 0, "{text}");
    std::fs::write(&answer, format!(r#"{{"plan":{},"engine":"x"}}"#, std::fs::read_to_string(&plan).unwrap())).unwrap();
    for p in [&plan, &answer] {
        let (code, text) = loadplan("check", &load, &[p.to_str().unwrap()]);
        assert_eq!(code, 0, "{text}");
    }
    std::fs::write(&answer, r#"{"plan":3}"#).unwrap();
    assert_eq!(loadplan("check", &load, &[answer.to_str().unwrap()]).0, 2);
}
