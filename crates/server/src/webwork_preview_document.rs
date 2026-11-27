//! Shared response policy for isolated WeBWorK documents.

use base64::{Engine as _, engine::general_purpose::STANDARD};
use scraper::{Html, Selector};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;

const OPAQUE_DOCUMENT_CSP: &str = "sandbox allow-scripts; default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; form-action 'none'";
const PARENT_TELEMETRY_SCRIPT_PATH: &str =
    "/api/webwork-assets/webwork2_files/js/apps/Problem/problem.";
const RDKIT_SCRIPT_ROUTE: &str = "/api/author-content-dependencies/rdkit/RDKit_minimal.js";

/// Renderer-owned HTML plus the response policy needed to execute its inline scripts.
///
/// `html` is byte-for-byte renderer output after the one established parent telemetry
/// loader removal. Parsing is used only to compute CSP hashes; it never serializes HTML.
pub(crate) struct PreparedPreviewDocument {
    pub(crate) html: String,
    pub(crate) content_security_policy: String,
}

/// Prepares a renderer document for opaque preview/capture execution.
///
/// Returns `None` if the known parent telemetry loader is malformed or ambiguous.
pub(crate) fn prepare_preview_document(document: String) -> Option<PreparedPreviewDocument> {
    let html = without_preview_parent_telemetry(document)?;
    let content_security_policy = opaque_document_csp(&html);

    Some(PreparedPreviewDocument {
        html,
        content_security_policy,
    })
}

/// Builds the response policy for a renderer document without changing its bytes.
///
/// The sandbox gives a document an opaque origin even when it is navigated directly.
/// Inline hashes are derived from parsed script contents only; the original HTML is
/// always delivered unchanged. The reviewed local RDKit runtime alone receives the
/// WebAssembly compilation and Emscripten callback capability it needs.
pub(crate) fn opaque_document_csp(document: &str) -> String {
    let parsed = Html::parse_document(document);
    let scripts = Selector::parse("script:not([src])").expect("valid static script selector");
    let hashes = parsed
        .select(&scripts)
        .filter(|script| is_executable_inline_script(script.value().attr("type")))
        .map(|script| {
            let text = script.text().collect::<String>();
            let digest = Sha256::digest(text.as_bytes());
            format!("'sha256-{}'", STANDARD.encode(digest))
        })
        .collect::<BTreeSet<_>>();

    let script_capabilities = if hashes.is_empty() {
        "'self'".to_owned()
    } else {
        format!(
            "'self' {}",
            hashes.into_iter().collect::<Vec<_>>().join(" ")
        )
    };
    let script_capabilities = if has_reviewed_rdkit_script(&parsed) {
        // RDKit's reviewed local Emscripten bundle creates callback wrappers with
        // `new Function`. Keep this broader capability tied to that exact route;
        // neither renderer-provided external URLs nor ordinary renderer documents
        // receive it.
        format!("{script_capabilities} 'wasm-unsafe-eval' 'unsafe-eval'")
    } else {
        script_capabilities
    };
    OPAQUE_DOCUMENT_CSP.replacen(
        "script-src 'self'",
        &format!("script-src {script_capabilities}"),
        1,
    )
}

fn has_reviewed_rdkit_script(document: &Html) -> bool {
    let Ok(scripts) = Selector::parse("script[src]") else {
        return false;
    };
    document
        .select(&scripts)
        .any(|script| script.value().attr("src") == Some(RDKIT_SCRIPT_ROUTE))
}

fn is_executable_inline_script(script_type: Option<&str>) -> bool {
    let Some(script_type) = script_type else {
        return true;
    };
    let essence = script_type
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    if essence.is_empty() || essence == "module" {
        return true;
    }
    matches!(
        essence.as_str(),
        "application/ecmascript"
            | "application/javascript"
            | "application/x-ecmascript"
            | "application/x-javascript"
            | "text/ecmascript"
            | "text/javascript"
            | "text/javascript1.0"
            | "text/javascript1.1"
            | "text/javascript1.2"
            | "text/javascript1.3"
            | "text/javascript1.4"
            | "text/javascript1.5"
            | "text/jscript"
            | "text/livescript"
            | "text/x-ecmascript"
            | "text/x-javascript"
    )
}

pub(crate) fn without_preview_parent_telemetry(mut document: String) -> Option<String> {
    // This is the exact recognized renderer loader whose frameElement access
    // cannot run in an opaque preview and has no preview/capture behavior.
    const OPEN: &str = "<script defer src=\"";
    const CLOSE: &str = "\"></script>";
    let Some(path_start) = document.find(PARENT_TELEMETRY_SCRIPT_PATH) else {
        return Some(document);
    };
    if document[path_start + PARENT_TELEMETRY_SCRIPT_PATH.len()..]
        .contains(PARENT_TELEMETRY_SCRIPT_PATH)
    {
        return None;
    }
    let start = document[..path_start].rfind(OPEN)?;
    let source_end = path_start + document[path_start..].find(CLOSE)?;
    let source = url::Url::parse(&document[start + OPEN.len()..source_end]).ok()?;
    let filename = source.path().strip_prefix(PARENT_TELEMETRY_SCRIPT_PATH)?;
    let recognized_filename = filename == "js"
        || filename.strip_suffix(".min.js").is_some_and(|hash| {
            !hash.is_empty() && hash.bytes().all(|byte| byte.is_ascii_hexdigit())
        });
    if !recognized_filename
        || !matches!(source.scheme(), "http" | "https")
        || !source.username().is_empty()
        || source.password().is_some()
        || source.query().is_some()
        || source.fragment().is_some()
    {
        return None;
    }
    document.replace_range(start..source_end + CLOSE.len(), "");
    Some(document)
}

#[cfg(test)]
mod tests {
    use super::opaque_document_csp;

    #[test]
    fn only_the_exact_local_rdkit_route_receives_eval_capabilities() {
        let approved = opaque_document_csp(
            "<script src=\"/api/author-content-dependencies/rdkit/RDKit_minimal.js\"></script>",
        );
        let external = opaque_document_csp(
            "<script src=\"https://unpkg.com/@rdkit/rdkit/dist/RDKit_minimal.js\"></script>",
        );
        let near_match = opaque_document_csp(
            "<script src=\"/api/author-content-dependencies/rdkit/RDKit_minimal.js?version=1\"></script>",
        );

        for capability in ["'wasm-unsafe-eval'", "'unsafe-eval'"] {
            assert!(approved.contains(capability), "approved policy: {approved}");
            assert!(
                !external.contains(capability),
                "external policy: {external}"
            );
            assert!(
                !near_match.contains(capability),
                "near-match policy: {near_match}"
            );
        }
        assert!(approved.starts_with("sandbox allow-scripts;"));
        assert!(!approved.contains("allow-same-origin"));
    }
}
