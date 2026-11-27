//! Exact server-to-renderer standalone render form construction.

use base64::Engine as _;

use crate::renderer_contract::RenderRequest;

/// Builds a private instructor render used only to read PG's own correct-answer display strings.
pub(super) fn instructor_answer_fields(request: RenderRequest<'_>) -> Vec<(String, String)> {
    let mut fields = render_fields(request);
    for (name, value) in &mut fields {
        if name == "isInstructor" {
            *value = "1".into();
        }
    }
    fields
}

/// Constructs the fixed, server-owned upstream render form.
pub(super) fn render_fields(request: RenderRequest<'_>) -> Vec<(String, String)> {
    vec![
        ("_format".into(), "json".into()),
        (
            "problemSource".into(),
            base64::engine::general_purpose::STANDARD.encode(request.pg_source),
        ),
        ("sourceFilePath".into(), request.pg_path.to_owned()),
        ("problemSeed".into(), request.seed.to_string()),
        ("outputFormat".into(), "static".into()),
        ("displayMode".into(), "MathJax".into()),
        ("isInstructor".into(), "0".into()),
        ("showSummary".into(), "0".into()),
        ("showHints".into(), "0".into()),
        ("showSolutions".into(), "0".into()),
        ("hidePreviewButton".into(), "1".into()),
        ("hideCheckAnswersButton".into(), "1".into()),
        ("hideAttemptsTable".into(), "1".into()),
        ("hideMessages".into(), "1".into()),
        ("showCorrectAnswersButton".into(), "0".into()),
        ("showFooter".into(), "0".into()),
    ]
}

#[cfg(test)]
mod tests {
    use super::{instructor_answer_fields, render_fields};
    use crate::renderer_contract::RenderRequest;

    #[test]
    fn stock_static_requests_have_only_server_owned_fields() {
        let request = RenderRequest {
            pg_source: b"DOCUMENT();",
            pg_path: "private/example.pg",
            published_question_revision_tuple: None,
            seed: 42,
        };
        let fields = render_fields(request);
        assert!(fields.contains(&("_format".into(), "json".into())));
        assert!(fields.contains(&("outputFormat".into(), "static".into())));
        assert!(fields.contains(&("isInstructor".into(), "0".into())));
        assert!(!fields.iter().any(|(name, _)| {
            matches!(name.as_str(), "pleOrigin" | "pleAssetBase" | "sessionJWT")
        }));
    }

    #[test]
    fn private_answer_request_changes_only_instructor_visibility() {
        let request = RenderRequest {
            pg_source: b"DOCUMENT();",
            pg_path: "private/example.pg",
            published_question_revision_tuple: None,
            seed: 42,
        };
        let fields = instructor_answer_fields(request);
        assert!(fields.contains(&("isInstructor".into(), "1".into())));
        assert!(!fields.iter().any(|(name, _)| name == "showCorrectAnswers"));
    }
}
