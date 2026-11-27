//! PLE's inert browser document projection for stock renderer HTML.
//!
//! The standalone renderer owns PG's markup; PLE owns its transport wrapper
//! and all browser-visible asset origins.

use scraper::{ElementRef, Html, Node, Selector};
use url::Url;

use crate::renderer_contract::RendererFailure;

const RDKIT_SCRIPT_SOURCE: &str = "https://unpkg.com/@rdkit/rdkit/dist/RDKit_minimal.js";
const RDKIT_SCRIPT_ROUTE: &str = "/api/author-content-dependencies/rdkit/RDKit_minimal.js";

macro_rules! set_attribute {
    ($document:expr, $node_id:expr, $attribute:expr, $replacement:expr) => {{
        let Some(mut node) = $document.tree.get_mut($node_id) else {
            return Err(invalid("renderer asset node is unavailable"));
        };
        let Node::Element(element) = node.value() else {
            return Err(invalid("renderer asset node is unavailable"));
        };
        let Some((_, value)) = element
            .attrs
            .iter_mut()
            .find(|(name, _)| name.local.as_bytes() == $attribute.as_bytes())
        else {
            return Err(invalid("renderer asset lacks a source"));
        };
        *value = $replacement.into();
        Ok::<(), RendererFailure>(())
    }};
}

/// Projects the answer-free static renderer result into PLE's inert document.
pub(super) fn project(
    html: &str,
    renderer_base: &Url,
    ple_origin: &Url,
    ple_asset_base: &str,
) -> Result<String, RendererFailure> {
    project_inner(html, None, false, renderer_base, ple_origin, ple_asset_base)
}

/// Projects a helper-validated PG answer list into a disabled review document.
///
/// Generated `pg_files/tmp` image references deliberately remain relative for
/// the private generated-asset inliner that runs before this reaches a browser.
pub(super) fn project_answer_review(
    html: &str,
    answer_markup: &str,
    renderer_base: &Url,
    ple_origin: &Url,
    ple_asset_base: &str,
) -> Result<String, RendererFailure> {
    project_inner(
        html,
        Some(answer_markup),
        true,
        renderer_base,
        ple_origin,
        ple_asset_base,
    )
}

fn project_inner(
    html: &str,
    answer_markup: Option<&str>,
    disable_controls: bool,
    renderer_base: &Url,
    ple_origin: &Url,
    ple_asset_base: &str,
) -> Result<String, RendererFailure> {
    let document = Html::parse_document(html);
    let head = one(&document, "head", "renderer omitted document head")?;
    let form = one(
        &document,
        "#problemMainForm",
        "renderer omitted problem form",
    )?;
    let body = one_in(
        &form,
        "#problem_body",
        "renderer omitted problem body inside form",
    )?;
    let (renderer_head, pg_head) = project_head(&head.html(), renderer_base, ple_asset_base)?;

    let mut body = body.html();
    if let Some(answer_markup) = answer_markup {
        let answers = rewrite_fragment(
            answer_markup,
            renderer_base,
            ple_asset_base,
            FragmentKind::Body,
        )?;
        body = insert_before_closing_tag(&body, &answers)?;
    }
    body = rewrite_fragment(&body, renderer_base, ple_asset_base, FragmentKind::Body)?;
    if disable_controls {
        body = disable_form_controls(&body)?;
    }

    let origin = ple_origin.as_str().trim_end_matches('/');
    Ok(format!(
        "<!doctype html><html><head><meta charset=\"utf-8\">\
         <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\
         <title>WeBWorK problem</title>{renderer_head}\
         <link rel=\"stylesheet\" href=\"{origin}/styles/ple_embed.css\">{pg_head}\
         </head><body><div class=\"container-fluid\"><div class=\"row g-0\">\
         <div class=\"col-12 problem\"><form id=\"problemMainForm\" \
         class=\"problem-main-form\" name=\"problemMainForm\" method=\"post\">{body}\
         </form></div></div></div><script src=\"{origin}/ple_bridge.js\"></script>\
         </body></html>"
    ))
}

fn project_head(
    head: &str,
    renderer_base: &Url,
    ple_asset_base: &str,
) -> Result<(String, String), RendererFailure> {
    let mut parsed = Html::parse_fragment(head);
    let selector = select("link, style, script")?;
    let replacements = parsed
        .select(&selector)
        .filter_map(|element| {
            let name = element.value().name();
            let attribute = match name {
                "link" if has_stylesheet_relationship(&element) => Some("href"),
                "script" if element.value().attr("src").is_some() => Some("src"),
                _ => None,
            }?;
            let source = element.value().attr(attribute)?;
            let replacement = if name == "script" && source == RDKIT_SCRIPT_SOURCE {
                Ok(RDKIT_SCRIPT_ROUTE.to_owned())
            } else {
                project_asset(source, renderer_base, ple_asset_base, FragmentKind::Head)
            };
            Some(replacement.map(|replacement| (element.id(), attribute, replacement)))
        })
        .collect::<Result<Vec<_>, _>>()?;
    for (node_id, attribute, replacement) in replacements {
        set_attribute!(parsed, node_id, attribute, replacement)?;
    }

    let mut renderer_head = String::new();
    let mut pg_head = String::new();
    for element in parsed.select(&selector) {
        let name = element.value().name();
        let projected = match name {
            "link" if has_stylesheet_relationship(&element) => element.html(),
            "script" if element.value().attr("src").is_some() => {
                let source = element.value().attr("src").expect("checked above");
                // The stock frame telemetry competes with PLE's bridge.
                if source.contains("js/apps/Problem/problem.") {
                    continue;
                }
                element.html()
            }
            "script" | "style" => element.html(),
            _ => continue,
        };
        if projected.contains("/webwork2_files/") {
            renderer_head.push_str(&projected);
        } else {
            pg_head.push_str(&projected);
        }
    }
    Ok((renderer_head, pg_head))
}

fn rewrite_fragment(
    fragment: &str,
    renderer_base: &Url,
    ple_asset_base: &str,
    kind: FragmentKind,
) -> Result<String, RendererFailure> {
    let mut parsed = Html::parse_fragment(fragment);
    let selector = select("[src], link[href], image[href], use[href], [srcset]")?;
    let replacements = parsed
        .select(&selector)
        .map(|element| {
            if element.value().attr("srcset").is_some() {
                return Err(invalid("renderer asset sets are unsupported"));
            }
            let attribute = if element.value().attr("src").is_some() {
                "src"
            } else {
                "href"
            };
            let source = element
                .value()
                .attr(attribute)
                .ok_or_else(|| invalid("renderer asset lacks a source"))?;
            let replacement = project_asset(source, renderer_base, ple_asset_base, kind)?;
            Ok((element.id(), attribute, replacement))
        })
        .collect::<Result<Vec<_>, RendererFailure>>()?;
    for (node_id, attribute, replacement) in replacements {
        set_attribute!(parsed, node_id, attribute, replacement)?;
    }
    Ok(parsed.root_element().inner_html())
}

fn project_asset(
    source: &str,
    renderer_base: &Url,
    ple_asset_base: &str,
    kind: FragmentKind,
) -> Result<String, RendererFailure> {
    if kind == FragmentKind::Body && source.starts_with("data:image/") {
        return Ok(source.to_owned());
    }

    let (path, query) = if let Ok(url) = Url::parse(source) {
        if url.origin() != renderer_base.origin()
            || !url.username().is_empty()
            || url.password().is_some()
            || url.fragment().is_some()
        {
            if let Some(path) = local_cdn_asset(&url)? {
                return Ok(format!("{}/{}", ple_asset_base.trim_end_matches('/'), path));
            }
            return Err(invalid("renderer referenced an external asset"));
        }
        (
            url.path().trim_start_matches('/').to_owned(),
            url.query().map(str::to_owned),
        )
    } else {
        if source.contains('#') {
            return Err(invalid("renderer asset reference contains a fragment"));
        }
        let (path, query) = source
            .split_once('?')
            .map_or((source, None), |(path, query)| (path, Some(query)));
        (
            path.trim_start_matches('/').to_owned(),
            query.map(str::to_owned),
        )
    };
    if query
        .as_deref()
        .is_some_and(|query| !is_version_query(query))
        || !safe_path(&path)
    {
        return Err(invalid("renderer asset path is unsafe"));
    }
    if path.starts_with("pg_files/tmp/") {
        return (kind == FragmentKind::Body)
            .then_some(path)
            .ok_or_else(|| invalid("renderer head referenced generated output"));
    }

    let path = if let Some(path) = path.strip_prefix("webwork2_files/") {
        format!("webwork2_files/{path}")
    } else if let Some(path) = path.strip_prefix("pg_files/") {
        format!("pg_files/{path}")
    } else if path.starts_with("node_modules/")
        || path.starts_with("css/")
        || path.starts_with("js/")
        || path.starts_with("images/")
    {
        format!("webwork2_files/{path}")
    } else {
        return Err(invalid("renderer asset is outside approved namespaces"));
    };
    Ok(format!("{}/{}", ple_asset_base.trim_end_matches('/'), path))
}

/// Stock WeBWorK optionally uses jsDelivr for dependencies which are also
/// installed in its image.  Map only that fixed package set back to the
/// private renderer; arbitrary public origins are never browser dependencies.
fn local_cdn_asset(url: &Url) -> Result<Option<String>, RendererFailure> {
    if url.host_str() != Some("cdn.jsdelivr.net")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || url.query().is_some()
    {
        return Ok(None);
    }
    let path = url.path().strip_prefix("/npm/").unwrap_or_default();
    let mut parts = path.split('/');
    let package_version = if path.starts_with('@') {
        match (parts.next(), parts.next()) {
            (Some(scope), Some(package)) => format!("{scope}/{package}"),
            _ => return Ok(None),
        }
    } else {
        parts.next().unwrap_or_default().to_owned()
    };
    let Some((package, version)) = package_version.rsplit_once('@') else {
        return Ok(None);
    };
    if !matches!(
        package,
        "jquery"
            | "jquery-ui-dist"
            | "@fortawesome/fontawesome-free"
            | "iframe-resizer"
            | "mathjax"
            | "bootstrap"
            | "jsxgraph"
            | "jszip"
            | "jszip-utils"
            | "mathquill"
            | "plotly.js-dist-min"
            | "sortablejs"
    ) || !is_version_value(version)
    {
        return Ok(None);
    }
    let remainder = parts.collect::<Vec<_>>().join("/");
    if !safe_path(&remainder) {
        return Err(invalid("renderer CDN asset path is unsafe"));
    }
    let namespace = if matches!(
        package,
        "jsxgraph" | "jszip" | "jszip-utils" | "mathquill" | "plotly.js-dist-min" | "sortablejs"
    ) {
        "pg_files"
    } else {
        "webwork2_files"
    };
    Ok(Some(format!(
        "{namespace}/node_modules/{package}/{remainder}"
    )))
}

fn safe_path(path: &str) -> bool {
    !path.is_empty()
        && !path.contains(['\\', '\0', '%'])
        && path.split('/').all(|part| {
            !part.is_empty()
                && !matches!(part, "." | "..")
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b"._-@".contains(&byte))
        })
}

fn is_version_query(query: &str) -> bool {
    if query.contains('&') {
        return false;
    }
    let Ok(url) = Url::parse(&format!("https://version.invalid/?{query}")) else {
        return false;
    };
    let mut pairs = url.query_pairs();
    let Some((name, value)) = pairs.next() else {
        return false;
    };
    name == "version" && pairs.next().is_none() && is_version_value(&value)
}

fn is_version_value(value: &str) -> bool {
    !value.is_empty()
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._-@:/^~+".contains(&byte))
}

fn disable_form_controls(html: &str) -> Result<String, RendererFailure> {
    let mut parsed = Html::parse_fragment(html);
    let selector = select("input, select, textarea, button")?;
    let controls = parsed
        .select(&selector)
        .map(|control| control.id())
        .collect::<Vec<_>>();
    for node_id in controls {
        let Some(mut node) = parsed.tree.get_mut(node_id) else {
            return Err(invalid("renderer form control node is unavailable"));
        };
        let Node::Element(element) = node.value() else {
            return Err(invalid("renderer form control node is unavailable"));
        };
        if element
            .attrs
            .iter()
            .any(|(name, _)| name.local.as_bytes() == b"disabled")
        {
            continue;
        }
        let mut disabled_name = element.name.clone();
        disabled_name.prefix = None;
        disabled_name.ns = "".into();
        disabled_name.local = "disabled".into();
        element.attrs.push((disabled_name, "".into()));
    }
    Ok(parsed.root_element().inner_html())
}

fn insert_before_closing_tag(html: &str, content: &str) -> Result<String, RendererFailure> {
    let Some(index) = html.rfind("</") else {
        return Err(invalid("renderer problem body lacks a closing tag"));
    };
    Ok(format!("{}{}{}", &html[..index], content, &html[index..]))
}

fn one<'a>(
    document: &'a Html,
    selector: &str,
    message: &'static str,
) -> Result<ElementRef<'a>, RendererFailure> {
    let selector = select(selector)?;
    exactly_one(document.select(&selector), message)
}

fn one_in<'a>(
    element: &ElementRef<'a>,
    selector: &str,
    message: &'static str,
) -> Result<ElementRef<'a>, RendererFailure> {
    let selector = select(selector)?;
    exactly_one(element.select(&selector), message)
}

fn exactly_one<'a, I>(
    mut items: I,
    message: &'static str,
) -> Result<ElementRef<'a>, RendererFailure>
where
    I: Iterator<Item = ElementRef<'a>>,
{
    let item = items.next().ok_or_else(|| invalid(message))?;
    items
        .next()
        .is_none()
        .then_some(item)
        .ok_or_else(|| invalid(message))
}

fn select(value: &str) -> Result<Selector, RendererFailure> {
    Selector::parse(value).map_err(|_| invalid("could not parse stock renderer selector"))
}

fn has_stylesheet_relationship(element: &ElementRef<'_>) -> bool {
    element.value().attr("rel").is_some_and(|value| {
        value
            .split_ascii_whitespace()
            .any(|relationship| relationship.eq_ignore_ascii_case("stylesheet"))
    })
}

fn invalid(message: &str) -> RendererFailure {
    RendererFailure::InvalidOutput(message.into())
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum FragmentKind {
    Head,
    Body,
}

#[cfg(test)]
mod tests {
    use super::{project, project_answer_review};
    use scraper::{Html, Selector};
    use url::Url;

    const STOCK: &str = r#"<html><head><base href="http://renderer:3000/"><title>stock</title>
<link rel="stylesheet" href="/webwork2_files/css/bootstrap.css?version=5.3.0">
<link rel="stylesheet" href="pg_files/css/question.css"><script src="pg_files/js/math.js"></script></head>
<body onload="parent.postMessage('loaded','*')"><form id="problemMainForm" action="/render-api">
<input name="sessionJWT" value="private"><div id="problem_body" class="problem-content">
<input name="AnSwEr0001" value="&amp;"><img src="pg_files/tmp/images/private.png">
<img src="/webwork2_files/images/icon.png"></div></form></body></html>"#;

    fn base() -> (Url, Url) {
        (
            Url::parse("http://renderer:3000/").unwrap(),
            Url::parse("https://ple.test/").unwrap(),
        )
    }

    #[test]
    fn projects_inert_wrapper_and_stable_assets() {
        let (renderer, ple) = base();
        let document = project(
            STOCK,
            &renderer,
            &ple,
            "https://ple.test/api/webwork-assets",
        )
        .unwrap();
        assert!(document.contains("name=\"AnSwEr0001\" value=\"&amp;\""));
        assert!(
            document
                .contains("https://ple.test/api/webwork-assets/webwork2_files/css/bootstrap.css")
        );
        assert!(document.contains("https://ple.test/api/webwork-assets/pg_files/css/question.css"));
        assert!(document.contains("src=\"pg_files/tmp/images/private.png\""));
        assert!(!document.contains("sessionJWT"));
        assert!(!document.contains("action=\""));
        assert!(!document.contains("<base"));
        assert!(!document.contains("onload="));
        assert!(!document.contains("+         "));
    }

    #[test]
    fn review_disables_controls_and_adds_answer_markup() {
        let (renderer, ple) = base();
        let document = project_answer_review(
            STOCK,
            "<ol class=\"answer-list\"><li>Correct &amp; escaped</li></ol>",
            &renderer,
            &ple,
            "https://ple.test/api/webwork-assets",
        )
        .unwrap();
        let parsed = Html::parse_document(&document);
        let answers = Selector::parse("input[name='AnSwEr0001']").unwrap();
        assert!(
            parsed
                .select(&answers)
                .all(|answer| answer.value().attr("disabled").is_some())
        );
        assert!(document.contains("<ol class=\"answer-list\"><li>Correct &amp; escaped</li></ol>"));
    }

    #[test]
    fn rewrites_the_selected_asset_node_not_matching_article_text() {
        let (renderer, ple) = base();
        let document = project(
            &STOCK.replace(
                r#"<img src="/webwork2_files/images/icon.png">"#,
                r#"<article>src="/webwork2_files/images/icon.png"</article><img src="/webwork2_files/images/icon.png">"#,
            ),
            &renderer,
            &ple,
            "https://ple.test/api/webwork-assets",
        )
        .unwrap();
        assert!(document.contains(r#"<article>src="/webwork2_files/images/icon.png"</article>"#));
        let parsed = Html::parse_document(&document);
        let images = Selector::parse("img").unwrap();
        assert!(parsed.select(&images).any(|image| {
            image.value().attr("src")
                == Some("https://ple.test/api/webwork-assets/webwork2_files/images/icon.png")
        }));
    }

    #[test]
    fn rejects_external_assets() {
        let (renderer, ple) = base();
        assert!(
            project(
                &STOCK.replace("pg_files/js/math.js", "https://example.test/math.js"),
                &renderer,
                &ple,
                "https://ple.test/api/webwork-assets",
            )
            .is_err()
        );
    }

    #[test]
    fn maps_known_stock_cdn_dependencies_to_the_private_renderer() {
        let (renderer, ple) = base();
        let document = project(
            &STOCK.replace(
                "pg_files/js/math.js",
                "https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js",
            ),
            &renderer,
            &ple,
            "https://ple.test/api/webwork-assets",
        )
        .unwrap();
        assert!(document.contains(
            "https://ple.test/api/webwork-assets/webwork2_files/node_modules/jquery/dist/jquery.min.js"
        ));
    }

    #[test]
    fn maps_only_the_stock_rdkit_script_to_the_local_dependency_route() {
        let (renderer, ple) = base();
        let document = project(
            &STOCK.replace(
                "pg_files/js/math.js",
                "https://unpkg.com/@rdkit/rdkit/dist/RDKit_minimal.js",
            ),
            &renderer,
            &ple,
            "https://ple.test/api/webwork-assets",
        )
        .unwrap();
        assert!(
            document.contains(r#"src="/api/author-content-dependencies/rdkit/RDKit_minimal.js""#)
        );
    }

    #[test]
    fn accepts_encoded_stock_versions_and_maps_pg_cdn_packages_to_pg_files() {
        let (renderer, ple) = base();
        let document = project(
            &STOCK
                .replace(
                    "bootstrap.css?version=5.3.0",
                    "bootstrap.css?version=%7E5.2.3",
                )
                .replace(
                    "pg_files/js/math.js",
                    "https://cdn.jsdelivr.net/npm/mathquill@0.10.1/build/mathquill.min.js",
                ),
            &renderer,
            &ple,
            "https://ple.test/api/webwork-assets",
        )
        .unwrap();
        assert!(document.contains(
            "https://ple.test/api/webwork-assets/pg_files/node_modules/mathquill/build/mathquill.min.js"
        ));
    }
}
