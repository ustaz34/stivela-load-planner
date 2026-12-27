//! Settings come from the environment, so that the same binary runs on a desk, as a system
//! service and in a container. A wrong value keeps the server from starting.

use crate::api::Key;
use crate::limits::Limits;
use std::fmt::Display;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::str::FromStr;

pub struct Config {
    pub listen: SocketAddr,
    pub keys: Vec<Key>,
    /// Folder of the web app. `None` serves the one inside the binary.
    pub web: Option<PathBuf>,
    pub cores: usize,
    /// Plans at the same time.
    pub parallel: usize,
    /// Threads per plan.
    pub threads: usize,
    /// Plans that may wait for a place.
    pub queue: usize,
    pub limits: Limits,
}

pub const USAGE: &str = "\
loadplan-server            serves the web app and the HTTP interface
loadplan-server key        prints a new random API key
loadplan-server health     asks the running server whether it is well (exit code 0 or 1)
loadplan-server notices    prints the licences of all open source parts
loadplan-server version

Settings, all optional, from the environment:
  LOADPLAN_LISTEN        address and port                      127.0.0.1:8080
  LOADPLAN_API_KEYS      name:key,name:key                     none, interface closed
  LOADPLAN_WEB           folder of the web app                 the one built in
  LOADPLAN_PARALLEL      plans at the same time                by processor cores
  LOADPLAN_THREADS       threads per plan                      by processor cores
  LOADPLAN_QUEUE         plans that may wait                   4 per place
  LOADPLAN_MAX_SECONDS   longest search                        60
  LOADPLAN_MAX_KB        largest request in kilobytes          4096
  LOADPLAN_MAX_ITEMS     rows in one load                      2000
  LOADPLAN_MAX_PIECES    pieces in one load                    100000
  LOADPLAN_MAX_VEHICLES  vehicles one load may need            100
";

impl Config {
    pub fn read(env: impl Fn(&str) -> Option<String>) -> Result<Self, String> {
        let env = |name: &str| env(name).map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
        let cores = std::thread::available_parallelism().map_or(1, usize::from);
        let threads = number(&env, "LOADPLAN_THREADS", (cores / 2).clamp(1, 4), 1, 64)?;
        let parallel = number(&env, "LOADPLAN_PARALLEL", (cores / threads).max(1), 1, 256)?;
        Ok(Self {
            listen: match env("LOADPLAN_LISTEN") {
                Some(v) => v.parse().map_err(|_| format!("LOADPLAN_LISTEN: \"{v}\" is not an address with a port, like 127.0.0.1:8080"))?,
                None => SocketAddr::from(([127, 0, 0, 1], 8080)),
            },
            keys: keys(&env("LOADPLAN_API_KEYS").unwrap_or_default())?,
            web: env("LOADPLAN_WEB").map(PathBuf::from),
            cores,
            parallel,
            threads,
            queue: number(&env, "LOADPLAN_QUEUE", 4 * parallel, 0, 10_000)?,
            limits: Limits {
                seconds: number(&env, "LOADPLAN_MAX_SECONDS", 60.0, 1.0, 3_600.0)?,
                items: number(&env, "LOADPLAN_MAX_ITEMS", 2_000, 1, 50_000)?,
                pieces: number(&env, "LOADPLAN_MAX_PIECES", 100_000, 1, 2_000_000)?,
                vehicles: number(&env, "LOADPLAN_MAX_VEHICLES", 100, 1, 10_000)?,
                body: number(&env, "LOADPLAN_MAX_KB", 4_096, 1, 262_144)? * 1024,
            },
        })
    }
}

/// Settings that mean nothing here, most likely misspelled. They do not keep the server from
/// starting: some platforms make up such names themselves.
pub fn unknown(names: impl Iterator<Item = String>) -> Vec<String> {
    names.filter(|n| n.starts_with("LOADPLAN_") && !USAGE.contains(&format!("  {n} "))).collect()
}

fn number<T: FromStr + PartialOrd + Display>(
    env: &impl Fn(&str) -> Option<String>,
    name: &str,
    usual: T,
    least: T,
    most: T,
) -> Result<T, String> {
    let Some(text) = env(name) else {
        return Ok(usual);
    };
    text.parse()
        .ok()
        .filter(|v| *v >= least && *v <= most)
        .ok_or_else(|| format!("{name}: \"{text}\" is not a number from {least} to {most}"))
}

/// Short keys can be guessed, so they are refused. The message never repeats a key.
fn keys(text: &str) -> Result<Vec<Key>, String> {
    let mut all: Vec<Key> = Vec::new();
    for (i, part) in text.split([',', ' ', '\n']).filter(|p| !p.trim().is_empty()).enumerate() {
        let (name, secret) = part.trim().split_once(':').map_or((format!("key{}", i + 1), part.trim()), |(n, s)| (n.to_string(), s));
        if secret.len() < 24 {
            return Err(format!(
                "LOADPLAN_API_KEYS: the key of \"{name}\" is shorter than 24 characters. `loadplan-server key` makes a good one"
            ));
        }
        if all.iter().any(|k| k.name == name) {
            return Err(format!("LOADPLAN_API_KEYS: the name \"{name}\" appears twice"));
        }
        all.push(Key { name, secret: secret.to_string() });
    }
    Ok(all)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(all: &[(&str, &str)]) -> Result<Config, String> {
        Config::read(|n| all.iter().find(|p| p.0 == n).map(|p| p.1.to_string()))
    }

    #[test]
    fn everything_has_a_usual_value() {
        let c = read(&[("LOADPLAN_API_KEYS", " ")]).unwrap();
        assert!(c.keys.is_empty() && c.web.is_none() && c.listen.ip().is_loopback());
        assert!(c.parallel >= 1 && c.threads >= 1);
    }

    #[test]
    fn wrong_values_are_named() {
        let fails = |name: &str, value: &str| {
            let e = read(&[(name, value)]).err().unwrap_or_else(|| panic!("{name}={value} was accepted"));
            assert!(e.contains(name), "{e}");
            e
        };
        fails("LOADPLAN_LISTEN", "8080");
        fails("LOADPLAN_PARALLEL", "0");
        fails("LOADPLAN_MAX_SECONDS", "NaN");
        fails("LOADPLAN_MAX_KB", "4 MB");
        let secret = "0123456789abcdef";
        assert!(!fails("LOADPLAN_API_KEYS", &format!("depo:{secret}")).contains(secret));
        fails("LOADPLAN_API_KEYS", &format!("a:{secret}{secret},a:{secret}{secret}x"));
    }

    #[test]
    fn misspelled_settings_are_noticed() {
        let names = ["PATH", "LOADPLAN_LISTEN", "LOADPLAN_LISTENS", "LOADPLAN_API_KEY", "LOADPLAN_API_KEYS", "LOADPLAN_MAX_VEHICLES"];
        assert_eq!(unknown(names.into_iter().map(String::from)), ["LOADPLAN_LISTENS", "LOADPLAN_API_KEY"]);
    }

    #[test]
    fn keys_may_have_names() {
        let c = read(&[("LOADPLAN_API_KEYS", "depo:0123456789abcdef01234567, 76543210fedcba9876543210")]).unwrap();
        assert_eq!(c.keys.iter().map(|k| (k.name.as_str(), k.secret.len())).collect::<Vec<_>>(), [("depo", 24), ("key2", 24)]);
    }
}
