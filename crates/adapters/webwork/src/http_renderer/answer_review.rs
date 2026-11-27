//! Presentation of WeBWorK's correct-answer display values.
//!
//! The renderer response is private. This module projects only the ordered
//! display values supplied by PG and refuses every other response member.

use scraper::{Html, Selector};
use serde_json::Value;

use crate::renderer_contract::RendererFailure;

const ANSWER_ENTRY_ORDER: &str = "ANSWER_ENTRY_ORDER";

/// Builds a read-only correct-answer section from PG's declared answer order.
pub(super) fn answer_markup(value: &Value) -> Result<String, RendererFailure> {
    let answers = value
        .get("answers")
        .and_then(Value::as_object)
        .ok_or_else(unavailable)?;
    let order = value
        .get("flags")
        .and_then(Value::as_object)
        .and_then(|flags| flags.get(ANSWER_ENTRY_ORDER))
        .and_then(Value::as_array)
        .filter(|order| !order.is_empty())
        .ok_or_else(unavailable)?;

    let mut seen = std::collections::BTreeSet::new();
    let mut markup = String::from("<section aria-label=\"Correct answers\"><ol>");
    for name in order {
        let name = name
            .as_str()
            .filter(|name| valid_answer_name(name))
            .ok_or_else(unavailable)?;
        if !seen.insert(name) {
            return Err(unavailable());
        }
        let answer = answers
            .get(name)
            .and_then(Value::as_object)
            .ok_or_else(unavailable)?;
        let non_tex_preview = non_tex_preview(answer.get("non_tex_preview"))?;
        let display = display_value(answer, non_tex_preview)?;
        markup.push_str("<li>");
        markup.push_str(&display);
        markup.push_str("</li>");
    }
    markup.push_str("</ol></section>");
    Ok(markup)
}

fn display_value(
    answer: &serde_json::Map<String, Value>,
    non_tex_preview: bool,
) -> Result<String, RendererFailure> {
    if !non_tex_preview
        && let Some(display) = answer
            .get("correct_ans_latex_string")
            .and_then(Value::as_str)
            .filter(|display| !display.is_empty())
    {
        return Ok(format!(r"\({}\)", escape_html(display)));
    }
    let display = answer
        .get("correct_ans")
        .and_then(Value::as_str)
        .filter(|display| !display.is_empty())
        .ok_or_else(unavailable)?;
    safe_non_tex_markup(display)
}

fn non_tex_preview(value: Option<&Value>) -> Result<bool, RendererFailure> {
    match value {
        None | Some(Value::Null) => Ok(false),
        Some(Value::Bool(value)) => Ok(*value),
        Some(Value::Number(value)) if value.as_i64() == Some(0) => Ok(false),
        Some(Value::Number(value)) if value.as_i64() == Some(1) => Ok(true),
        Some(Value::String(value)) if value == "0" => Ok(false),
        Some(Value::String(value)) if value == "1" => Ok(true),
        _ => Err(unavailable()),
    }
}

fn safe_non_tex_markup(markup: &str) -> Result<String, RendererFailure> {
    if markup.is_empty()
        || markup
            .as_bytes()
            .windows(2)
            .any(|window| window == b"<!" || window == b"<?")
    {
        return Err(unavailable());
    }
    let document = Html::parse_fragment(markup);
    let all_elements = Selector::parse("*").map_err(|_| unavailable())?;
    for element in document.root_element().select(&all_elements) {
        let name = element.value().name();
        if !allowed_element(name) {
            return Err(unavailable());
        }
        for (attribute, value) in &element.value().attrs {
            let name = attribute.local.as_ref();
            if !allowed_attribute(name, value.as_ref(), element.value().name()) {
                return Err(unavailable());
            }
        }
    }
    Ok(document.root_element().inner_html())
}

fn valid_answer_name(name: &str) -> bool {
    !name.is_empty() && name.len() <= 256 && !name.chars().any(char::is_control)
}

fn allowed_element(name: &str) -> bool {
    matches!(
        name,
        "b" | "br"
            | "circle"
            | "code"
            | "div"
            | "ellipse"
            | "em"
            | "g"
            | "i"
            | "img"
            | "li"
            | "line"
            | "math"
            | "mfrac"
            | "mi"
            | "mn"
            | "mo"
            | "mrow"
            | "msqrt"
            | "msub"
            | "msup"
            | "ol"
            | "p"
            | "path"
            | "polygon"
            | "polyline"
            | "pre"
            | "rect"
            | "span"
            | "strong"
            | "sub"
            | "sup"
            | "svg"
            | "table"
            | "tbody"
            | "td"
            | "text"
            | "thead"
            | "tr"
            | "tspan"
            | "ul"
    )
}

fn allowed_attribute(name: &str, value: &str, element: &str) -> bool {
    if name.starts_with("on")
        || name == "href"
        || name == "style"
        || value.to_ascii_lowercase().contains("url(")
    {
        return false;
    }
    if matches!(name, "class" | "id" | "role" | "title") || name.starts_with("aria-") {
        return true;
    }
    if element == "img" && name == "src" {
        return safe_data_image(value) || safe_generated_image_path(value);
    }
    if element == "img" && name == "tabindex" {
        return value == "0";
    }
    matches!(
        name,
        "accent-height"
            | "cx"
            | "cy"
            | "d"
            | "fill"
            | "font-size"
            | "height"
            | "mathvariant"
            | "points"
            | "preserveAspectRatio"
            | "r"
            | "rx"
            | "ry"
            | "stroke"
            | "stroke-linecap"
            | "stroke-linejoin"
            | "stroke-width"
            | "transform"
            | "viewBox"
            | "width"
            | "x"
            | "x1"
            | "x2"
            | "y"
            | "y1"
            | "y2"
            | "xmlns"
    )
}

fn safe_data_image(value: &str) -> bool {
    matches!(
        value.split_once(','),
        Some((
            "data:image/gif;base64" | "data:image/jpeg;base64" | "data:image/png;base64"
                | "data:image/svg+xml;base64" | "data:image/webp;base64",
            data
        )) if !data.is_empty()
    )
}

fn safe_generated_image_path(value: &str) -> bool {
    let path = value.strip_prefix('/').unwrap_or(value);
    let Some(path) = path.strip_prefix("pg_files/tmp/") else {
        return false;
    };
    !path.is_empty()
        && path.split('/').all(|segment| {
            !segment.is_empty()
                && !matches!(segment, "." | "..")
                && segment
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
        })
}

fn escape_html(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn unavailable() -> RendererFailure {
    RendererFailure::InvalidOutput("renderer could not produce answer review".into())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::answer_markup;

    #[test]
    fn projects_ordered_tex_and_safe_non_tex_answers() {
        let markup = answer_markup(&json!({
            "answers": {
                "second": {
                    "correct_ans": "<svg viewBox=\"0 0 1 1\"><circle cx=\".5\" cy=\".5\" r=\".5\"/></svg>",
                    "non_tex_preview": true
                },
                "first": {
                    "correct_ans_latex_string": "x < y & z",
                    "non_tex_preview": false
                }
            },
            "flags": {"ANSWER_ENTRY_ORDER": ["first", "second"]}
        }))
        .expect("PG answer display values should project");

        assert_eq!(
            markup,
            "<section aria-label=\"Correct answers\"><ol><li>\\(x &lt; y &amp; z\\)</li><li><svg viewBox=\"0 0 1 1\"><circle cx=\".5\" cy=\".5\" r=\".5\"></circle></svg></li></ol></section>"
        );
    }

    #[test]
    fn accepts_stock_scalar_non_tex_preview_and_reuses_pg_display_markup() {
        let radio = answer_markup(&json!({
            "answers": {"choice": {"correct_ans": "benzene", "non_tex_preview": 0}},
            "flags": {"ANSWER_ENTRY_ORDER": ["choice"]}
        }))
        .expect("stock radio display");
        assert_eq!(
            radio,
            "<section aria-label=\"Correct answers\"><ol><li>benzene</li></ol></section>"
        );

        let generated_image = answer_markup(&json!({
            "answers": {
                "graph": {
                    "correct_ans": "<IMG SRC=\"pg_files/tmp/images/answer-1.png\" class=\"image-view-elt middle\" tabindex=\"0\" role=\"button\" width=\"160\" height=\"160\">",
                    "non_tex_preview": 1
                }
            },
            "flags": {"ANSWER_ENTRY_ORDER": ["graph"]}
        }))
        .expect("stock generated answer image");
        assert_eq!(
            generated_image,
            "<section aria-label=\"Correct answers\"><ol><li><img class=\"image-view-elt middle\" height=\"160\" role=\"button\" src=\"pg_files/tmp/images/answer-1.png\" tabindex=\"0\" width=\"160\"></li></ol></section>"
        );

        for value in [
            json!(false),
            json!(true),
            json!(null),
            json!(0),
            json!(1),
            json!("0"),
            json!("1"),
        ] {
            let value = json!({
                "answers": {"a": {"correct_ans": "answer", "non_tex_preview": value}},
                "flags": {"ANSWER_ENTRY_ORDER": ["a"]}
            });
            assert!(answer_markup(&value).is_ok());
        }

        let omitted = json!({
            "answers": {"a": {"correct_ans": "answer"}},
            "flags": {"ANSWER_ENTRY_ORDER": ["a"]}
        });
        assert!(answer_markup(&omitted).is_ok());
    }

    #[test]
    fn refuses_unsafe_or_ambiguous_answer_displays() {
        for value in [
            json!({
                "answers": {"a": {"correct_ans": "<script>bad()</script>", "non_tex_preview": true}},
                "flags": {"ANSWER_ENTRY_ORDER": ["a"]}
            }),
            json!({
                "answers": {"a": {"correct_ans": "x"}, "b": {"correct_ans": "y"}},
                "flags": {"ANSWER_ENTRY_ORDER": ["a", "a"]}
            }),
            json!({
                "answers": {"a": {"correct_ans": "<img src=\"https://outside.example/a.png\">", "non_tex_preview": true}},
                "flags": {"ANSWER_ENTRY_ORDER": ["a"]}
            }),
            json!({
                "answers": {"a\u{0000}": {"correct_ans": "x"}},
                "flags": {"ANSWER_ENTRY_ORDER": ["a\u{0000}"]}
            }),
            json!({
                "answers": {"a": {"correct_ans": "x", "non_tex_preview": "true"}},
                "flags": {"ANSWER_ENTRY_ORDER": ["a"]}
            }),
            json!({
                "answers": {"a": {"correct_ans": "x", "non_tex_preview": 2}},
                "flags": {"ANSWER_ENTRY_ORDER": ["a"]}
            }),
        ] {
            assert!(answer_markup(&value).is_err());
        }
    }
}
