//! The network side: how many connections there may be, how long a silent one is kept, and an
//! end that lets running work finish.

use crate::log::log;
use axum::Router;
use hyper::server::conn::http1;
use hyper_util::rt::{TokioIo, TokioTimer};
use hyper_util::server::graceful::GracefulShutdown;
use hyper_util::service::TowerToHyperService;
use serde_json::json;
use std::pin::pin;
use std::sync::Arc;
use std::time::Duration;
use tokio::net::TcpListener;
use tokio::sync::Semaphore;
use tokio::time::{sleep, timeout};

const CONNECTIONS: usize = 1_000;
/// For the head of a request and between two requests.
const SILENCE: Duration = Duration::from_secs(30);
/// Docker kills a container ten seconds after it asked it to stop.
const FAREWELL: Duration = Duration::from_secs(8);

pub async fn serve(listener: TcpListener, app: Router, stop: impl Future<Output = ()>) {
    let service = TowerToHyperService::new(app);
    let mut http = http1::Builder::new();
    http.timer(TokioTimer::new()).header_read_timeout(SILENCE);
    let open = GracefulShutdown::new();
    let slots = Arc::new(Semaphore::new(CONNECTIONS));
    let mut stop = pin!(stop);
    loop {
        let next = async {
            let slot = slots.clone().acquire_owned().await;
            (listener.accept().await, slot)
        };
        let (socket, slot) = tokio::select! {
            () = &mut stop => break,
            (socket, slot) = next => (socket, slot),
        };
        match socket {
            Ok((socket, _)) => {
                let _ = socket.set_nodelay(true);
                let connection = open.watch(http.serve_connection(TokioIo::new(socket), service.clone()));
                tokio::spawn(async move {
                    let _ = connection.await;
                    drop(slot);
                });
            }
            // The client left again, or there are no file handles; both pass.
            Err(e) => {
                log("accept", json!({ "error": e.kind().to_string() }));
                sleep(Duration::from_millis(100)).await;
            }
        }
    }
    drop(listener);
    let _ = timeout(FAREWELL, open.shutdown()).await;
}
