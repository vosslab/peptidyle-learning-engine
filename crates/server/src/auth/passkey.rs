//! Account-bound WebAuthn enrollment and discoverable passwordless sign-in.

use std::sync::Arc;

use axum::{
    Extension, Json, Router,
    extract::{DefaultBodyLimit, Path, State},
    http::{HeaderMap, HeaderValue, StatusCode, header::SET_COOKIE},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use learning_data_access::{
    AuthenticationSecretHash, PasswordlessLoginMethod, SessionStore, StoreError,
    postgres::PostgresPasskeyStore,
};
use question_model::UserRole;
use serde::Serialize;
use serde_json::Value;
use url::Url;
use uuid::Uuid;

use super::{
    AcceptedBrowserOrigin, AuthError, AuthenticatedSession, SessionConfig,
    issue_passwordless_login, joined_cookie_header, no_store,
    passkey_verifier::{PasskeyVerifier, credential_id},
    resolve_session,
    session_cookie::{PendingMfaToken, pending_passkey_cookie, presented_pending_passkey_token},
};

const MAX_CREDENTIAL_BODY_BYTES: usize = 32 * 1024;

struct PasskeyRouteState {
    origin: String,
    verifier: PasskeyVerifier,
    store: PostgresPasskeyStore,
    sessions: Arc<dyn SessionStore>,
    session_config: SessionConfig,
}

pub(crate) fn passkey_router(
    origin: Url,
    store: PostgresPasskeyStore,
    sessions: Arc<dyn SessionStore>,
    session_config: SessionConfig,
) -> anyhow::Result<Router> {
    let Some(verifier) = PasskeyVerifier::new(&origin)? else {
        return Ok(Router::new());
    };
    let state = Arc::new(PasskeyRouteState {
        verifier,
        origin: origin.origin().ascii_serialization(),
        store,
        sessions,
        session_config,
    });
    Ok(Router::new()
        .route("/api/auth/passkeys/availability", get(availability))
        .route(
            "/api/auth/passkeys/registration/start",
            post(registration_start),
        )
        .route(
            "/api/auth/passkeys/registration/complete/{ceremony_id}",
            post(registration_complete),
        )
        .route(
            "/api/auth/passkeys/authentication/start",
            post(authentication_start),
        )
        .route(
            "/api/auth/passkeys/authentication/complete/{ceremony_id}",
            post(authentication_complete),
        )
        .layer(DefaultBodyLimit::max(MAX_CREDENTIAL_BODY_BYTES))
        .with_state(state))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Started<T> {
    ceremony_id: Uuid,
    public_key: T,
}

async fn availability(
    State(state): State<Arc<PasskeyRouteState>>,
    Extension(origin): Extension<AcceptedBrowserOrigin>,
) -> Result<Response, PasskeyError> {
    state.require_origin(&origin)?;
    Ok(available_json(serde_json::json!({ "available": true })))
}

async fn registration_start(
    State(state): State<Arc<PasskeyRouteState>>,
    Extension(origin): Extension<AcceptedBrowserOrigin>,
    headers: HeaderMap,
) -> Result<Response, PasskeyError> {
    state.require_origin(&origin)?;
    let session = state.enrollment_session(&headers).await?;
    let account = &session.record.account;
    let (display_name, credentials) = state
        .store
        .registration_details(account)
        .await?
        .ok_or(PasskeyError::Denied)?;
    let started = state
        .verifier
        .begin_registration(account, &display_name, &credentials)
        .await
        .map_err(|_| PasskeyError::Unavailable)?;
    let ceremony_id = Uuid::now_v7();
    let persisted = state
        .store
        .start_ceremony(
            ceremony_id,
            Some(account),
            session_binding(&session),
            &started.state,
        )
        .await?;
    if !persisted {
        return Err(PasskeyError::Retry);
    }
    Ok(available_json(Started {
        ceremony_id,
        public_key: started.public_key,
    }))
}

async fn registration_complete(
    State(state): State<Arc<PasskeyRouteState>>,
    Extension(origin): Extension<AcceptedBrowserOrigin>,
    Path(ceremony_id): Path<Uuid>,
    headers: HeaderMap,
    Json(credential): Json<Value>,
) -> Result<Response, PasskeyError> {
    state.require_origin(&origin)?;
    let session = state.enrollment_session(&headers).await?;
    let account = &session.record.account;
    let verifier_state = state
        .store
        .take_ceremony(ceremony_id, Some(account), session_binding(&session))
        .await?
        .ok_or(PasskeyError::Denied)?;
    let verified = state
        .verifier
        .finish_registration(account, &verifier_state, &credential)
        .await
        .map_err(|_| PasskeyError::Denied)?;
    let id = credential_id(&verified.credential_id).map_err(|_| PasskeyError::Unavailable)?;
    let credential_hash = AuthenticationSecretHash::compute(&id);
    let credential_state =
        serde_json::to_vec(&verified.credential_state).map_err(|_| PasskeyError::Unavailable)?;
    if !state
        .store
        .register_credential(account, credential_hash, &credential_state)
        .await?
    {
        return Err(PasskeyError::Retry);
    }
    Ok(completed())
}

async fn authentication_start(
    State(state): State<Arc<PasskeyRouteState>>,
    Extension(origin): Extension<AcceptedBrowserOrigin>,
    headers: HeaderMap,
) -> Result<Response, PasskeyError> {
    state.require_origin(&origin)?;
    let cookies = joined_cookie_header(&headers);
    let binding = match presented_pending_passkey_token(cookies.as_deref()) {
        Some(binding) => binding,
        None => PendingMfaToken::generate().map_err(|_| PasskeyError::Unavailable)?,
    };
    let started = state
        .verifier
        .begin_authentication()
        .await
        .map_err(|_| PasskeyError::Unavailable)?;
    let ceremony_id = Uuid::now_v7();
    if !state
        .store
        .start_ceremony(ceremony_id, None, binding.hash(), &started.state)
        .await?
    {
        return Err(PasskeyError::Retry);
    }
    let cookie = pending_passkey_cookie(&binding, state.session_config);
    let mut response = available_json(Started {
        ceremony_id,
        public_key: started.public_key,
    });
    set_cookie(&mut response, &cookie.to_string())?;
    Ok(response)
}

async fn authentication_complete(
    State(state): State<Arc<PasskeyRouteState>>,
    Extension(origin): Extension<AcceptedBrowserOrigin>,
    Path(ceremony_id): Path<Uuid>,
    headers: HeaderMap,
    Json(credential): Json<Value>,
) -> Result<Response, PasskeyError> {
    state.require_origin(&origin)?;
    let cookies = joined_cookie_header(&headers);
    let binding =
        presented_pending_passkey_token(cookies.as_deref()).ok_or(PasskeyError::Denied)?;
    let verifier_state = state
        .store
        .take_ceremony(ceremony_id, None, binding.hash())
        .await?
        .ok_or(PasskeyError::Denied)?;
    let raw_id = credential["rawId"].as_str().ok_or(PasskeyError::Denied)?;
    let id = credential_id(raw_id).map_err(|_| PasskeyError::Denied)?;
    let credential_hash = AuthenticationSecretHash::compute(&id);
    let (account, old_state) = state
        .store
        .find_credential(credential_hash)
        .await?
        .ok_or(PasskeyError::Denied)?;
    let verified = state
        .verifier
        .finish_authentication(&account.account, &verifier_state, &old_state, &credential)
        .await
        .map_err(|_| PasskeyError::Denied)?;
    if credential_id(&verified.credential_id).map_err(|_| PasskeyError::Unavailable)? != id {
        return Err(PasskeyError::Denied);
    }
    let new_state =
        serde_json::to_vec(&verified.credential_state).map_err(|_| PasskeyError::Unavailable)?;
    if !state
        .store
        .update_credential(&account.account, credential_hash, &old_state, &new_state)
        .await?
    {
        return Err(PasskeyError::Retry);
    }
    let issued = issue_passwordless_login(
        state.sessions.as_ref(),
        account.account,
        account.user_role,
        PasswordlessLoginMethod::Passkey,
        state.session_config,
    )
    .await
    .map_err(|_| PasskeyError::Unavailable)?
    .ok_or(PasskeyError::Denied)?;
    let mut response = completed();
    set_cookie(&mut response, &issued.set_cookie)?;
    Ok(response)
}

impl PasskeyRouteState {
    fn require_origin(&self, origin: &AcceptedBrowserOrigin) -> Result<(), PasskeyError> {
        if origin.0.as_ref() != self.origin {
            return Err(PasskeyError::Disabled);
        }
        Ok(())
    }

    async fn enrollment_session(
        &self,
        headers: &HeaderMap,
    ) -> Result<AuthenticatedSession, PasskeyError> {
        let cookies = joined_cookie_header(headers);
        let session = resolve_session(self.sessions.as_ref(), cookies.as_deref())
            .await
            .map_err(|error| match error {
                AuthError::Unauthenticated => PasskeyError::Denied,
                _ => PasskeyError::Unavailable,
            })?;
        if !matches!(
            session.record.user_role,
            UserRole::Student | UserRole::Instructor
        ) {
            return Err(PasskeyError::Denied);
        }
        Ok(session)
    }
}

fn session_binding(session: &AuthenticatedSession) -> AuthenticationSecretHash {
    AuthenticationSecretHash::compute(session.record.id.as_uuid().as_bytes())
}

fn available_json(body: impl Serialize) -> Response {
    no_store(Json(body).into_response())
}

fn completed() -> Response {
    available_json(serde_json::json!({ "completed": true }))
}

fn set_cookie(response: &mut Response, cookie: &str) -> Result<(), PasskeyError> {
    let header = HeaderValue::from_str(cookie).map_err(|_| PasskeyError::Unavailable)?;
    response.headers_mut().append(SET_COOKIE, header);
    Ok(())
}

enum PasskeyError {
    Disabled,
    Denied,
    Retry,
    Unavailable,
}

impl From<StoreError> for PasskeyError {
    fn from(_: StoreError) -> Self {
        Self::Unavailable
    }
}

impl IntoResponse for PasskeyError {
    fn into_response(self) -> Response {
        let (status, message) = match self {
            Self::Disabled => (StatusCode::NOT_FOUND, "passkeys unavailable on this origin"),
            Self::Denied => (StatusCode::UNAUTHORIZED, "passkey could not be verified"),
            Self::Retry => (StatusCode::CONFLICT, "start a new passkey request"),
            Self::Unavailable => (
                StatusCode::SERVICE_UNAVAILABLE,
                "passkey service unavailable",
            ),
        };
        no_store((status, Json(serde_json::json!({ "error": message }))).into_response())
    }
}
