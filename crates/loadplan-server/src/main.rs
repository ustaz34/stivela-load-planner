//! The program as a server: one binary that serves the web app and offers the engine over HTTP.
//! It speaks plain HTTP; a proxy in front of it does the encryption (deploy/nginx).
#![forbid(unsafe_code)]

mod api;
mod config;
mod fault;
mod limits;
mod log;
mod ops;
mod serve;
mod site;

use config::{Config, USAGE};
use log::log;
use serde_json::json;
use site::Site;
use std::io::{ErrorKind, Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream};
use std::process::ExitCode;
use std::time::Duration;
use tokio::net::TcpListener;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

fn main() -> ExitCode {
    let result = match std::env::args().nth(1).as_deref() {
        None => Config::read(|name| std::env::var(name).ok()).and_then(run),
        Some("key") => key(),
        Some("health") => Config::read(|name| std::env::var(name).ok()).and_then(|c| health(c.listen)),
        Some("notices") => print(include_str!("../NOTICES.txt")),
        Some("version" | "--version" | "-V") => print(&format!("loadplan-server {VERSION}\n")),
        Some("help" | "--help" | "-h") => print(USAGE),
        Some(other) => Err(format!("unknown command \"{other}\"\n\n{USAGE}")),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("loadplan-server: {e}");
            ExitCode::FAILURE
        }
    }
}

fn run(config: Config) -> Result<(), String> {
    let site = match &config.web {
        Some(folder) => Site::folder(folder).map_err(|e| format!("LOADPLAN_WEB: {}: {e}", folder.display()))?,
        None => Site::embedded(),
    };
    // The usual message could quote the data that caused the fault.
    std::panic::set_hook(Box::new(|p| log("fault", json!({ "at": p.location().map(ToString::to_string) }))));
    let runtime = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build().map_err(|e| e.to_string())?;
    runtime.block_on(async {
        let listener = TcpListener::bind(config.listen).await.map_err(|e| format!("cannot listen on {}: {e}", config.listen))?;
        let address = listener.local_addr().map_err(|e| e.to_string())?;
        log(
            "start",
            json!({
                "address": address.to_string(), "version": VERSION, "files": site.len(), "keys": config.keys.len(),
                "parallel": config.parallel, "threads": config.threads, "queue": config.queue,
            }),
        );
        let unknown = config::unknown(std::env::vars_os().filter_map(|(name, _)| name.into_string().ok()));
        if !unknown.is_empty() {
            log("unknownSettings", json!({ "names": unknown }));
        }
        let app = api::App::new(config, site);
        let stopping = app.clone();
        serve::serve(listener, app.router(), async move {
            asked_to_stop().await;
            log("stopping", json!({}));
            stopping.stop();
        })
        .await;
        Ok::<_, String>(())
    })?;
    runtime.shutdown_background();
    log("stop", json!({}));
    Ok(())
}

async fn asked_to_stop() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let mut end = signal(SignalKind::terminate()).expect("signals are available");
        tokio::select! {
            _ = end.recv() => {}
            _ = tokio::signal::ctrl_c() => {}
        }
    }
    #[cfg(not(unix))]
    let _ = tokio::signal::ctrl_c().await;
}

fn print(text: &str) -> Result<(), String> {
    match std::io::stdout().write_all(text.as_bytes()) {
        // Whoever pages through a long list may leave before its end.
        Err(e) if e.kind() == ErrorKind::BrokenPipe => Ok(()),
        done => done.map_err(|e| e.to_string()),
    }
}

fn key() -> Result<(), String> {
    let mut bytes = [0u8; 24];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    print(&(bytes.iter().map(|b| format!("{b:02x}")).collect::<String>() + "\n"))
}

/// For containers, which have no other program inside that could ask.
fn health(mut at: SocketAddr) -> Result<(), String> {
    if at.ip().is_unspecified() {
        at.set_ip(if at.is_ipv4() { IpAddr::V4(Ipv4Addr::LOCALHOST) } else { IpAddr::V6(Ipv6Addr::LOCALHOST) });
    }
    let ask = || {
        let wait = Duration::from_secs(3);
        let mut s = TcpStream::connect_timeout(&at, wait)?;
        s.set_read_timeout(Some(wait))?;
        s.write_all(format!("GET /health HTTP/1.1\r\nHost: {at}\r\nConnection: close\r\n\r\n").as_bytes())?;
        let mut answer = String::new();
        s.read_to_string(&mut answer).map(|_| answer)
    };
    let answer = ask().map_err(|e| format!("no answer from {at}: {e}"))?;
    if answer.starts_with("HTTP/1.1 200") { print("ok\n") } else { Err(answer.lines().next().unwrap_or("empty answer").to_string()) }
}
