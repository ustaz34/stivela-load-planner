//! The HTTP interface: who may come in, how many at a time, and how the work gets from JSON
//! to the engine and back.

use crate::VERSION;
use crate::config::Config;
use crate::fault::Fault;
use crate::limits::Limits;
use crate::log::log;
use crate::ops::{self, Job};
use crate::site::{Site, accepts, gzip};
use axum::Router;
use axum::body::{Body, Bytes};
use axum::extract::{Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header};
use axum::middleware::{Next, from_fn_with_state, map_response};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use http_body_util::LengthLimitError;
use serde::Serialize;
use serde::de::{DeserializeOwned, IgnoredAny};
use serde_json::json;
use std::error::Error;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use subtle::ConstantTimeEq;
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

/// Exactly what the program needs: its own scripts and workers, its WebAssembly engine, and
/// pictures and films it makes itself. No other host, and no page around it.
pub const POLICY: &str = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self'; font-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/// How long a client may take to send its request.
const SENDING: Duration = Duration::from_secs(30);

/// How long a request waits for a free place. Together with the longest search it has to stay
/// below the time after which the proxy gives up (deploy/nginx).
const PATIENCE: Duration = Duration::from_secs(20);

/// Name for the log, secret for the door.
pub struct Key {
    pub name: String,
    pub secret: String,
}

/// Work of one kind: `seats` run at the same time, some more wait in `line` for a while, the
/// rest is sent away.
struct Lane {
    seats: Arc<Semaphore>,
    line: Arc<Semaphore>,
    size: usize,
    patience: Duration,
}

impl Lane {
    fn new(seats: usize, waiting: usize, patience: Duration) -> Self {
        Self { seats: Arc::new(Semaphore::new(seats)), line: Arc::new(Semaphore::new(seats + waiting)), size: seats, patience }
    }

    fn enter(&self) -> Result<OwnedSemaphorePermit, Fault> {
        self.line.clone().try_acquire_owned().map_err(|_| Fault::busy())
    }

    async fn sit(&self) -> Result<OwnedSemaphorePermit, Fault> {
        match tokio::time::timeout(self.patience, self.seats.clone().acquire_owned()).await {
            Ok(Ok(seat)) => Ok(seat),
            _ => Err(Fault::busy()),
        }
    }
}

pub struct App {
    keys: Vec<Key>,
    limits: Limits,
    threads: u64,
    site: Site,
    plans: Lane,
    quick: Lane,
    stopping: AtomicBool,
    started: u64,
    requests: AtomicU64,
}

impl App {
    pub fn new(config: Config, site: Site) -> Arc<Self> {
        Arc::new(Self {
            plans: Lane::new(config.parallel, config.queue, PATIENCE),
            quick: Lane::new(config.cores, 8 * config.cores, PATIENCE),
            keys: config.keys,
            limits: config.limits,
            threads: config.threads as u64,
            site,
            stopping: AtomicBool::new(false),
            started: SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs(),
            requests: AtomicU64::new(0),
        })
    }

    /// Running searches end at once and answer with the best plan they have.
    pub fn stop(&self) {
        self.stopping.store(true, Relaxed);
    }

    pub fn router(self: Arc<Self>) -> Router {
        // A new address takes three steps: a function in ops.rs, a line here, and its description
        // in openapi.json. tests/http.rs checks that the three agree. Whatever keeps several
        // threads busy waits in line with the plans; the rest must not wait behind them.
        let api = Router::new()
            .route("/v1/plan", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.plans, ops::plan).await }))
            .route("/v1/check", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.quick, ops::check).await }))
            .route("/v1/figures", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.quick, ops::figures).await }))
            .route("/v1/arrange", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.quick, ops::arrange).await }))
            .route("/v1/secure", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.quick, ops::secure).await }))
            .route("/v1/fill-up", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.plans, ops::fill_up).await }))
            .route("/v1/capacity", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.quick, ops::capacity).await }))
            .route("/v1/carton-map", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.plans, ops::carton_map).await }))
            .route("/v1/best-changes", post(|s: State<Arc<App>>, r: Request| async { run(s.0, r, |a| &a.plans, ops::best_changes).await }))
            .route_layer(from_fn_with_state(self.clone(), door));
        Router::new()
            .merge(api)
            .route("/health", get(health))
            .route(
                "/openapi.json",
                get(|asked: HeaderMap| async move { json_answer(Bytes::from_static(include_bytes!("../openapi.json")), &asked) }),
            )
            .fallback(web)
            .method_not_allowed_fallback(|| async {
                Fault::new(StatusCode::METHOD_NOT_ALLOWED, "method", "This address does not take that method.")
            })
            .layer(map_response(guard))
            .with_state(self)
    }
}

/// Checks the key and writes one line per request.
async fn door(State(app): State<Arc<App>>, request: Request, next: Next) -> Response {
    let begun = Instant::now();
    let id = format!("{:x}-{:x}", app.started, app.requests.fetch_add(1, Relaxed));
    // Only the addresses above get here, so this is never something a customer typed.
    let route = request.uri().path().to_string();
    let key = caller(&app.keys, request.headers());
    let who = key.as_ref().ok().cloned();
    let mut answer = match key {
        Ok(_) => next.run(request).await,
        Err(fault) => fault.into_response(),
    };
    log(
        "request",
        json!({ "id": id, "route": route, "status": answer.status().as_u16(), "ms": begun.elapsed().as_millis() as u64, "key": who }),
    );
    answer.headers_mut().insert("x-request-id", HeaderValue::from_str(&id).expect("hexadecimal"));
    answer
}

/// Compares with every key in constant time, so that the answer says nothing about how close a guess was.
fn caller(keys: &[Key], headers: &HeaderMap) -> Result<String, Fault> {
    if keys.is_empty() {
        return Err(Fault::new(
            StatusCode::FORBIDDEN,
            "closed",
            "This server has no API keys, so its interface is closed. Set LOADPLAN_API_KEYS.",
        ));
    }
    let given = headers
        .get(header::AUTHORIZATION)
        .map(|v| v.as_bytes())
        .and_then(|v| v.split_at_checked(7))
        .filter(|v| v.0.eq_ignore_ascii_case(b"bearer "))
        .map_or(&b""[..], |v| v.1.trim_ascii());
    let mut found = None;
    for k in keys {
        if bool::from(k.secret.as_bytes().ct_eq(given)) {
            found = Some(&k.name);
        }
    }
    found
        .cloned()
        .ok_or_else(|| Fault::new(StatusCode::UNAUTHORIZED, "key", "Send a valid key in the header: Authorization: Bearer <key>."))
}

/// Tells the engine when nobody waits for its answer any more.
struct Gone(Arc<AtomicBool>);

impl Drop for Gone {
    fn drop(&mut self) {
        self.0.store(true, Relaxed);
    }
}

async fn run<I: DeserializeOwned + Send + 'static, O: Serialize + 'static>(
    app: Arc<App>,
    request: Request,
    lane: fn(&App) -> &Lane,
    work: fn(&Job, I) -> Result<O, Fault>,
) -> Result<Response, Fault> {
    let (head, body) = request.into_parts();
    let place = lane(&app).enter()?;
    let body = read(&head.headers, body, app.limits.body).await?;
    let seat = lane(&app).sit().await?;
    let gone = Gone(Arc::default());
    let flag = gone.0.clone();
    let text = tokio::task::spawn_blocking(move || {
        // Held until the work is really over, also when the client has hung up.
        let _held = (place, seat);
        let ask = parse(&body)?;
        let job = Job { limits: &app.limits, threads: app.threads, text: &body, gone: &flag, stopping: &app.stopping };
        serde_json::to_vec(&work(&job, ask)?).map_err(|_| Fault::internal())
    });
    let text = text.await.map_err(|_| Fault::internal())??;
    Ok(json_answer(text.into(), &head.headers))
}

async fn read(headers: &HeaderMap, body: Body, most: usize) -> Result<Bytes, Fault> {
    let kind = headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).and_then(|v| v.split(';').next()).unwrap_or("").trim();
    if !kind.eq_ignore_ascii_case("application/json") {
        return Err(Fault::new(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "mediaType",
            "Send JSON with the header: Content-Type: application/json.",
        ));
    }
    let large = || Fault::new(StatusCode::PAYLOAD_TOO_LARGE, "tooLarge", format!("A request may have {most} bytes at most."));
    if headers.get(header::CONTENT_LENGTH).and_then(|v| v.to_str().ok()?.parse::<usize>().ok()).is_some_and(|n| n > most) {
        return Err(large());
    }
    match tokio::time::timeout(SENDING, axum::body::to_bytes(body, most)).await {
        Err(_) => Err(Fault::new(StatusCode::REQUEST_TIMEOUT, "timeout", "The request did not arrive in time.")),
        Ok(Err(e)) if e.source().is_some_and(|s| s.is::<LengthLimitError>()) => Err(large()),
        Ok(Err(_)) => Err(Fault::new(StatusCode::BAD_REQUEST, "json", "The request broke off.")),
        Ok(Ok(all)) => Ok(all),
    }
}

fn parse<I: DeserializeOwned>(body: &[u8]) -> Result<I, Fault> {
    let mut from = serde_json::Deserializer::from_slice(body);
    let all = serde_path_to_error::deserialize(&mut from).map_err(|e| {
        let path = e.path().to_string();
        let e = e.into_inner();
        if e.is_data() {
            Fault::input(path, e.to_string())
        } else if serde_json::from_slice::<IgnoredAny>(body).is_ok() {
            // A fourth number where three belong counts as a fault in the text there, and so
            // does a number too large to be read.
            let what = e.to_string();
            Fault::input(path, if what.starts_with("trailing characters") { "has too many entries".into() } else { what })
        } else {
            Fault::new(StatusCode::BAD_REQUEST, "json", format!("This is not valid JSON: {e}."))
        }
    })?;
    from.end().map_err(|e| Fault::new(StatusCode::BAD_REQUEST, "json", format!("This is not valid JSON: {e}.")))?;
    Ok(all)
}

fn json_answer(text: Bytes, asked: &HeaderMap) -> Response {
    let packed = accepts(asked, "gzip").then(|| gzip(&text)).flatten();
    let mut answer = Response::new(Body::empty());
    let h = answer.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
    h.insert(header::VARY, HeaderValue::from_static("accept-encoding"));
    if packed.is_some() {
        h.insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
    }
    *answer.body_mut() = Body::from(packed.unwrap_or(text));
    answer
}

async fn health(State(app): State<Arc<App>>) -> Response {
    let running = app.plans.size - app.plans.seats.available_permits();
    let line = app.plans.line.available_permits();
    let text = json!({
        "status": "ok",
        "version": VERSION,
        "plans": { "running": running, "parallel": app.plans.size, "free": line },
        "limits": app.limits,
    });
    json_answer(text.to_string().into(), &HeaderMap::new())
}

async fn web(State(app): State<Arc<App>>, method: Method, uri: Uri, asked: HeaderMap) -> Response {
    if uri.path() == "/v1" || uri.path().starts_with("/v1/") {
        return Fault::new(StatusCode::NOT_FOUND, "notFound", "There is no such address. /openapi.json lists them all.").into_response();
    }
    app.site.answer(&method, &uri, &asked)
}

/// Headers every answer carries.
async fn guard(mut answer: Response) -> Response {
    let h = answer.headers_mut();
    for (name, value) in [
        ("content-security-policy", POLICY),
        ("x-content-type-options", "nosniff"),
        ("x-frame-options", "DENY"),
        ("referrer-policy", "no-referrer"),
        ("cross-origin-opener-policy", "same-origin"),
        ("cross-origin-resource-policy", "same-origin"),
        ("permissions-policy", "camera=(), geolocation=(), microphone=(), payment=(), usb=()"),
    ] {
        h.insert(name, HeaderValue::from_static(value));
    }
    h.entry(header::CACHE_CONTROL).or_insert(HeaderValue::from_static("no-store"));
    answer
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Config;

    /// A fault in the engine ends one request, not the server, and gives its place back.
    #[test]
    fn a_fault_ends_one_request() {
        let app = App::new(Config::read(|n| (n == "LOADPLAN_PARALLEL").then(|| "1".into())).unwrap(), Site::default());
        let ask = |work: fn(&Job, u32) -> Result<u32, Fault>| {
            let request = Request::builder().header(header::CONTENT_TYPE, "application/json").body(Body::from("6")).unwrap();
            let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
            runtime.block_on(async { run(app.clone(), request, |a| &a.plans, work).await.into_response().status() })
        };
        for _ in 0..8 {
            assert_eq!(ask(|_, _| panic!("engine fault, expected in this test")), StatusCode::INTERNAL_SERVER_ERROR);
        }
        assert_eq!(ask(|_, n| Ok(n * 7)), StatusCode::OK);
    }

    /// Who waits too long is sent away and leaves room in the line for the next one.
    #[test]
    fn nobody_waits_for_ever() {
        let lane = Lane::new(1, 1, Duration::from_millis(20));
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        runtime.block_on(async {
            let first = (lane.enter().unwrap(), lane.sit().await.unwrap());
            let place = lane.enter().unwrap();
            assert!(lane.enter().is_err(), "the line is full");
            assert_eq!(lane.sit().await.unwrap_err().code, "busy");
            drop(place);
            drop(first);
            let _place = lane.enter().unwrap();
            assert!(lane.sit().await.is_ok());
        });
    }
}
