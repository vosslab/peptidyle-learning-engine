//! Bounded public delivery for renderer installation assets.
//!
//! The PLE document projection presents renderer installation assets through
//! `webwork2_files` and `pg_files`. Generated `pg_files/tmp` assets stay
//! private and are inlined before a document reaches a browser.

use std::time::Duration;

use axum::{
    Router,
    body::Body,
    extract::{OriginalUri, Path, State},
    http::{
        HeaderValue, StatusCode,
        header::{ACCESS_CONTROL_ALLOW_ORIGIN, CACHE_CONTROL, CONTENT_TYPE, LOCATION},
    },
    response::{IntoResponse, Response},
    routing::{MethodFilter, on},
};
use reqwest::{Client, Url, redirect::Policy};

const MAX_ASSET_BYTES: usize = 8 * 1024 * 1024;
const ASSET_ROUTE: &str = "/api/webwork-assets/";

#[derive(Clone)]
pub(crate) struct WebworkAssetProxyConfig {
    renderer_base: Url,
    deadline: Duration,
}

impl WebworkAssetProxyConfig {
    pub(crate) fn new(renderer_base: &str, deadline: Duration) -> Result<Self, String> {
        let renderer_base = Url::parse(renderer_base)
            .map_err(|_| "WeBWorK renderer asset base must be an absolute HTTP(S) origin")?;
        if !matches!(renderer_base.scheme(), "http" | "https")
            || renderer_base.host_str().is_none()
            || !renderer_base.username().is_empty()
            || renderer_base.password().is_some()
            || renderer_base.query().is_some()
            || renderer_base.fragment().is_some()
            || renderer_base.path() != "/"
            || deadline.is_zero()
        {
            return Err(
                "WeBWorK renderer asset base must be a credential-free HTTP(S) origin with a positive deadline"
                    .to_string(),
            );
        }
        Ok(Self {
            renderer_base,
            deadline,
        })
    }
}

#[derive(Clone)]
struct WebworkAssetProxyState {
    client: Client,
    renderer_base: Url,
}

/// Registers the intentionally public renderer-asset route. Public asset
/// namespace validation established that these two namespaces contain only
/// browser-safe renderer assets.
pub(crate) fn webwork_asset_proxy_router(
    config: WebworkAssetProxyConfig,
) -> Result<Router, String> {
    let client = Client::builder()
        .connect_timeout(config.deadline)
        .timeout(config.deadline)
        .redirect(Policy::none())
        .build()
        .map_err(|_| "could not construct WeBWorK renderer asset client".to_string())?;
    Ok(Router::new()
        .route(
            "/api/webwork-assets/{prefix}/{*path}",
            // Axum otherwise dispatches HEAD through a GET handler. Register
            // it explicitly so this public asset boundary remains GET-only.
            on(MethodFilter::GET, get_asset).on(MethodFilter::HEAD, method_not_allowed),
        )
        .with_state(WebworkAssetProxyState {
            client,
            renderer_base: config.renderer_base,
        }))
}

async fn get_asset(
    State(state): State<WebworkAssetProxyState>,
    OriginalUri(uri): OriginalUri,
    Path((prefix, _path)): Path<(String, String)>,
) -> Response {
    let raw_path =
        match valid_raw_asset_path(uri.path_and_query().map(|value| value.as_str()), &prefix) {
            Some(value) => value,
            None => return concealed(),
        };
    let target = match upstream_url(&state.renderer_base, raw_path) {
        Some(value) => value,
        None => return concealed(),
    };
    let response = match state.client.get(target).send().await {
        Ok(value) => value,
        Err(_) => return unavailable(),
    };
    if response.status().is_redirection() || response.headers().contains_key(LOCATION) {
        return concealed();
    }
    if response.status() == reqwest::StatusCode::NOT_FOUND || response.status().is_client_error() {
        return concealed();
    }
    if response.status().is_server_error() || !response.status().is_success() {
        return unavailable();
    }
    let content_type = match safe_content_type(response.headers().get(CONTENT_TYPE)) {
        Some(value) => value,
        None => return concealed(),
    };
    if response
        .content_length()
        .is_some_and(|length| length > MAX_ASSET_BYTES as u64)
    {
        return concealed();
    }
    let bytes = match read_bounded(response).await {
        Some(value) => value,
        None => return concealed(),
    };
    asset_response(prefix.as_str(), raw_path, content_type, bytes)
}

/// Validates the un-decoded browser path before the trusted renderer URL is
/// built. The route extractor is intentionally not the authority here because
/// it normalizes percent-encoded path data.
fn valid_raw_asset_path<'a>(raw: Option<&'a str>, prefix: &str) -> Option<&'a str> {
    if !matches!(prefix, "webwork2_files" | "pg_files") {
        return None;
    }
    let raw = raw?;
    if raw.contains('?') || raw.contains(['\\', '\0']) {
        return None;
    }
    let required_start = format!("{ASSET_ROUTE}{prefix}/");
    let path = raw.strip_prefix(&required_start)?;
    if path.is_empty()
        || path.starts_with('/')
        || raw.contains("//")
        || contains_encoded_escape(raw)
    {
        return None;
    }
    if path.split('/').any(|segment| {
        segment.is_empty() || matches!(segment, "." | "..") || segment.contains(['\\', '\0'])
    }) {
        return None;
    }
    let normalized = &raw[ASSET_ROUTE.len()..];
    let relative = normalized.strip_prefix(&format!("{prefix}/"))?;
    if (prefix == "pg_files" && (relative == "tmp" || relative.starts_with("tmp/")))
        || (prefix == "webwork2_files" && !is_stock_public_root_asset(relative))
    {
        return None;
    }
    Some(normalized)
}

fn contains_encoded_escape(value: &str) -> bool {
    let lower = value.to_ascii_lowercase();
    ["%00", "%2e", "%2f", "%5c"]
        .iter()
        .any(|needle| lower.contains(needle))
}

/// Combines only a validated relative asset path with the private origin.
fn upstream_url(base: &Url, raw_path: &str) -> Option<Url> {
    if raw_path.starts_with('/') || raw_path.contains('?') || raw_path.contains('#') {
        return None;
    }
    let relative = if let Some(path) = raw_path.strip_prefix("webwork2_files/") {
        is_stock_public_root_asset(path).then_some(path)?
    } else {
        raw_path
    };
    Url::parse(&format!("{}{relative}", base.as_str())).ok()
}

/// Stock renderer serves its install assets at these root paths. The PLE
/// namespace is deliberately narrower than the renderer's generic static
/// route, which also exposes development and editor files.
fn is_stock_public_root_asset(path: &str) -> bool {
    matches!(
        path.split('/').next(),
        Some("css" | "images" | "js" | "node_modules")
    )
}

fn safe_content_type(value: Option<&HeaderValue>) -> Option<HeaderValue> {
    let value = value?.to_str().ok()?;
    let media_type = value.split(';').next()?.trim().to_ascii_lowercase();
    let allowed = matches!(
        media_type.as_str(),
        "application/javascript"
            | "application/x-javascript"
            | "text/javascript"
            | "text/css"
            | "image/png"
            | "image/jpeg"
            | "image/gif"
            | "image/svg+xml"
            | "image/webp"
            | "font/woff"
            | "font/woff2"
            | "application/font-woff"
            | "application/vnd.ms-fontobject"
    );
    allowed.then(|| HeaderValue::from_str(value).ok()).flatten()
}

fn is_public_installation_asset(raw_path: &str) -> bool {
    raw_path.starts_with("webwork2_files/")
        || raw_path.starts_with("pg_files/js/")
        || raw_path.starts_with("pg_files/css/")
        || raw_path.starts_with("pg_files/images/")
        || raw_path.starts_with("pg_files/node_modules/")
}

fn is_font_content_type(value: &HeaderValue) -> bool {
    let Ok(value) = value.to_str() else {
        return false;
    };
    let Some(media_type) = value.split(';').next() else {
        return false;
    };
    let media_type = media_type.trim().to_ascii_lowercase();
    matches!(
        media_type.as_str(),
        "font/woff" | "font/woff2" | "application/font-woff" | "application/vnd.ms-fontobject"
    )
}

async fn read_bounded(mut response: reqwest::Response) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if bytes.len().checked_add(chunk.len())? > MAX_ASSET_BYTES {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    Some(bytes)
}

fn asset_response(
    prefix: &str,
    raw_path: &str,
    content_type: HeaderValue,
    bytes: Vec<u8>,
) -> Response {
    let cache_control = if prefix == "webwork2_files" {
        "public, max-age=86400"
    } else {
        "no-store"
    };
    let mut response = Response::new(Body::from(bytes));
    let headers = response.headers_mut();
    let public_static = is_public_installation_asset(raw_path);
    let public_font = public_static && is_font_content_type(&content_type);
    headers.insert(CONTENT_TYPE, content_type);
    headers.insert(CACHE_CONTROL, HeaderValue::from_static(cache_control));
    let corp = if public_static {
        "cross-origin"
    } else {
        "same-origin"
    };
    headers.insert(
        "cross-origin-resource-policy",
        HeaderValue::from_static(corp),
    );
    // ASVS 3.4.2: opaque-origin font fetches use CORS. Fonts in these installation-owned
    // namespaces carry no identity or protected content and never allow credentials.
    if public_font {
        headers.insert(ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    }
    response
}

fn concealed() -> Response {
    StatusCode::NOT_FOUND.into_response()
}

async fn method_not_allowed() -> Response {
    StatusCode::METHOD_NOT_ALLOWED.into_response()
}

fn unavailable() -> Response {
    StatusCode::SERVICE_UNAVAILABLE.into_response()
}

#[cfg(test)]
mod tests {
    use axum::http::{HeaderValue, header};

    use super::{asset_response, upstream_url, valid_raw_asset_path};

    #[test]
    fn installation_assets_embed_from_reviewed_static_roots_only() {
        for (path, media_type, corp, cors) in [
            (
                "webwork2_files/js/apps/Problem/problem.js",
                "application/javascript",
                "cross-origin",
                false,
            ),
            (
                "pg_files/css/dragndrop.min.css",
                "text/css",
                "cross-origin",
                false,
            ),
            (
                "pg_files/images/graph-tool.svg",
                "image/svg+xml",
                "cross-origin",
                false,
            ),
            (
                "pg_files/tmp/images/graph.png",
                "image/png",
                "same-origin",
                false,
            ),
            (
                "pg_files/node_modules/font.woff2",
                "font/woff2",
                "cross-origin",
                true,
            ),
        ] {
            let response = asset_response(
                "pg_files",
                path,
                HeaderValue::from_static(media_type),
                Vec::new(),
            );
            let headers = response.headers();
            assert_eq!(
                headers["cross-origin-resource-policy"], corp,
                "{path}: {media_type}"
            );
            assert_eq!(headers[header::CACHE_CONTROL], "no-store");
            assert_eq!(
                headers.contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN),
                cors
            );
            assert!(!headers.contains_key(header::ACCESS_CONTROL_ALLOW_CREDENTIALS));
        }
    }

    #[test]
    fn public_route_refuses_generated_renderer_assets() {
        assert_eq!(
            valid_raw_asset_path(
                Some("/api/webwork-assets/pg_files/tmp/images/graph.png"),
                "pg_files"
            ),
            None
        );
        assert_eq!(
            valid_raw_asset_path(
                Some("/api/webwork-assets/webwork2_files/render-api"),
                "webwork2_files"
            ),
            None
        );
        assert_eq!(
            valid_raw_asset_path(
                Some("/api/webwork-assets/webwork2_files/js/apps/Problem/problem.js"),
                "webwork2_files"
            ),
            Some("webwork2_files/js/apps/Problem/problem.js")
        );
    }

    #[test]
    fn root_installation_namespace_maps_to_stock_static_route() {
        let base = reqwest::Url::parse("http://renderer:3000/").unwrap();
        assert_eq!(
            upstream_url(&base, "webwork2_files/css/bootstrap.css")
                .unwrap()
                .as_str(),
            "http://renderer:3000/css/bootstrap.css"
        );
        assert_eq!(
            upstream_url(&base, "pg_files/js/apps/Problem/problem.js")
                .unwrap()
                .as_str(),
            "http://renderer:3000/pg_files/js/apps/Problem/problem.js"
        );
    }
}
