//! PostgreSQL persistence for WebAuthn passkey ceremonies and credentials.

use question_model::{AccountId, UserRole};
use sqlx::{Postgres, Row, Transaction};
use uuid::Uuid;

use super::Pool;
use super::connection::{map_sqlx_error, parse_account_id};
use crate::{AuthenticatedAccount, AuthenticationSecretHash, StoreError};

const MAX_PASSKEY_STATE_BYTES: usize = 16 * 1024;
const PASSKEY_CEREMONY_SECONDS: i64 = 5 * 60;

/// Dedicated least-privilege store for server-held WebAuthn ceremony state.
#[derive(Clone)]
pub struct PostgresPasskeyStore {
    pool: Pool,
}

impl PostgresPasskeyStore {
    /// Binds the attested API pool to passkey-only PostgreSQL procedures.
    pub fn new(pool: Pool) -> Self {
        Self { pool }
    }

    async fn begin(&self) -> Result<Transaction<'_, Postgres>, StoreError> {
        let mut transaction = self.pool.begin().await.map_err(map_sqlx_error)?;
        sqlx::query("SET LOCAL ROLE ple_auth")
            .execute(&mut *transaction)
            .await
            .map_err(map_sqlx_error)?;
        Ok(transaction)
    }

    /// Starts a short-lived, browser-bound registration or discoverable-sign-in ceremony.
    pub async fn start_ceremony(
        &self,
        ceremony: Uuid,
        account: Option<&AccountId>,
        browser_binding: AuthenticationSecretHash,
        state: &[u8],
    ) -> Result<bool, StoreError> {
        validate_state(state)?;
        let mut transaction = self.begin().await?;
        let started = sqlx::query_scalar::<_, bool>(
            "SELECT ple_api.start_passkey_ceremony($1, $2, decode($3, 'hex'), $4, $5)",
        )
        .bind(ceremony)
        .bind(account.map(AccountId::as_str))
        .bind(hex(&browser_binding.as_bytes()))
        .bind(state)
        .bind(PASSKEY_CEREMONY_SECONDS)
        .fetch_one(&mut *transaction)
        .await
        .map_err(map_sqlx_error)?;
        transaction.commit().await.map_err(map_sqlx_error)?;
        Ok(started)
    }

    /// Atomically claims a matching ceremony state for one WebAuthn completion.
    pub async fn take_ceremony(
        &self,
        ceremony: Uuid,
        account: Option<&AccountId>,
        browser_binding: AuthenticationSecretHash,
    ) -> Result<Option<Vec<u8>>, StoreError> {
        let mut transaction = self.begin().await?;
        let state = sqlx::query_scalar(
            "SELECT state FROM ple_api.take_passkey_ceremony($1, $2, decode($3, 'hex'))",
        )
        .bind(ceremony)
        .bind(account.map(AccountId::as_str))
        .bind(hex(&browser_binding.as_bytes()))
        .fetch_optional(&mut *transaction)
        .await
        .map_err(map_sqlx_error)?;
        transaction.commit().await.map_err(map_sqlx_error)?;
        Ok(state)
    }

    /// Returns the same Account's approved email and active credentials for registration.
    pub async fn registration_details(
        &self,
        account: &AccountId,
    ) -> Result<Option<(String, Vec<Vec<u8>>)>, StoreError> {
        let mut transaction = self.begin().await?;
        let rows = sqlx::query("SELECT email, state FROM ple_api.passkey_registration_details($1)")
            .bind(account.as_str())
            .fetch_all(&mut *transaction)
            .await
            .map_err(map_sqlx_error)?;
        transaction.commit().await.map_err(map_sqlx_error)?;
        let Some(first) = rows.first() else {
            return Ok(None);
        };
        let email: String = first.try_get("email").map_err(map_sqlx_error)?;
        let states: Vec<Vec<u8>> = rows
            .iter()
            .filter_map(|row| {
                row.try_get::<Option<Vec<u8>>, _>("state")
                    .map_err(map_sqlx_error)
                    .transpose()
            })
            .collect::<Result<Vec<_>, StoreError>>()?;
        Ok(Some((email, states)))
    }

    /// Adds one verified credential for an active Student or Instructor Account.
    pub async fn register_credential(
        &self,
        account: &AccountId,
        credential_hash: AuthenticationSecretHash,
        credential_state: &[u8],
    ) -> Result<bool, StoreError> {
        validate_state(credential_state)?;
        let mut transaction = self.begin().await?;
        let registered = sqlx::query_scalar::<_, bool>(
            "SELECT ple_api.register_passkey_credential($1, decode($2, 'hex'), $3)",
        )
        .bind(account.as_str())
        .bind(hex(&credential_hash.as_bytes()))
        .bind(credential_state)
        .fetch_one(&mut *transaction)
        .await
        .map_err(map_sqlx_error)?;
        transaction.commit().await.map_err(map_sqlx_error)?;
        Ok(registered)
    }

    /// Resolves one active credential without exposing an email or other account facts.
    pub async fn find_credential(
        &self,
        credential_hash: AuthenticationSecretHash,
    ) -> Result<Option<(AuthenticatedAccount, Vec<u8>)>, StoreError> {
        let mut transaction = self.begin().await?;
        let row = sqlx::query(
            "SELECT account_id, user_role, state FROM ple_api.find_passkey_credential(decode($1, 'hex'))",
        )
        .bind(hex(&credential_hash.as_bytes()))
        .fetch_optional(&mut *transaction)
        .await
        .map_err(map_sqlx_error)?;
        let credential = row
            .map(|row| {
                let account = parse_account_id(row.try_get("account_id").map_err(map_sqlx_error)?)?;
                let user_role = decode_user_role(
                    &row.try_get::<String, _>("user_role")
                        .map_err(map_sqlx_error)?,
                )?;
                let state = row.try_get("state").map_err(map_sqlx_error)?;
                Result::<_, StoreError>::Ok((AuthenticatedAccount { account, user_role }, state))
            })
            .transpose()?;
        transaction.commit().await.map_err(map_sqlx_error)?;
        Ok(credential)
    }

    /// Persists a verifier-updated credential only when its prior state still matches.
    pub async fn update_credential(
        &self,
        account: &AccountId,
        credential_hash: AuthenticationSecretHash,
        previous_state: &[u8],
        new_state: &[u8],
    ) -> Result<bool, StoreError> {
        validate_state(previous_state)?;
        validate_state(new_state)?;
        let mut transaction = self.begin().await?;
        let updated = sqlx::query_scalar::<_, bool>(
            "SELECT ple_api.update_passkey_credential($1, decode($2, 'hex'), $3, $4)",
        )
        .bind(account.as_str())
        .bind(hex(&credential_hash.as_bytes()))
        .bind(previous_state)
        .bind(new_state)
        .fetch_one(&mut *transaction)
        .await
        .map_err(map_sqlx_error)?;
        transaction.commit().await.map_err(map_sqlx_error)?;
        Ok(updated)
    }
}

fn validate_state(state: &[u8]) -> Result<(), StoreError> {
    if state.is_empty() || state.len() > MAX_PASSKEY_STATE_BYTES {
        return Err(StoreError::InvalidRecord(
            "passkey state must contain 1 through 16384 bytes".into(),
        ));
    }
    Ok(())
}

fn decode_user_role(value: &str) -> Result<UserRole, StoreError> {
    match value {
        "student" => Ok(UserRole::Student),
        "instructor" => Ok(UserRole::Instructor),
        _ => Err(StoreError::Unavailable(
            "stored passkey User Role is invalid".to_string(),
        )),
    }
}

fn hex(value: &[u8; 32]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(64);
    for byte in value {
        output.push(HEX[usize::from(byte >> 4)] as char);
        output.push(HEX[usize::from(byte & 0x0f)] as char);
    }
    output
}

#[cfg(test)]
mod tests {
    use super::validate_state;

    #[test]
    fn passkey_state_has_a_small_fixed_upper_bound() {
        assert!(validate_state(&[]).is_err());
        assert!(validate_state(&vec![0; 16 * 1024]).is_ok());
        assert!(validate_state(&vec![0; 16 * 1024 + 1]).is_err());
    }
}
