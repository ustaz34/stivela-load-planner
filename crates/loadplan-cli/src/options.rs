//! The command line of a tool that reads one load: options with a value, and switches.

use crate::plan::fail;
use loadplan_core::model::Load;
use loadplan_core::planner::{Invalid, Planner};
use std::str::FromStr;

pub struct Options<'a> {
    path: &'a str,
    given: Vec<(&'a str, &'a str)>,
}

impl<'a> Options<'a> {
    /// Leaves with the usage when anything is missing or unknown: a mistyped option must not
    /// pass unnoticed.
    pub fn read(args: &'a [String], usage: &str, valued: &[&str], switches: &[&str]) -> Self {
        let give_up = |why: String| -> ! {
            eprintln!("{why}\nusage: {usage}");
            std::process::exit(2)
        };
        let (mut path, mut given) = (None, Vec::new());
        let mut rest = args.iter().map(String::as_str);
        while let Some(a) = rest.next() {
            if valued.contains(&a) {
                given.push((a, rest.next().unwrap_or_else(|| give_up(format!("{a} needs a value")))));
            } else if switches.contains(&a) {
                given.push((a, ""));
            } else if a.starts_with("--") || path.is_some() {
                give_up(format!("what is {a}?"));
            } else {
                path = Some(a);
            }
        }
        Self { path: path.unwrap_or_else(|| give_up("which load?".into())), given }
    }

    pub fn has(&self, name: &str) -> bool {
        self.text(name).is_some()
    }

    pub fn text(&self, name: &str) -> Option<&'a str> {
        self.given.iter().rev().find(|g| g.0 == name).map(|g| g.1)
    }

    pub fn number<T: FromStr>(&self, name: &str) -> Option<T> {
        self.text(name).map(|v| number(name, v))
    }

    /// Numbers with commas between them.
    pub fn numbers<T: FromStr>(&self, name: &str) -> Option<Vec<T>> {
        self.text(name).map(|v| v.split(',').map(|n| number(name, n)).collect())
    }

    /// The load, if it makes sense.
    pub fn load(&self) -> Load {
        let path = self.path;
        let text = std::fs::read_to_string(path).unwrap_or_else(|e| fail(&format!("{path}: {e}")));
        let load: Load = serde_json::from_str(&text).unwrap_or_else(|e| fail(&format!("{path}: {e}")));
        if let Err(e) = Planner::new(load.clone(), 0) {
            fail(&format!("{path}: {}", explain(&load, &e)));
        }
        load
    }
}

fn number<T: FromStr>(name: &str, v: &str) -> T {
    v.trim().parse().unwrap_or_else(|_| fail(&format!("{name}: {v} is not a number that fits here")))
}

pub fn explain(load: &Load, e: &Invalid) -> String {
    match e {
        Invalid::Item(i) => {
            format!("the goods with number {i} ({}) make no sense", load.items.get(*i as usize).map_or("unknown", |it| &it.name))
        }
        e => format!("{e:?}"),
    }
}

/// Outside size in words.
pub fn size(d: [i32; 3]) -> String {
    format!("{} x {} x {} mm", d[0], d[1], d[2])
}
