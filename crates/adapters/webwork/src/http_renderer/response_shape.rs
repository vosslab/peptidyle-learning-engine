//! Fixed public JSON member set of the external webwork-pg-renderer image.

/// The renderer response is closed so unexpected upstream response fields refuse.
pub(super) const RESPONSE_KEYS: &[&str] = &[
    "JWT",
    "debug",
    "flags",
    "problem_result",
    "problem_state",
    "renderedHTML",
    "resources",
];

/// PG adds these private maps only for an instructor JSON response. They are
/// validated at the transport boundary and never projected into a document.
pub(super) const INSTRUCTOR_RESPONSE_KEYS: &[&str] = &[
    "JWT",
    "answers",
    "debug",
    "flags",
    "inputs",
    "pgcore",
    "problem_result",
    "problem_state",
    "renderedHTML",
    "resources",
];
