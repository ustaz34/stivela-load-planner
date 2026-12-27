//! A running server, a small client and a small JSON Schema reader for the tests.

use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const KEY: &str = "4f1c09d27ab35e8866d0c1b2a3948576";

pub struct Server {
    pub child: Child,
    pub at: String,
    /// Everything the server has logged so far.
    pub log: Arc<Mutex<String>>,
}

impl Server {
    /// Starts the real binary on a free port, with one key and the given settings.
    pub fn start(settings: &[(&str, &str)]) -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_loadplan-server"))
            .env("LOADPLAN_LISTEN", "127.0.0.1:0")
            .env("LOADPLAN_API_KEYS", format!("depo:{KEY}"))
            .env("LOADPLAN_THREADS", "1")
            .envs(settings.iter().copied())
            .stdout(Stdio::piped())
            .spawn()
            .expect("the server starts");
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let first = lines.next().expect("a first line").unwrap();
        let at = serde_json::from_str::<Value>(&first).unwrap()["address"].as_str().unwrap().to_string();
        let log = Arc::new(Mutex::new(first + "\n"));
        let more = log.clone();
        std::thread::spawn(move || {
            for line in lines.map_while(Result::ok) {
                *more.lock().unwrap() += &(line + "\n");
            }
        });
        Self { child, at, log }
    }

    pub fn ask(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &[u8]) -> Answer {
        self.try_ask(method, path, headers, body).expect("an answer")
    }

    pub fn try_ask(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &[u8]) -> std::io::Result<Answer> {
        let mut s = TcpStream::connect(&self.at)?;
        s.set_read_timeout(Some(Duration::from_secs(60)))?;
        let mut head = format!("{method} {path} HTTP/1.1\r\nhost: test\r\nconnection: close\r\ncontent-length: {}\r\n", body.len());
        for (name, value) in headers {
            head += &format!("{name}: {value}\r\n");
        }
        s.write_all((head + "\r\n").as_bytes())?;
        s.write_all(body)?;
        let mut all = Vec::new();
        s.read_to_end(&mut all)?;
        let end = all.windows(4).position(|w| w == b"\r\n\r\n").ok_or(std::io::ErrorKind::UnexpectedEof)?;
        let head = String::from_utf8_lossy(&all[..end]).to_string();
        let mut lines = head.lines();
        let status = lines.next().unwrap()[9..12].parse().unwrap();
        let headers = lines.filter_map(|l| l.split_once(": ")).map(|(n, v)| (n.to_lowercase(), v.to_string())).collect();
        Ok(Answer { status, headers, body: all[end + 4..].to_vec() })
    }

    /// A call to the interface with the right key.
    pub fn call(&self, path: &str, body: &Value) -> Answer {
        self.ask(
            "POST",
            path,
            &[("authorization", &format!("Bearer {KEY}")), ("content-type", "application/json")],
            body.to_string().as_bytes(),
        )
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub struct Answer {
    pub status: u16,
    pub headers: HashMap<String, String>,
    pub body: Vec<u8>,
}

impl Answer {
    pub fn json(&self) -> Value {
        assert_eq!(self.headers["content-type"], "application/json");
        serde_json::from_slice(&self.body).expect("JSON")
    }

    pub fn code(&self) -> String {
        self.json()["error"]["code"].as_str().expect("an error code").to_string()
    }

    pub fn text(&self) -> String {
        String::from_utf8_lossy(&self.body).to_string()
    }
}

/// Checks a value against a schema of openapi.json. Stricter than the standard: a field the
/// schema does not name is an error, and so is a keyword this reader does not know.
pub fn check(doc: &Value, schema: &Value, value: &Value, at: &str) -> Result<(), String> {
    let no = |what: String| Err(format!("{at}: {what}, got {value}"));
    for (keyword, rule) in schema.as_object().ok_or(format!("{at}: not a schema"))? {
        match keyword.as_str() {
            "description" | "default" | "discriminator" => {}
            "$ref" => check(doc, doc.pointer(&rule.as_str().unwrap()[1..]).ok_or(format!("{at}: {rule} leads nowhere"))?, value, at)?,
            "const" if rule != value => return no(format!("must be {rule}")),
            "enum" if !rule.as_array().unwrap().contains(value) => {
                return no(format!("must be one of {rule}"));
            }
            "const" | "enum" => {}
            "type" => {
                let fits = |t: &Value| match t.as_str().unwrap() {
                    "object" => value.is_object(),
                    "array" => value.is_array(),
                    "string" => value.is_string(),
                    "boolean" => value.is_boolean(),
                    "null" => value.is_null(),
                    "number" => value.is_number(),
                    "integer" => value.is_i64() || value.is_u64(),
                    t => panic!("{at}: type {t}"),
                };
                if !rule.as_array().map_or_else(|| fits(rule), |all| all.iter().any(fits)) {
                    return no(format!("must be {rule}"));
                }
            }
            "required" => {
                for name in rule.as_array().unwrap() {
                    if value.is_object() && value.get(name.as_str().unwrap()).is_none() {
                        return no(format!("lacks {name}"));
                    }
                }
            }
            "properties" => {
                for (name, v) in value.as_object().into_iter().flatten() {
                    let s = rule.get(name).ok_or(format!("{at}: openapi.json does not describe \"{name}\""))?;
                    check(doc, s, v, &format!("{at}.{name}"))?;
                }
            }
            "items" => {
                for (i, v) in value.as_array().into_iter().flatten().enumerate() {
                    check(doc, rule, v, &format!("{at}[{i}]"))?;
                }
            }
            "prefixItems" => {
                for (i, (rule, v)) in rule.as_array().unwrap().iter().zip(value.as_array().into_iter().flatten()).enumerate() {
                    check(doc, rule, v, &format!("{at}[{i}]"))?;
                }
            }
            "minItems" | "maxItems" => {
                if value.as_array().is_some_and(|a| {
                    if keyword == "minItems" { (a.len() as u64) < rule.as_u64().unwrap() } else { a.len() as u64 > rule.as_u64().unwrap() }
                }) {
                    return no(format!("{keyword} is {rule}"));
                }
            }
            "minimum" | "maximum" | "exclusiveMinimum" => {
                let limit = rule.as_f64().unwrap();
                if value.as_f64().is_some_and(|v| match keyword.as_str() {
                    "minimum" => v < limit,
                    "maximum" => v > limit,
                    _ => v <= limit,
                }) {
                    return no(format!("{keyword} is {rule}"));
                }
            }
            "oneOf" => {
                let fails: Vec<String> = rule.as_array().unwrap().iter().filter_map(|s| check(doc, s, value, at).err()).collect();
                if fails.len() + 1 != rule.as_array().unwrap().len() {
                    return no(format!("must fit exactly one of several schemas ({})", fails.join("; ")));
                }
            }
            other => panic!("{at}: this test does not know the keyword {other}"),
        }
    }
    Ok(())
}
