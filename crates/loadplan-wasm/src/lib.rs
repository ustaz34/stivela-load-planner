//! Browser bindings. Everything crosses the border as JSON text, which keeps the bindings
//! small and lets the same documents travel to files, links and the HTTP API.

use wasm_bindgen::prelude::*;

#[cfg(feature = "tools")]
mod advice;
#[cfg(feature = "tools")]
mod balance;
#[cfg(feature = "tools")]
mod pallets;
#[cfg(feature = "plan")]
mod plan;
#[cfg(feature = "tools")]
mod secure;

fn bad(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

/// Version of the engine.
#[wasm_bindgen]
pub fn version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
