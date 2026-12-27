//! Starts the real server and talks to it over the network.

mod common;

use common::{KEY, Server, check};
use loadplan_core::advise::{Carton, Sweep};
use loadplan_core::model::{Load, Loaded, Plan};
use loadplan_core::secure::Options;
use loadplan_core::secure::rules::{PAIRS, WALLS};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::io::Write;
use std::net::TcpStream;
use std::path::PathBuf;
use std::time::{Duration, Instant};

const JSON: (&str, &str) = ("content-type", "application/json");

fn document() -> Value {
    serde_json::from_str(include_str!("../openapi.json")).unwrap()
}

/// The example request of an address, as printed in openapi.json.
fn example(path: &str) -> Value {
    document()["paths"][path]["post"]["requestBody"]["content"]["application/json"]["example"].clone()
}

fn set(mut v: Value, pointer: &str, to: Value) -> Value {
    let (parent, name) = pointer.rsplit_once('/').unwrap();
    match v.pointer_mut(parent).unwrap_or_else(|| panic!("{pointer}")) {
        Value::Object(o) => drop(o.insert(name.into(), to)),
        Value::Array(a) => a[name.parse::<usize>().unwrap()] = to,
        _ => panic!("{pointer}"),
    }
    v
}

// ------------------------------------------------------------------ the web app

/// The headers stand in four places, one for each way to publish.
#[test]
fn every_way_to_publish_sends_the_same_headers() {
    let s = Server::start(&[]);
    let ours = s.ask("GET", "/", &[], b"").headers;
    for file in ["cloudflare/_headers", "nginx/loadplan.conf", "apache/.htaccess"] {
        let text = std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../deploy").join(file)).unwrap();
        for name in [
            "content-security-policy",
            "x-content-type-options",
            "x-frame-options",
            "referrer-policy",
            "cross-origin-opener-policy",
            "cross-origin-resource-policy",
            "permissions-policy",
        ] {
            let line =
                text.lines().find(|l| l.to_lowercase().contains(&format!("{name}{}", if file.ends_with("_headers") { ":" } else { " " })));
            assert!(line.is_some_and(|l| l.contains(&ours[name])), "{file}: {name} is not {:?}", ours[name]);
        }
    }
}

#[test]
fn serves_the_web_app() {
    let folder = site("web");
    let s = Server::start(&[("LOADPLAN_WEB", folder.to_str().unwrap())]);
    let get = |path: &str, headers: &[(&str, &str)]| s.ask("GET", path, headers, b"");

    let page = get("/", &[]);
    assert_eq!(
        (page.status, page.headers["content-type"].as_str(), page.headers["cache-control"].as_str()),
        (200, "text/html; charset=utf-8", "no-cache")
    );
    assert!(page.headers["content-security-policy"].contains("default-src 'none'"));
    assert_eq!(page.headers["x-content-type-options"], "nosniff");
    assert!(page.text().contains("<title>"));

    let script = get("/assets/app-1a2b.js", &[("accept-encoding", "gzip, br")]);
    assert_eq!(
        (script.headers["content-type"].as_str(), script.headers["content-encoding"].as_str()),
        ("text/javascript; charset=utf-8", "gzip")
    );
    assert!(script.headers["cache-control"].contains("immutable") && script.body.len() < 1_000);
    assert_eq!(get("/assets/app-1a2b.js", &[]).body.len(), 20_000);
    // A copy that was packed beforehand goes out as it is.
    let packed = get("/assets/engine-3c4d.wasm", &[("accept-encoding", "gzip, br")]);
    assert_eq!(
        (packed.headers["content-type"].as_str(), packed.headers["content-encoding"].as_str(), packed.text().as_str()),
        ("application/wasm", "br", "packed")
    );

    let again = get("/", &[("if-none-match", &page.headers["etag"])]);
    assert_eq!((again.status, again.body.len()), (304, 0));
    let head = s.ask("HEAD", "/", &[], b"");
    assert_eq!((head.status, head.body.len(), head.headers["content-length"].as_str()), (200, 0, page.body.len().to_string().as_str()));

    assert_eq!(get("/some/page", &[]).headers["location"], "../");
    assert_eq!(get("/assets/gone.js", &[]).status, 404);
    assert_eq!(get("/../common/mod.rs", &[]).status, 404);
    assert_eq!(s.ask("POST", "/", &[], b"").status, 405);
    std::fs::remove_dir_all(folder).unwrap();
}

fn site(name: &str) -> PathBuf {
    let folder = std::env::temp_dir().join(format!("loadplan-server-{name}-{}", std::process::id()));
    std::fs::create_dir_all(folder.join("assets")).unwrap();
    std::fs::write(folder.join("index.html"), "<!doctype html><title>Test</title>").unwrap();
    std::fs::write(folder.join("assets/app-1a2b.js"), "// line\n".repeat(2_500)).unwrap();
    std::fs::write(folder.join("assets/engine-3c4d.wasm"), "engine").unwrap();
    std::fs::write(folder.join("assets/engine-3c4d.wasm.br"), "packed").unwrap();
    folder
}

// ------------------------------------------------------------------ the interface

#[test]
fn the_door_opens_with_a_key_only() {
    let s = Server::start(&[]);
    let body = example("/v1/figures").to_string();
    let with = |headers: &[(&str, &str)]| s.ask("POST", "/v1/figures", headers, body.as_bytes());
    assert_eq!(with(&[JSON]).code(), "key");
    let wrong = with(&[JSON, ("authorization", &format!("Bearer {}", KEY.replace('4', "5")))]);
    assert_eq!((wrong.status, wrong.headers["www-authenticate"].as_str(), wrong.code().as_str()), (401, "Bearer", "key"));
    assert_eq!(with(&[JSON, ("authorization", &format!("Bearer {}", &KEY[..20]))]).status, 401);
    assert_eq!(with(&[JSON, ("authorization", KEY)]).status, 401);
    let right = with(&[JSON, ("authorization", &format!("bearer {KEY}"))]);
    assert_eq!(right.status, 200);

    // The log knows who asked and what for, but neither the key nor the goods.
    std::thread::sleep(Duration::from_millis(100));
    let log = s.log.lock().unwrap().clone();
    let line: Value = log
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .find(|l| l["id"] == right.headers["x-request-id"])
        .expect("a line for the request");
    assert_eq!((&line["route"], &line["status"], &line["key"]), (&json!("/v1/figures"), &json!(200), &json!("depo")));
    assert!(!log.contains(&KEY[..8]) && !log.contains("Washing"));

    let closed = Server::start(&[("LOADPLAN_API_KEYS", "")]);
    let answer = closed.ask("POST", "/v1/figures", &[JSON, ("authorization", &format!("Bearer {KEY}"))], body.as_bytes());
    assert_eq!((answer.status, answer.code().as_str()), (403, "closed"));
}

/// Sends every example, reads the answer with the schema and looks at the plan itself.
#[test]
fn answers_are_what_the_document_says() {
    let s = Server::start(&[]);
    let doc = document();
    assert_eq!(s.ask("GET", "/openapi.json", &[], b"").json(), doc);
    assert_eq!(doc["info"]["version"], env!("CARGO_PKG_VERSION"));
    for (path, operations) in doc["paths"].as_object().unwrap() {
        for (method, operation) in operations.as_object().unwrap() {
            let schema = |of: &Value| of["content"]["application/json"]["schema"].clone();
            let ask = operation["requestBody"]["content"]["application/json"]["example"].clone();
            if !ask.is_null() {
                check(&doc, &schema(&operation["requestBody"]), &ask, "example").unwrap();
            }
            let answer = if ask.is_null() { s.ask(&method.to_uppercase(), path, &[], b"") } else { s.call(path, &ask) };
            assert_eq!(answer.status, 200, "{path}: {}", answer.text());
            if path != "/openapi.json" {
                check(&doc, &schema(&operation["responses"]["200"]), &answer.json(), path).unwrap();
            }
        }
    }
    // Every answer that says no has the same form.
    for no in [
        s.call("/v1/plan", &json!({})),
        s.call("/v1/nothing", &json!({})),
        s.ask("GET", "/v1/plan", &[("authorization", &format!("Bearer {KEY}"))], b""),
    ] {
        check(&doc, &doc["components"]["schemas"]["Error"], &no.json(), "error").unwrap();
        assert!(no.status >= 400);
    }
}

#[test]
fn a_plan_holds_what_was_ordered() {
    let s = Server::start(&[]);
    let ask = example("/v1/plan");
    let answer = s.call("/v1/plan", &ask).json();
    let load: Load = serde_json::from_value(ask["load"].clone()).unwrap();
    let plan: Plan = serde_json::from_value(answer["plan"].clone()).unwrap();
    let mut left: Vec<i64> = load.items.iter().map(|i| i64::from(i.qty)).collect();
    plan.left.iter().for_each(|l| left[l.item as usize] -= i64::from(l.qty));
    for v in &plan.vehicles {
        let inner = load.fleet[v.fleet as usize].vehicle.inner;
        for (i, g) in v.groups.iter().enumerate() {
            left[g.item as usize] -= i64::from(g.count());
            let (from, to) = (g.pos, std::array::from_fn::<i32, 3, _>(|k| g.pos[k] + g.dim()[k]));
            assert!((0..3).all(|k| from[k] >= 0 && to[k] <= inner[k]), "group {i} sticks out");
            for h in &v.groups[..i] {
                assert!((0..3).any(|k| h.pos[k] >= to[k] || h.pos[k] + h.dim()[k] <= from[k]), "group {i} overlaps");
            }
        }
        // The same vehicle sent back gives the same figures.
        let figures = s.call("/v1/figures", &json!({ "load": ask["load"], "vehicle": v })).json();
        assert_eq!((figures["pieces"].as_u64(), figures["weight"].as_f64()), (Some(u64::from(v.stats.pieces)), Some(v.stats.weight)));
    }
    assert!(left.iter().all(|&n| n == 0), "{left:?}");
}

/// Blocks that are loaded already stay where they are, and count.
#[test]
fn a_plan_can_begin_with_loaded_vehicles() {
    let s = Server::start(&[]);
    let mut ask = example("/v1/plan");
    // Not where the planner would have put it: 40 cartons in the middle of the trailer.
    let block = json!({ "item": 0, "pos": [6000, 800, 0], "unit": [600, 400, 350], "n": [5, 2, 4] });
    let other = json!({ "item": 1, "pos": [0, 0, 0], "unit": [600, 400, 300], "n": [2, 2, 2] });
    ask["loaded"] = json!([{ "fleet": 0, "groups": [block] }, { "fleet": 0, "groups": [other] }]);
    let plan = s.call("/v1/plan", &ask).json()["plan"].clone();
    let holds = |v: usize, group: &Value| plan["vehicles"][v]["groups"].as_array().unwrap().contains(group);
    assert!(holds(0, &block) && holds(1, &other), "{plan}");
    let found = s.call("/v1/check", &json!({ "load": ask["load"], "plan": plan })).json();
    assert_eq!((&found["faults"], &found["counts"][0]["loaded"]), (&json!([]), &json!(180)));

    let refuses = |ask: &Value, loaded: Value, place: &str| {
        let e = s.call("/v1/plan", &set(ask.clone(), "/loaded", loaded)).json()["error"].clone();
        assert_eq!((e["code"].as_str(), e["path"].as_str()), (Some("input"), Some(place)), "{e}");
    };
    refuses(&ask, json!([{ "fleet": 3, "groups": [] }]), "loaded[0].fleet");
    refuses(
        &ask,
        json!([{ "fleet": 0, "groups": [] }, { "fleet": 0, "groups": [set(block.clone(), "/item", json!(9))] }]),
        "loaded[1].groups[0].item",
    );
    refuses(&ask, json!([{ "fleet": 0, "groups": [set(block.clone(), "/pos/0", json!(-1))] }]), "loaded[0].groups[0].pos[0]");
    refuses(&ask, json!([{ "fleet": 0, "groups": vec![block.clone(); 5] }]), "loaded[0].groups[4].n");
    // Blocks on one spot are named pair by pair in the answer, so their number is bounded.
    let one_piece = set(block.clone(), "/n", json!([1, 1, 1]));
    let pile = set(set(ask.clone(), "/load/items/0/qty", json!(500)), "/loaded", json!([{ "fleet": 0, "groups": vec![one_piece; 300] }]));
    let e = s.call("/v1/plan", &pile).json()["error"].clone();
    assert_eq!((e["code"].as_str(), e["path"].as_str()), (Some("limit"), Some("loaded[0].groups")), "{e}");
    let one = set(ask, "/load/fleet/0/count", json!(1));
    refuses(&one, json!([{ "fleet": 0, "groups": [] }, { "fleet": 0, "groups": [] }]), "loaded[1].fleet");
}

/// The checker finds nothing in a plan of this server, and every change that breaks it.
#[test]
fn the_check_trusts_nobody() {
    let (s, doc) = (Server::start(&[]), document());
    let load = example("/v1/plan")["load"].clone();
    let plan = s.call("/v1/plan", &example("/v1/plan")).json()["plan"].clone();
    let look = |plan: &Value| {
        let answer = s.call("/v1/check", &json!({ "load": load, "plan": plan }));
        assert_eq!(answer.status, 200, "{}", answer.text());
        let found = answer.json();
        check(&doc, &json!({ "$ref": "#/components/schemas/CheckAnswer" }), &found, "answer").unwrap();
        found
    };
    let fine = look(&plan);
    assert_eq!((&fine["ok"], &fine["faults"]), (&json!(true), &json!([])));
    assert_eq!(fine["vehicles"][0], plan["vehicles"][0]["stats"]["issues"]);
    let sum = |found: &Value, what: &str| found["counts"].as_array().unwrap().iter().map(|c| c[what].as_u64().unwrap()).sum::<u64>();
    assert_eq!((sum(&fine, "ordered"), sum(&fine, "loaded"), sum(&fine, "left")), (306, 306, 0));

    let first = plan["vehicles"][0]["groups"][0].clone();
    let changed = |pointer: &str, to: Value| look(&set(plan.clone(), pointer, to));
    let codes = |found: &Value| {
        found["vehicles"][0].as_array().unwrap().iter().map(|i| i["code"].as_str().unwrap().to_string()).collect::<Vec<_>>()
    };
    // Beside the wall.
    let out = changed("/vehicles/0/groups/0/pos/1", json!(first["pos"][1].as_i64().unwrap() - 50));
    assert!(out["ok"] == json!(false) && codes(&out).contains(&"outside".into()), "{out}");
    // The same block twice.
    let mut twice = plan.clone();
    twice["vehicles"][0]["groups"].as_array_mut().unwrap().push(first.clone());
    let twice = look(&twice);
    assert!(codes(&twice).contains(&"overlap".into()) && codes(&twice).contains(&"tooMany".into()));
    let kinds =
        |found: &Value| found["faults"].as_array().unwrap().iter().map(|f| f["type"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    assert!(kinds(&twice).contains(&"count".into()) && kinds(&twice).contains(&"figure".into()));
    // Figures that are not what the goods add up to; without figures there is nothing to compare.
    let heavy = changed("/vehicles/0/stats/weight", json!(1.0));
    assert_eq!((kinds(&heavy), &heavy["faults"][0]["name"], &heavy["ok"]), (vec!["figure".into()], &json!("weight"), &json!(false)));
    let mut bare = plan.clone();
    bare["vehicles"][0].as_object_mut().unwrap().remove("stats");
    bare.as_object_mut().unwrap().remove("left");
    assert_eq!(look(&bare)["ok"], true);
    // Goods that are said to be too big and are not.
    assert_eq!(kinds(&changed("/left", json!([{ "item": 0, "qty": 1, "reason": "tooBig" }]))), ["reason", "count"]);
    // More vehicles than there are.
    let one = set(load.clone(), "/fleet/0/count", json!(0));
    let answer = s.call("/v1/check", &json!({ "load": one, "plan": plan })).json();
    assert_eq!(kinds(&answer), ["fleet"]);

    // The figures of one vehicle say the same about it.
    let ask = json!({ "load": load, "vehicle": set(plan["vehicles"][0].clone(), "/groups/0/pos/1", json!(-50)) });
    assert!(s.call("/v1/figures", &ask).json()["issues"].as_array().unwrap().iter().any(|i| i["code"] == "outside"));
}

/// What is suggested fits together with what is there, and can be loaded.
#[test]
fn a_vehicle_filled_up_is_still_in_order() {
    let s = Server::start(&[]);
    let mut ask = example("/v1/fill-up");
    let answer = s.call("/v1/fill-up", &ask).json();
    let kinds = answer["kinds"].as_array().unwrap();
    assert_eq!(kinds.iter().map(|k| k["item"].as_u64().unwrap()).collect::<Vec<_>>(), [0, 1]);
    for take in [json!([kinds[0]]), json!([kinds[1]]), answer["mixed"].clone()] {
        let mut full = ask["vehicle"].clone();
        let mut load = ask["load"].clone();
        for extra in take.as_array().unwrap() {
            let (item, qty) = (extra["item"].as_u64().unwrap() as usize, extra["qty"].as_u64().unwrap());
            let count = |g: &Value| g["n"].as_array().unwrap().iter().map(|n| n.as_u64().unwrap()).product::<u64>();
            assert_eq!(extra["groups"].as_array().unwrap().iter().map(count).sum::<u64>(), qty);
            load["items"][item]["qty"] = json!(load["items"][item]["qty"].as_u64().unwrap() + qty);
            full["groups"].as_array_mut().unwrap().extend(extra["groups"].as_array().unwrap().clone());
        }
        let v = s.call("/v1/arrange", &json!({ "load": load, "vehicle": full })).json();
        let bad: Vec<&Value> =
            v["stats"]["issues"].as_array().unwrap().iter().filter(|i| i["severity"] == "error" || i["code"] == "loadOrder").collect();
        assert!(bad.is_empty(), "{bad:?}");
        let found = s.call("/v1/check", &json!({ "load": load, "plan": { "vehicles": [v] } })).json();
        assert_eq!(found["ok"], true, "{found}");
    }
    // A block that somebody pushed through the wall takes up the room inside only.
    let through = s.call("/v1/fill-up", &set(ask.clone(), "/vehicle/groups/0/n/1", json!(6)));
    assert_eq!(through.status, 200, "{}", through.text());
    // Room cut to pieces by many single blocks takes for ever, so there is a limit.
    let block = |i: i32| json!({ "item": 0, "pos": [i, 0, 0], "unit": [650, 600, 880], "n": [1, 1, 1] });
    ask["vehicle"]["groups"] = (0..1_001).map(block).collect();
    let no = s.call("/v1/fill-up", &ask);
    assert_eq!((no.status, no.code().as_str()), (422, "limit"));
}

/// Three calls look at the same cartons in different ways and have to agree.
#[test]
fn advice_on_cartons_adds_up() {
    let s = Server::start(&[]);
    let ask = example("/v1/best-changes");
    let of = |ask: &Value| s.call("/v1/capacity", ask).json();
    let today = of(&ask);
    let count = |g: &Value| g["n"].as_array().unwrap().iter().map(|n| n.as_u64().unwrap()).product::<u64>();
    assert_eq!(today["layout"].as_array().unwrap().iter().map(count).sum::<u64>(), today["count"].as_u64().unwrap());

    let best = s.call("/v1/best-changes", &ask).json();
    let changes = best["changes"].as_array().unwrap();
    assert_eq!((&best["count"], &best["limitedByWeight"], changes.len() <= 3), (&today["count"], &json!(false), true));
    assert!(!changes.is_empty());
    for c in changes {
        assert_eq!(of(&set(ask.clone(), "/carton/size", c["size"].clone()))["count"], c["count"]);
        assert_eq!(c["gain"].as_u64().unwrap() + today["count"].as_u64().unwrap(), c["count"].as_u64().unwrap());
    }

    let ask = set(ask, "/sweep", json!({ "range": 10, "step": 5, "volume": [-1, 1] }));
    let map = s.call("/v1/carton-map", &ask).json();
    let cells = map["cells"].as_array().unwrap();
    assert_eq!((map["side"].as_u64(), cells.len(), &cells[12]["count"]), (Some(5), 25, &today["count"]));
    assert_eq!(
        (&cells[0]["size"], &cells[1]["size"], &cells[5]["size"]),
        (&json!([590, 390, 350]), &json!([590, 395, 350]), &json!([595, 390, 350]))
    );
    for c in cells {
        assert_eq!(of(&set(ask.clone(), "/carton/size", c["size"].clone()))["count"], c["count"]);
    }

    // Where weight sets the limit no size helps, and a carton that does not fit has none.
    let heavy = s.call("/v1/best-changes", &set(ask.clone(), "/carton/weight", json!(60))).json();
    assert_eq!((&heavy["limitedByWeight"], &heavy["changes"]), (&json!(true), &json!([])));
    let large = s.call("/v1/best-changes", &set(ask, "/carton/size", json!([600, 3000, 3000]))).json();
    assert_eq!((&large["count"], &large["changes"]), (&json!(0), &json!([])));
}

/// The straps are counted for the whole journey, and what helps is named.
#[test]
fn securing_looks_at_every_stop() {
    let s = Server::start(&[]);
    let ask = example("/v1/secure");
    let a = s.call("/v1/secure", &ask).json();
    let states = a["states"].as_array().unwrap();
    assert_eq!(
        states.iter().map(|s| (&s["after"], &s["groups"])).collect::<Vec<_>>(),
        [(&json!(0), &json!([0, 1, 2])), (&json!(1), &json!([0]))]
    );
    assert_eq!(a["most"].as_u64(), states.iter().map(|s| s["count"].as_u64().unwrap()).max());
    assert_eq!((&a["rules"], &a["walls"]["id"], &a["ft"]), (&json!("en"), &json!("tiltL"), &json!(500.0)));
    // Curtains hold nothing, so the goods need straps, and rubber mats save some of them.
    assert!(a["most"].as_u64() > Some(0));
    let mats = s.call("/v1/secure", &set(ask, "/options/mats", json!("floor"))).json();
    assert!(mats["most"].as_u64() < a["most"].as_u64());
}

/// The web app knows refrigerated bodies by their looks. A load that comes from there gets the
/// same answer here.
#[test]
fn refrigerated_bodies_have_a_floor_of_their_own() {
    let s = Server::start(&[]);
    let mut ask = example("/v1/secure");
    ask["options"].as_object_mut().unwrap().remove("floor");
    let floor = |ask: &Value| s.call("/v1/secure", ask).json()["floor"].clone();
    assert_eq!(floor(&ask), "plywood");
    ask["load"]["fleet"][0]["vehicle"]["look"] = json!("reefer");
    assert_eq!(floor(&ask), "aluminium");
    ask["options"]["floor"] = json!("steel");
    assert_eq!(floor(&ask), "steel");
}

/// Goods, vehicles and wishes that bring out the parts of the answer the example does not have.
#[test]
fn rarer_parts_of_securing_are_described_too() {
    let (s, doc, ask) = (Server::start(&[]), document(), example("/v1/secure"));
    let goods = |x: i32, n: [i32; 3], h: i32| json!([{ "item": 0, "pos": [x, 0, 0], "unit": [1200, 800, h], "n": n }]);
    let soft = json!({ "name": "Cartons", "size": [1200, 800, 500], "weight": 900, "qty": 12, "topLoad": 300, "kind": "carton" });
    let mut seen = String::new();
    for changes in [
        json!({ "/vehicle/groups": goods(1000, [2, 3, 1], 1000), "/options/loops": 2 }),
        json!({ "/vehicle/groups": goods(5000, [1, 1, 1], 1000), "/options/clean": false }),
        json!({ "/vehicle/groups": goods(0, [2, 3, 2], 500), "/load/items/0": soft }),
        json!({ "/load/fleet/0/vehicle/kind": "container", "/options/walls": "", "/options/legs": ["seaC", "rail"] }),
        json!({ "/vehicle/groups": goods(5000, [1, 1, 1], 1000), "/load/items/0/weight": 5000, "/options/frame": true }),
    ] {
        let ask = changes.as_object().unwrap().iter().fold(ask.clone(), |a, (at, to)| set(a, at, to.clone()));
        let answer = s.call("/v1/secure", &ask).json();
        check(&doc, &json!({ "$ref": "#/components/schemas/Securing" }), &answer, "answer").unwrap();
        seen += &answer.to_string();
    }
    for part in
        [r#""loops":[{"#, r#""cross":[{"#, r#""notes":[{"#, r#""kind":"upper""#, r#""fs":null"#, r#""frame":true"#, r#""code":"beside""#]
    {
        assert!(seen.contains(part), "no answer has {part}");
    }
    assert!(seen.matches(r#""bear":"#).count() > seen.matches(r#""bear":null"#).count());
}

/// The document names every field the engine knows, says rightly which ones may be left out
/// and what they are then.
#[test]
fn the_document_follows_the_engine() {
    let doc = document();
    let paths: Vec<&String> = doc["paths"].as_object().unwrap().keys().filter(|p| p.starts_with("/v1/")).collect();
    assert_eq!(paths.len(), 9);
    for path in paths {
        match example(path) {
            ask if ask["load"].is_object() => follows::<Load>("Load", &ask["load"]),
            ask => follows::<Carton>("Carton", &ask["carton"]),
        }
    }
    follows::<Loaded>("Arrangement", &example("/v1/figures")["vehicle"]);
    follows::<Options>("SecureOptions", &example("/v1/secure")["options"]);
    follows::<Sweep>("Sweep", &example("/v1/best-changes")["sweep"]);
    let names = |field: &str| &doc["components"]["schemas"]["SecureOptions"]["properties"][field]["enum"];
    let table = |ids: Vec<&str>| json!([vec!["", "own"], ids].concat());
    assert_eq!(names("walls"), &table(WALLS.iter().map(|w| w.id).collect()));
    assert_eq!(names("pair"), &table(PAIRS.iter().map(|p| p.id).collect()));
}

fn follows<T: DeserializeOwned + Serialize>(name: &str, example: &Value) {
    let (doc, schema) = (document(), json!({ "$ref": format!("#/components/schemas/{name}") }));
    let read = |v: &Value| serde_json::from_value::<T>(v.clone());
    // Written back by the engine, all optional fields are there.
    let full = serde_json::to_value(read(example).unwrap()).unwrap();
    check(&doc, &schema, &full, name).unwrap();
    leave_out(&doc, &schema, &full, "", &mut |pointer, required, usual| {
        let (parent, field) = pointer.rsplit_once('/').unwrap();
        let mut without = full.clone();
        without.pointer_mut(parent).unwrap().as_object_mut().unwrap().remove(field);
        match (read(&without), required) {
            (Err(_), true) => {}
            (Ok(v), false) => {
                let got = serde_json::to_value(v).unwrap().pointer(pointer).cloned().unwrap();
                assert!(alike(&got, usual), "{pointer}: left out it is {got}, openapi.json says {usual}");
            }
            (Ok(_), true) => panic!("{pointer} is not required"),
            (Err(e), false) => panic!("{pointer} is required: {e}"),
        }
    });
}

/// Visits every field of `value` with what the schema says about leaving it out.
fn leave_out(doc: &Value, schema: &Value, value: &Value, at: &str, visit: &mut dyn FnMut(&str, bool, &Value)) {
    let mut s = schema;
    while let Some(r) = s["$ref"].as_str() {
        s = doc.pointer(&r[1..]).unwrap();
    }
    if let Some(all) = s["oneOf"].as_array() {
        s = all
            .iter()
            .map(|o| doc.pointer(&o["$ref"].as_str().unwrap()[1..]).unwrap())
            .find(|o| o["properties"]["type"]["const"] == value["type"])
            .unwrap();
    }
    for (name, v) in value.as_object().into_iter().flatten() {
        let field = &s["properties"][name];
        let target = field["$ref"].as_str().map_or(field, |r| doc.pointer(&r[1..]).unwrap());
        let usual = field.get("default").or(target.get("default")).unwrap_or(&Value::Null);
        visit(&format!("{at}/{name}"), s["required"].as_array().is_some_and(|r| r.contains(&json!(name))), usual);
        leave_out(doc, field, v, &format!("{at}/{name}"), visit);
    }
    if let Some(v) = value.get(0) {
        leave_out(doc, &s["items"], v, &format!("{at}/0"), visit);
    }
}

/// Equal, with 0 and 0.0 being the same.
fn alike(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Object(x), Value::Object(y)) => x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| alike(v, w))),
        _ => a == b || a.as_f64().is_some_and(|x| b.as_f64() == Some(x)),
    }
}

#[test]
fn refuses_what_it_cannot_take() {
    let s = Server::start(&[
        ("LOADPLAN_MAX_KB", "64"),
        ("LOADPLAN_MAX_VEHICLES", "2"),
        ("LOADPLAN_MAX_ITEMS", "50"),
        ("LOADPLAN_MAX_PIECES", "5000"),
    ]);
    // A number too large to be read is not "too many entries".
    let huge = br#"{"load":{"items":[{"name":"a","size":[1e999,1,1],"weight":1,"qty":1}]}}"#;
    let e = s.ask("POST", "/v1/plan", &[JSON, ("authorization", &format!("Bearer {KEY}"))], huge).json()["error"].clone();
    assert!(e["path"] == "load.items[0].size[0]" && e["message"].as_str().is_some_and(|m| m.contains("out of range")), "{e}");
    let plan = example("/v1/plan");
    let figures = example("/v1/figures");
    let vehicle = "/load/fleet/0/vehicle";
    let expect = |path: &str, body: &Value, status: u16, code: &str, place: &str| {
        let a = s.call(path, body);
        let e = &a.json()["error"];
        assert_eq!((a.status, e["code"].as_str(), e["path"].as_str().unwrap_or("")), (status, Some(code), place), "{e}");
    };
    // Values that make no sense, with the place where they are.
    for (pointer, value, place) in [
        ("/seconds", json!(0), "seconds"),
        ("/seconds", json!("2"), "seconds"),
        ("/load/items", json!([]), "load.items"),
        ("/load/items/0/size/1", json!(0), "load.items[0].size[1]"),
        ("/load/items/0/size", json!([600.5, 400, 350]), "load.items[0].size[0]"),
        ("/load/items/0/size", json!([600, 400]), "load.items[0].size"),
        ("/load/items/0/size", json!([600, 400, 350, 1]), "load.items[0].size"),
        ("/load/items/1/weight", json!(-1), "load.items[1].weight"),
        ("/load/items/1/qty", json!(1e9 as u64), "load.items[1].qty"),
        ("/load/items/2/stop", json!(2), "load.items[2].stop"),
        ("/load/items/0/turn", json!("sideways"), "load.items[0].turn"),
        ("/load/fleet", json!([]), "load.fleet"),
        ("/load/rules/gap", json!(i32::MAX), "load.rules.gap"),
        ("/load/rules/support", json!(0.4), "load.rules.support"),
        ("/load/rules/level", json!(101), "load.rules.level"),
        (&format!("{vehicle}/inner/0"), json!(-13610), "load.fleet[0].vehicle.inner[0]"),
        (&format!("{vehicle}/payload"), json!(0), "load.fleet[0].vehicle.payload"),
        (&format!("{vehicle}/blocked"), json!([[0, 0, 0, i32::MAX, 1, 1]]), "load.fleet[0].vehicle.blocked[0][3]"),
        (&format!("{vehicle}/axles/group"), json!(1668), "load.fleet[0].vehicle.axles.group"),
        (&format!("{vehicle}/axles/wheelbase"), json!(0), "load.fleet[0].vehicle.axles.wheelbase"),
        (&format!("{vehicle}/axles/leastDrive"), json!(25), "load.fleet[0].vehicle.axles.leastDrive"),
        // Over the limit of the drive axle with nothing on board.
        (&format!("{vehicle}/axles/tareDrive"), json!(11_500), "load.fleet[0].vehicle.axles"),
    ] {
        expect("/v1/plan", &set(plan.clone(), pointer, value), 422, "input", place);
    }
    for (pointer, value, place) in [
        ("/vehicle/fleet", json!(1), "vehicle.fleet"),
        ("/vehicle/groups/0/item", json!(7), "vehicle.groups[0].item"),
        ("/vehicle/groups/0/n", json!([0, 1, 1]), "vehicle.groups[0].n[0]"),
        ("/vehicle/groups/0/pos/0", json!(i32::MIN), "vehicle.groups[0].pos[0]"),
        ("/vehicle/groups/0/unit/2", json!(i32::MAX), "vehicle.groups[0].unit[2]"),
        ("/vehicle/groups/0/n", json!([1, 1, 900]), "vehicle.groups[0].n[2]"),
    ] {
        expect("/v1/figures", &set(figures.clone(), pointer, value), 422, "input", place);
    }
    let checked = example("/v1/check");
    for (pointer, value, place) in [
        ("/plan/vehicles/0/fleet", json!(4), "plan.vehicles[0].fleet"),
        ("/plan/vehicles/0/groups/0/item", json!(1), "plan.vehicles[0].groups[0].item"),
        ("/plan/vehicles/0/groups/0/n/1", json!(0), "plan.vehicles[0].groups[0].n[1]"),
        ("/plan/left", json!([{ "item": 1, "qty": 1, "reason": "noRoom" }]), "plan.left[0].item"),
        ("/plan/left", json!([{ "item": 0, "qty": 1, "reason": "noTime" }]), "plan.left[0].reason"),
        ("/load/items/0/weight", json!(-2), "load.items[0].weight"),
    ] {
        expect("/v1/check", &set(checked.clone(), pointer, value), 422, "input", place);
    }
    let cartons = example("/v1/best-changes");
    for (pointer, value, place) in [
        ("/carton/size/2", json!(0), "carton.size[2]"),
        ("/carton/weight", json!(-1), "carton.weight"),
        ("/vehicle/inner/0", json!(0), "vehicle.inner[0]"),
        (
            "/vehicle/axles",
            json!({ "type": "rigid", "front": 0, "rear": 5000, "tareFront": 5000, "tareRear": 4000, "maxFront": 4000, "maxRear": 9000, "maxGross": 12000 }),
            "vehicle.axles",
        ),
        ("/rules", json!({ "gap": -1 }), "rules.gap"),
        ("/sweep/range", json!(-5), "sweep.range"),
        ("/sweep/step", json!(0), "sweep.step"),
        ("/sweep/volume", json!([0.1, 0.0]), "sweep.volume[1]"),
        ("/top", json!(0), "top"),
    ] {
        expect("/v1/best-changes", &set(cartons.clone(), pointer, value), 422, "input", place);
    }
    expect("/v1/carton-map", &set(cartons.clone(), "/sweep", json!({ "range": 1000, "step": 1 })), 422, "limit", "sweep.range");
    expect("/v1/capacity", &set(cartons, "/carton/size", json!([10, 10, 10])), 422, "limit", "carton.size");
    let secure = example("/v1/secure");
    for (pointer, value, place) in [
        ("/options/walls", json!("tent"), "options.walls"),
        ("/options/pair", json!("ice"), "options.pair"),
        ("/options/legs", json!(["road", "air"]), "options.legs[1]"),
        ("/options/side", json!(40), "options.side"),
        ("/options/stf", json!(0), "options.stf"),
        ("/options/mu", json!(1.5), "options.mu"),
        ("/options/loops", json!(3), "options.loops"),
        ("/vehicle/groups/0/item", json!(7), "vehicle.groups[0].item"),
    ] {
        expect("/v1/secure", &set(secure.clone(), pointer, value), 422, "input", place);
    }
    // More than the server is set up for.
    let item = &plan["load"]["items"][0];
    expect("/v1/plan", &set(plan.clone(), "/load/items", json!(vec![item; 51])), 422, "limit", "load.items");
    expect("/v1/plan", &set(plan.clone(), "/load/items/0/qty", json!(5001)), 422, "limit", "load.items");
    expect("/v1/plan", &set(plan.clone(), "/load/items/0/size", json!([1000, 1000, 1000])), 422, "limit", "load");
    expect("/v1/figures", &set(figures.clone(), "/vehicle/groups/0/n", json!([20, 20, 20])), 422, "limit", "vehicle.groups");
    let large = s.call("/v1/plan", &json!({ "load": "x".repeat(70_000) }));
    assert_eq!((large.status, large.code().as_str()), (413, "tooLarge"));
    // Not JSON at all.
    let raw = |headers: &[(&str, &str)], body: &[u8]| {
        let key = format!("Bearer {KEY}");
        let a = s.ask("POST", "/v1/plan", &[headers, &[("authorization", &key)]].concat(), body);
        (a.status, a.code())
    };
    assert_eq!(raw(&[JSON], b"{\"load\":"), (400, "json".into()));
    assert_eq!(raw(&[JSON], b"{} {}"), (422, "input".into()));
    assert_eq!(raw(&[JSON], b"\xff\xfe"), (400, "json".into()));
    assert_eq!(raw(&[JSON], "[".repeat(5_000).as_bytes()).0, 422);
    assert_eq!(raw(&[("content-type", "text/plain")], b"{}"), (415, "mediaType".into()));
}

fn slow_plan(seconds: f64) -> Value {
    // More goods than the one vehicle takes: the search has no natural end.
    let v = set(example("/v1/plan"), "/seconds", json!(seconds));
    set(set(v, "/load/fleet/0/count", json!(1)), "/load/items/0/qty", json!(1_000))
}

/// Waits until so many plans are running.
fn until(s: &Server, plans: u64) {
    let begun = Instant::now();
    while s.ask("GET", "/health", &[], b"").json()["plans"]["running"] != plans {
        assert!(begun.elapsed() < Duration::from_secs(20), "never {plans} running");
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn sends_the_rest_away_when_all_places_are_taken() {
    let s = Server::start(&[("LOADPLAN_PARALLEL", "1"), ("LOADPLAN_QUEUE", "0")]);
    let body = slow_plan(30.0).to_string();
    // A client that asks and then hangs up.
    let mut first = TcpStream::connect(&s.at).unwrap();
    write!(first, "POST /v1/plan HTTP/1.1\r\nhost: test\r\nauthorization: Bearer {KEY}\r\ncontent-type: application/json\r\ncontent-length: {}\r\n\r\n{body}", body.len()).unwrap();
    until(&s, 1);
    let second = s.call("/v1/plan", &slow_plan(1.0));
    assert_eq!((second.status, second.code().as_str(), second.headers["retry-after"].as_str()), (503, "busy", "5"));
    // Small questions do not wait behind long plans.
    assert_eq!(s.call("/v1/figures", &example("/v1/figures")).status, 200);
    drop(first);
    until(&s, 0);
    assert_eq!(s.call("/v1/plan", &slow_plan(0.5)).status, 200);
}

#[test]
fn long_wishes_are_cut_to_the_limit() {
    let s = Server::start(&[("LOADPLAN_MAX_SECONDS", "4")]);
    let begun = Instant::now();
    let answer = s.call("/v1/plan", &slow_plan(900.0));
    assert_eq!(answer.status, 200, "{}", answer.text());
    assert!(begun.elapsed() < Duration::from_secs(20));
    assert_eq!(answer.json()["search"]["finished"], false);
}

/// Advice that takes too long is not given half.
#[test]
fn long_questions_end_at_the_limit_too() {
    let s = Server::start(&[("LOADPLAN_MAX_SECONDS", "1")]);
    let mut ask = example("/v1/carton-map");
    let arches: Vec<Value> = (0..24).map(|i| json!([500 * i, if i % 2 == 0 { 0 } else { 2100 }, 0, 400, 250, 300])).collect();
    ask["vehicle"]["blocked"] = json!(arches);
    ask["carton"] = json!({ "size": [70, 60, 50], "weight": 0.01, "turn": "any" });
    ask["sweep"] = json!({ "range": 20, "step": 1, "volume": [-1, 10] });
    let begun = Instant::now();
    let answer = s.call("/v1/carton-map", &ask);
    assert_eq!((answer.status, answer.code().as_str()), (422, "unfinished"), "{}", answer.text());
    assert!(begun.elapsed() < Duration::from_secs(15));
    assert_eq!(s.ask("GET", "/health", &[], b"").json()["plans"]["running"], 0);
}

#[test]
fn a_short_wish_still_brings_a_plan() {
    let s = Server::start(&[]);
    let answer = s.call("/v1/plan", &slow_plan(0.001));
    assert_eq!(answer.status, 200, "{}", answer.text());
    assert!(!answer.json()["plan"]["vehicles"].as_array().unwrap().is_empty());
}

#[cfg(unix)]
#[test]
fn running_plans_are_answered_before_the_end() {
    let mut s = Server::start(&[]);
    let id = s.child.id().to_string();
    let answer = std::thread::scope(|t| {
        let ask = t.spawn(|| s.call("/v1/plan", &slow_plan(50.0)));
        until(&s, 1);
        std::thread::sleep(Duration::from_secs(3));
        assert!(std::process::Command::new("kill").args(["-TERM", &id]).status().unwrap().success());
        ask.join().unwrap()
    });
    assert_eq!(answer.status, 200, "{}", answer.text());
    assert!(!answer.json()["plan"]["vehicles"].as_array().unwrap().is_empty());
    assert!(answer.json()["search"]["seconds"].as_f64().unwrap() < 30.0);
    assert!(s.child.wait().unwrap().success());
}

#[test]
fn a_wrong_setting_keeps_it_from_starting() {
    let out = std::process::Command::new(env!("CARGO_BIN_EXE_loadplan-server")).env("LOADPLAN_LISTEN", "nowhere").output().unwrap();
    assert!(!out.status.success() && String::from_utf8_lossy(&out.stderr).contains("LOADPLAN_LISTEN"));
}

#[test]
fn asks_itself_how_it_is() {
    let s = Server::start(&[]);
    let ask = |at: &str| {
        std::process::Command::new(env!("CARGO_BIN_EXE_loadplan-server"))
            .arg("health")
            .env("LOADPLAN_LISTEN", at)
            .output()
            .unwrap()
            .status
            .success()
    };
    assert!(ask(&s.at));
    let port = s.at.rsplit(':').next().unwrap();
    assert!(ask(&format!("0.0.0.0:{port}")));
    assert!(!ask("127.0.0.1:1"));
}
