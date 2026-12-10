//! Provider-neutral authentication and replica-safe sessions.
//!
//! A credential provider establishes an Account and immutable User Role. This module then
//! mints a 256-bit opaque cookie credential, persists only its SHA-256 hash,
//! and resolves an authenticated account session from the database row. Request
//! parameters, headers, and bodies never construct authenticated identity.

use std::sync::Arc;

use axum::extract::State;
use axum::http::header::{CACHE_CONTROL, COOKIE, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use cookie::{Cookie, SameSite};
use learning_data_access::{
    AuthenticationCeremonyLifetime, AuthenticationSecretHash, PasswordlessLoginMethod,
    PendingSysadminTotpAttestation, SessionLifetime, SessionRecord, SessionStore, StoreError,
    SysadminTotpAttestationId, SysadminTotpCounter, SysadminTotpSeed, SysadminTotpStore,
    SysadminTotpVerificationReservation, passwordless_primary_account,
};
use question_model::{AccountId, UserRole};
use serde::Serialize;

#[path = "auth/browser_boundary.rs"]
mod browser_boundary;
#[path = "auth/email_code.rs"]
mod email_code;
#[path = "auth/live_demo.rs"]
mod live_demo;
#[path = "auth/passkey.rs"]
mod passkey;
#[path = "auth/passkey_verifier.rs"]
mod passkey_verifier;
#[path = "auth/session_cookie.rs"]
mod session_cookie;
#[path = "auth/sysadmin_totp.rs"]
mod sysadmin_totp;

pub(crate) use browser_boundary::{
    AcceptedBrowserOrigin, ProductionBrowserBoundary, document_parent_origin,
    production_cookie_boundary,
};
pub use email_code::email_code_router;
pub use live_demo::{
    SeededDemoAccount, SeededDemoConfig, SeededDemoPersona, live_demo_mfa_router, live_demo_router,
};
pub(crate) use passkey::passkey_router;
use session_cookie::{SessionToken, presented_token, session_cookie, wire_cookie_name};
pub use sysadmin_totp::{
    PrimaryAuthenticationOutcome, SysadminTotpCompletionRequest, SysadminTotpPendingResponse,
    establish_primary_authentication, sysadmin_totp_router,
};

const SESSION_COOKIE_NAME: &str = "ple_session";
const SESSION_TOKEN_BYTES: usize = 32;
const TOKEN_GENERATION_ATTEMPTS: usize = 3;
/// HTTP setting selected for the application's deployment context.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CookieTransport {
    /// Normal HTTPS navigation, protected against cross-site requests.
    FirstPartyHttps,
}

/// Validated cookie and database-session policy.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SessionConfig {
    lifetime: SessionLifetime,
    transport: CookieTransport,
}

/// Combines the independently least-privileged session and TOTP adapters for
/// the authentication routes only. It does not grant either adapter an
/// additional database role. ASVS 8.2.1.
#[derive(Clone)]
pub struct AuthenticationStores<S, T> {
    sessions: Arc<S>,
    sysadmin_totp: Arc<T>,
}

impl<S, T> AuthenticationStores<S, T> {
    /// Retains each server-owned adapter behind its original typed boundary.
    pub fn new(sessions: Arc<S>, sysadmin_totp: Arc<T>) -> Self {
        Self {
            sessions,
            sysadmin_totp,
        }
    }
}

#[async_trait::async_trait]
impl<S, T> SessionStore for AuthenticationStores<S, T>
where
    S: SessionStore,
    T: Send + Sync,
{
    async fn create_session(
        &self,
        token_hash: learning_data_access::SessionTokenHash,
        account: AccountId,
        lifetime: SessionLifetime,
    ) -> Result<SessionRecord, StoreError> {
        self.sessions
            .create_session(token_hash, account, lifetime)
            .await
    }

    async fn resolve_session(
        &self,
        token_hash: learning_data_access::SessionTokenHash,
    ) -> Result<Option<SessionRecord>, StoreError> {
        self.sessions.resolve_session(token_hash).await
    }

    async fn revoke_session(
        &self,
        token_hash: learning_data_access::SessionTokenHash,
    ) -> Result<(), StoreError> {
        self.sessions.revoke_session(token_hash).await
    }
}

#[async_trait::async_trait]
impl<S, T> SysadminTotpStore for AuthenticationStores<S, T>
where
    S: Send + Sync,
    T: SysadminTotpStore,
{
    async fn provision_sysadmin_totp_seed(
        &self,
        account: AccountId,
        seed: SysadminTotpSeed,
    ) -> Result<(), StoreError> {
        self.sysadmin_totp
            .provision_sysadmin_totp_seed(account, seed)
            .await
    }

    async fn create_pending_sysadmin_totp_attestation(
        &self,
        account: AccountId,
        browser_binding_hash: AuthenticationSecretHash,
        lifetime: AuthenticationCeremonyLifetime,
    ) -> Result<Option<SysadminTotpAttestationId>, StoreError> {
        self.sysadmin_totp
            .create_pending_sysadmin_totp_attestation(account, browser_binding_hash, lifetime)
            .await
    }

    async fn load_pending_sysadmin_totp_attestation(
        &self,
        attestation: SysadminTotpAttestationId,
        browser_binding_hash: AuthenticationSecretHash,
    ) -> Result<Option<PendingSysadminTotpAttestation>, StoreError> {
        self.sysadmin_totp
            .load_pending_sysadmin_totp_attestation(attestation, browser_binding_hash)
            .await
    }

    async fn reserve_sysadmin_totp_verification_attempt(
        &self,
        attestation: SysadminTotpAttestationId,
        browser_binding_hash: AuthenticationSecretHash,
    ) -> Result<Option<SysadminTotpVerificationReservation>, StoreError> {
        self.sysadmin_totp
            .reserve_sysadmin_totp_verification_attempt(attestation, browser_binding_hash)
            .await
    }

    async fn consume_sysadmin_totp_attestation_into_session(
        &self,
        attestation: SysadminTotpAttestationId,
        browser_binding_hash: AuthenticationSecretHash,
        counter: SysadminTotpCounter,
        token_hash: learning_data_access::SessionTokenHash,
        lifetime: SessionLifetime,
    ) -> Result<Option<SessionRecord>, StoreError> {
        self.sysadmin_totp
            .consume_sysadmin_totp_attestation_into_session(
                attestation,
                browser_binding_hash,
                counter,
                token_hash,
                lifetime,
            )
            .await
    }
}

impl SessionConfig {
    /// Creates a session policy with a positive lifetime.
    pub fn new(lifetime: SessionLifetime, transport: CookieTransport) -> Self {
        Self {
            lifetime,
            transport,
        }
    }

    /// Database-authoritative lifetime.
    pub fn lifetime(self) -> SessionLifetime {
        self.lifetime
    }

    /// Selected deployment transport.
    pub fn transport(self) -> CookieTransport {
        self.transport
    }

    fn secure(self) -> bool {
        true
    }

    fn same_site(self) -> SameSite {
        SameSite::Lax
    }
}

/// Issued database session and the header value sent to the browser.
#[derive(Clone, PartialEq, Eq)]
pub struct IssuedSession {
    /// Persisted session metadata, containing only the token hash.
    pub record: SessionRecord,
    /// Complete `Set-Cookie` value; the only returned value containing the token.
    pub set_cookie: String,
}

impl std::fmt::Debug for IssuedSession {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("IssuedSession")
            .field("record", &self.record)
            .field("set_cookie", &"[redacted]")
            .finish()
    }
}

/// Authenticated account session resolved from server-side session storage.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuthenticatedSession {
    /// Active session metadata resolved from shared storage.
    pub record: SessionRecord,
    /// Request-derived private session capability carried by trusted server
    /// operations. It never enters a browser DTO.
    pub(crate) session_hash: learning_data_access::SessionTokenHash,
}

/// Browser-safe signed-in identity response.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthSessionResponse {
    /// Literal true for this authenticated response shape.
    pub authenticated: bool,
    /// Browser-safe identity with one immutable User Role and no credential.
    pub account: AuthAccountResponse,
}

/// Browser-safe authenticated Account data nested in [`AuthSessionResponse`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthAccountResponse {
    /// Authenticated Account, not a course-work record identifier.
    pub id: AccountId,
    /// Immutable Account User Role.
    pub user_role: UserRole,
}

impl AuthenticatedSession {
    /// Builds the browser-safe current-session response.
    pub fn response(&self) -> AuthSessionResponse {
        session_response(&self.record)
    }
}

/// Browser-safe response returned after successful sign-out.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct SignedOutResponse {
    /// Literal false after the browser credential is cleared.
    pub authenticated: bool,
}

/// Authentication failure mapped by the future HTTP route layer.
#[derive(Debug)]
pub enum AuthError {
    /// Missing, malformed, expired, revoked, or unknown cookie.
    Unauthenticated,
    /// A dependency needed for authentication was unavailable.
    Unavailable(String),
    /// The operating system could not supply cryptographic randomness.
    Randomness(getrandom::Error),
}

impl std::fmt::Display for AuthError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Unauthenticated => formatter.write_str("authentication required"),
            Self::Unavailable(message) => {
                write!(formatter, "authentication unavailable: {message}")
            }
            Self::Randomness(error) => write!(formatter, "secure randomness unavailable: {error}"),
        }
    }
}

impl std::error::Error for AuthError {}

/// Builds the provider-neutral session resolution and complete sign-out routes.
pub fn session_router<S>(sessions: Arc<S>, config: SessionConfig) -> Router
where
    S: SessionStore + 'static,
{
    let state = SessionRouteState { sessions, config };
    Router::new()
        .route("/api/auth/session", get(session_handler::<S>))
        .route("/api/auth/logout", post(logout_handler::<S>))
        .with_state(state)
}

/// Issues a Student or Instructor session only after an email-code or passkey proof.
///
/// A Sysadmin role returns `Ok(None)` so this path cannot open a Sysadmin session
/// or accept a password.
pub async fn issue_passwordless_login(
    sessions: &dyn SessionStore,
    account: AccountId,
    user_role: UserRole,
    method: PasswordlessLoginMethod,
    config: SessionConfig,
) -> Result<Option<IssuedSession>, AuthError> {
    let Some(primary) = passwordless_primary_account(account, user_role, method) else {
        return Ok(None);
    };
    issue_session(sessions, primary.account, config)
        .await
        .map(Some)
}

/// Issues a session after a trusted provider has established an existing Account.
pub async fn issue_session(
    sessions: &dyn SessionStore,
    account: AccountId,
    config: SessionConfig,
) -> Result<IssuedSession, AuthError> {
    for _ in 0..TOKEN_GENERATION_ATTEMPTS {
        let token = SessionToken::generate().map_err(AuthError::Randomness)?;
        let token_hash = token.hash();
        match sessions
            .create_session(token_hash, account.clone(), config.lifetime())
            .await
        {
            Ok(record) => {
                return Ok(IssuedSession {
                    record,
                    set_cookie: session_cookie(&token, config).to_string(),
                });
            }
            Err(StoreError::AlreadyExists) => continue,
            Err(error) => return Err(AuthError::Unavailable(error.to_string())),
        }
    }
    Err(AuthError::Unavailable(
        "repeated session-token collision".to_string(),
    ))
}

/// Resolves a cookie against shared storage and derives the authenticated account session.
pub async fn resolve_session(
    sessions: &dyn SessionStore,
    cookie_header: Option<&str>,
) -> Result<AuthenticatedSession, AuthError> {
    let token = presented_token(cookie_header).ok_or(AuthError::Unauthenticated)?;
    let record = sessions
        .resolve_session(token.hash())
        .await
        .map_err(|error| AuthError::Unavailable(error.to_string()))?
        .ok_or(AuthError::Unauthenticated)?;
    Ok(AuthenticatedSession {
        record,
        session_hash: token.hash(),
    })
}

/// Revokes the presented session. Missing or malformed cookies are safe no-ops.
pub async fn revoke_session(
    sessions: &dyn SessionStore,
    cookie_header: Option<&str>,
) -> Result<(), AuthError> {
    if let Some(token) = presented_token(cookie_header) {
        sessions
            .revoke_session(token.hash())
            .await
            .map_err(|error| AuthError::Unavailable(error.to_string()))?;
    }
    Ok(())
}

/// Builds the deletion cookie returned after sign-out.
pub fn clear_session_cookie(config: SessionConfig) -> String {
    Cookie::build((wire_cookie_name(SESSION_COOKIE_NAME, config), ""))
        .path("/")
        .http_only(true)
        .secure(config.secure())
        .same_site(config.same_site())
        .max_age(cookie::time::Duration::ZERO)
        .build()
        .to_string()
}

struct SessionRouteState<S> {
    sessions: Arc<S>,
    config: SessionConfig,
}

impl<S> Clone for SessionRouteState<S> {
    fn clone(&self) -> Self {
        Self {
            sessions: Arc::clone(&self.sessions),
            config: self.config,
        }
    }
}

async fn session_handler<S>(
    State(state): State<SessionRouteState<S>>,
    headers: HeaderMap,
) -> Response
where
    S: SessionStore + 'static,
{
    let cookie_header = joined_cookie_header(&headers);
    match resolve_session(state.sessions.as_ref(), cookie_header.as_deref()).await {
        Ok(authenticated) => no_store(Json(authenticated.response()).into_response()),
        Err(error) => auth_error_response(error),
    }
}

async fn logout_handler<S>(
    State(state): State<SessionRouteState<S>>,
    headers: HeaderMap,
) -> Response
where
    S: SessionStore + 'static,
{
    let cookie_header = joined_cookie_header(&headers);
    let session_result = revoke_session(state.sessions.as_ref(), cookie_header.as_deref()).await;
    let (mut response, revoked) = match session_result {
        Ok(()) => (
            Json(SignedOutResponse {
                authenticated: false,
            })
            .into_response(),
            true,
        ),
        Err(error) => (auth_error_response(error), false),
    };
    if revoked && let Ok(value) = HeaderValue::from_str(&clear_session_cookie(state.config)) {
        response.headers_mut().append(SET_COOKIE, value);
    }
    no_store(response)
}

fn session_response(record: &SessionRecord) -> AuthSessionResponse {
    AuthSessionResponse {
        authenticated: true,
        account: AuthAccountResponse {
            id: record.account.clone(),
            user_role: record.user_role,
        },
    }
}

/// Combines cookie headers without accepting non-text credential bytes (ASVS 2.2.1).
pub(crate) fn joined_cookie_header(headers: &HeaderMap) -> Option<String> {
    let values = headers
        .get_all(COOKIE)
        .iter()
        .map(|value| value.to_str().ok())
        .collect::<Option<Vec<_>>>()?;
    (!values.is_empty()).then(|| values.join("; "))
}

pub(crate) fn auth_error_response(error: AuthError) -> Response {
    let (status, message) = match error {
        AuthError::Unauthenticated => (StatusCode::UNAUTHORIZED, "authentication required"),
        AuthError::Unavailable(_) | AuthError::Randomness(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            "authentication unavailable",
        ),
    };
    no_store((status, Json(serde_json::json!({ "error": message }))).into_response())
}

pub(crate) fn no_store(mut response: Response) -> Response {
    response
        .headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cookie_headers_preserve_one_session_and_reject_ambiguous_or_invalid_credentials() {
        let mut headers = HeaderMap::new();
        assert!(joined_cookie_header(&headers).is_none());
        let token = SessionToken([7; SESSION_TOKEN_BYTES]);
        let config = SessionConfig::new(
            SessionLifetime::from_seconds(3_600).expect("positive lifetime"),
            CookieTransport::FirstPartyHttps,
        );
        let cookie = session_cookie(&token, config);
        let header = HeaderValue::from_str(&format!("{}={}", cookie.name(), cookie.value()))
            .expect("encoded session cookie");
        headers.append(COOKIE, header.clone());
        headers.append(COOKIE, HeaderValue::from_static("theme=contrast"));
        assert!(presented_token(joined_cookie_header(&headers).as_deref()) == Some(token));
        headers.append(COOKIE, header);
        assert!(presented_token(joined_cookie_header(&headers).as_deref()).is_none());
        headers.insert(COOKIE, HeaderValue::from_bytes(b"theme=\xc3\xa9").unwrap());
        assert!(joined_cookie_header(&headers).is_none());
    }

    #[test]
    fn cookie_attributes_match_first_party_https() {
        let token = SessionToken([7; SESSION_TOKEN_BYTES]);
        let config = SessionConfig::new(
            SessionLifetime::from_seconds(3_600).expect("positive lifetime"),
            CookieTransport::FirstPartyHttps,
        );
        let first_party = session_cookie(&token, config);
        assert_eq!(first_party.http_only(), Some(true));
        assert_eq!(first_party.secure(), Some(true));
        assert_eq!(first_party.same_site(), Some(SameSite::Lax));
        assert_eq!(first_party.path(), Some("/"));
        assert_eq!(first_party.domain(), None);
        assert_eq!(first_party.max_age(), None);
        assert_eq!(first_party.expires(), None);
        assert!(!first_party.value().contains('='));
        assert_eq!(first_party.name(), "__Host-ple_session");
    }

    #[test]
    fn production_cookie_normalization_ignores_unprefixed_sensitive_injection() {
        let mut headers = HeaderMap::new();
        headers.insert(
            COOKIE,
            HeaderValue::from_static(
                "ple_session=attacker; __Host-ple_session=trusted; theme=contrast",
            ),
        );
        assert!(browser_boundary::normalize_production_cookies(&mut headers));
        assert_eq!(
            headers.get(COOKIE).and_then(|value| value.to_str().ok()),
            Some("ple_session=trusted; theme=contrast")
        );
    }

    #[test]
    fn production_origin_must_be_one_exact_value() {
        let mut headers = HeaderMap::new();
        headers.insert(
            "origin",
            HeaderValue::from_static("https://learn.example.edu"),
        );
        assert!(browser_boundary::origin_matches(
            &headers,
            "https://learn.example.edu"
        ));
        assert!(!browser_boundary::origin_matches(
            &headers,
            "https://other.example.edu"
        ));
        headers.append(
            "origin",
            HeaderValue::from_static("https://learn.example.edu"),
        );
        assert!(!browser_boundary::origin_matches(
            &headers,
            "https://learn.example.edu"
        ));
    }

    #[test]
    fn production_browser_boundary_normalizes_a_serialized_origin() {
        let boundary = ProductionBrowserBoundary::new(Arc::from("https://learn.example.edu/"))
            .expect("a root HTTPS URL is an origin");
        assert_eq!(boundary.origin.as_ref(), "https://learn.example.edu");
        assert_eq!(boundary.authority.as_ref(), "learn.example.edu");
        assert!(
            ProductionBrowserBoundary::new(Arc::from("https://user@learn.example.edu/")).is_err()
        );
    }
}
