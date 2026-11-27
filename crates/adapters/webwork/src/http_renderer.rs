//! Stable bounded-client facade for the external standalone PG renderer.
//!
//! The private client owns the shipped form protocol and response projection;
//! consumers retain these public renderer types at their original path.

mod answer_review;
#[path = "http_renderer/client.rs"]
mod client;
mod diagnostics;
mod generated_assets;
#[path = "http_renderer/grade.rs"]
mod grade;
#[path = "http_renderer/protocol.rs"]
mod protocol;
#[path = "http_renderer/response_shape.rs"]
mod response_shape;
mod stock_document;

pub use client::{HttpWebworkRenderer, HttpWebworkRendererConfig, RendererConfigError};
pub use diagnostics::WebworkSourceDiagnostics;
