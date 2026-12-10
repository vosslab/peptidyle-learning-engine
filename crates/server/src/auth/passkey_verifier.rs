//! Invokes the packaged WebAuthn verifier with bounded JSON over private pipes.

use std::{path::PathBuf, process::Stdio, time::Duration};

use anyhow::{Context, Result, bail, ensure};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use question_model::AccountId;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::{io::AsyncWriteExt, process::Command, sync::Semaphore, time::timeout};
use url::Url;

const INSTALLED_VERIFIER: &str = "/usr/local/bin/ple-passkey-verifier";
const MAX_CREDENTIAL_ID_BYTES: usize = 1023;
const VERIFIER_TIMEOUT: Duration = Duration::from_secs(5);
const VERIFIER_CONCURRENCY: usize = 8;

pub(super) struct PasskeyVerifier {
    origin: String,
    executable: PathBuf,
    slots: Semaphore,
}

pub(super) struct StartedPasskeyCeremony {
    pub(super) public_key: Value,
    pub(super) state: Vec<u8>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Started {
    public_key: Value,
    state: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct VerifiedPasskey {
    pub(super) credential_id: String,
    pub(super) credential_state: Value,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VerifierRequest<'a> {
    origin: &'a str,
    #[serde(flatten)]
    operation: Operation<'a>,
}

#[derive(Serialize)]
#[serde(
    tag = "operation",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum Operation<'a> {
    RegistrationStart {
        account_id: &'a AccountId,
        display_name: &'a str,
        credentials: Vec<Value>,
    },
    RegistrationFinish {
        account_id: &'a AccountId,
        state: Value,
        credential: &'a Value,
    },
    AuthenticationStart,
    AuthenticationFinish {
        account_id: &'a AccountId,
        state: Value,
        stored_credential: Value,
        credential: &'a Value,
    },
}

impl PasskeyVerifier {
    pub(super) fn new(origin: &Url) -> Result<Option<Self>> {
        let configured = std::env::var_os("PLE_PASSKEY_VERIFIER_PATH");
        let executable = configured
            .as_ref()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(INSTALLED_VERIFIER));
        if configured.is_none() && !executable.is_file() {
            return Ok(None);
        }
        ensure!(
            executable.is_absolute() && executable.is_file(),
            "PLE_PASSKEY_VERIFIER_PATH must name an absolute verifier executable"
        );
        ensure!(
            origin.scheme() == "https" && origin.domain().is_some(),
            "passkeys require a canonical HTTPS origin and hostname"
        );
        Ok(Some(Self {
            origin: origin.origin().ascii_serialization(),
            executable,
            slots: Semaphore::new(VERIFIER_CONCURRENCY),
        }))
    }

    pub(super) async fn begin_registration(
        &self,
        account: &AccountId,
        display_name: &str,
        credentials: &[Vec<u8>],
    ) -> Result<StartedPasskeyCeremony> {
        let credentials = credentials
            .iter()
            .map(|state| serde_json::from_slice(state))
            .collect::<Result<_, _>>()?;
        self.start(Operation::RegistrationStart {
            account_id: account,
            display_name,
            credentials,
        })
        .await
    }

    pub(super) async fn finish_registration(
        &self,
        account: &AccountId,
        state: &[u8],
        credential: &Value,
    ) -> Result<VerifiedPasskey> {
        self.invoke(Operation::RegistrationFinish {
            account_id: account,
            state: serde_json::from_slice(state)?,
            credential,
        })
        .await
    }

    pub(super) async fn begin_authentication(&self) -> Result<StartedPasskeyCeremony> {
        self.start(Operation::AuthenticationStart).await
    }

    pub(super) async fn finish_authentication(
        &self,
        account: &AccountId,
        state: &[u8],
        stored_credential: &[u8],
        credential: &Value,
    ) -> Result<VerifiedPasskey> {
        self.invoke(Operation::AuthenticationFinish {
            account_id: account,
            state: serde_json::from_slice(state)?,
            stored_credential: serde_json::from_slice(stored_credential)?,
            credential,
        })
        .await
    }

    async fn start(&self, operation: Operation<'_>) -> Result<StartedPasskeyCeremony> {
        let started: Started = self.invoke(operation).await?;
        ensure!(started.public_key.is_object() && started.state.is_object());
        Ok(StartedPasskeyCeremony {
            public_key: started.public_key,
            state: serde_json::to_vec(&started.state)?,
        })
    }

    async fn invoke<T: serde::de::DeserializeOwned>(&self, operation: Operation<'_>) -> Result<T> {
        let request = serde_json::to_vec(&VerifierRequest {
            origin: &self.origin,
            operation,
        })?;
        let _slot = self
            .slots
            .try_acquire()
            .context("passkey verifier is busy")?;
        timeout(VERIFIER_TIMEOUT, self.run(&request))
            .await
            .context("passkey verifier timed out")?
    }

    async fn run<T: serde::de::DeserializeOwned>(&self, request: &[u8]) -> Result<T> {
        let mut child = Command::new(&self.executable)
            .env_clear()
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .context("could not start the packaged passkey verifier")?;
        let mut input = child
            .stdin
            .take()
            .context("passkey verifier stdin missing")?;
        input.write_all(request).await?;
        input.shutdown().await?;
        drop(input);
        let output = child.wait_with_output().await?;
        if !output.status.success() {
            bail!("passkey verifier rejected the ceremony");
        }
        serde_json::from_slice(&output.stdout).context("could not decode passkey verifier result")
    }
}

pub(super) fn credential_id(encoded: &str) -> Result<Vec<u8>> {
    let id = URL_SAFE_NO_PAD.decode(encoded)?;
    ensure!(!id.is_empty() && id.len() <= MAX_CREDENTIAL_ID_BYTES);
    Ok(id)
}
