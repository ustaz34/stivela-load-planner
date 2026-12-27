//! What a client gets when something is wrong: a code for programs, a sentence for people
//! and, where it helps, the place in the request.

use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Fault {
    #[serde(skip)]
    pub status: StatusCode,
    /// One of the codes listed in openapi.json.
    pub code: &'static str,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
}

impl Fault {
    pub fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self { status, code, message: message.into(), path: None }
    }

    /// Well formed, but not something the engine can work with.
    pub fn input(path: impl Into<String>, message: impl Into<String>) -> Self {
        Self { path: Some(path.into()), ..Self::new(StatusCode::UNPROCESSABLE_ENTITY, "input", message) }
    }

    /// More than this server is set up for.
    pub fn limit(path: impl Into<String>, message: impl Into<String>) -> Self {
        Self { path: Some(path.into()), ..Self::new(StatusCode::UNPROCESSABLE_ENTITY, "limit", message) }
    }

    pub fn busy() -> Self {
        Self::new(StatusCode::SERVICE_UNAVAILABLE, "busy", "All places are taken. Try again in a few seconds.")
    }

    /// The server is told to stop before there was anything to answer with.
    pub fn leaving() -> Self {
        Self::new(StatusCode::SERVICE_UNAVAILABLE, "busy", "The server is restarting. Try again in a few seconds.")
    }

    /// No answer in the longest time the server allows; `advice` says how to ask for less.
    pub fn unfinished(advice: &str) -> Self {
        let message = format!("No complete answer in the longest time this server allows. {advice}");
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, "unfinished", message)
    }

    pub fn internal() -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "internal",
            "The server could not finish this request. The request id helps the operator to find the cause.",
        )
    }
}

impl IntoResponse for Fault {
    fn into_response(self) -> Response {
        #[derive(Serialize)]
        struct Envelope {
            error: Fault,
        }
        let status = self.status;
        let mut answer = (status, serde_json::to_vec(&Envelope { error: self }).unwrap_or_default()).into_response();
        let h = answer.headers_mut();
        h.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
        if status == StatusCode::SERVICE_UNAVAILABLE {
            h.insert(header::RETRY_AFTER, HeaderValue::from_static("5"));
        }
        if status == StatusCode::UNAUTHORIZED {
            h.insert(header::WWW_AUTHENTICATE, HeaderValue::from_static("Bearer"));
        }
        answer
    }
}
