# Plan: PLE passkeys and Sysadmin TOTP

## Goal and context

Let Students and Instructors add multiple passkeys and return through passkey sign-in.
Keep the existing email-code route. Upgrade the local Sysadmin TOTP code to RFC 6238
HMAC-SHA-512 with a fresh 64-byte seed. Certificate procurement and Student record
encryption are outside this work.

## Design philosophy

Use a maintained WebAuthn implementation and native browser APIs. PLE owns Accounts,
Sessions, and the PostgreSQL records that bind and consume each challenge.

## Scope and contracts

- Use the exact configured HTTPS browser origin and its hostname as the relying-party ID.
  Let the disposable Live Demo exercise the same flow on its canonical localhost origin.
- Offer ML-DSA-87, ML-DSA-65, ML-DSA-44, and P-521 for new passkeys in preference order.
  Keep ES256 and RS256 for native passkey providers that require them. Require user verification
  and permit synced passkeys. The packaged verifier uses private stdin and stdout.
  Keep registration, sign-in, and session issuance behind PLE's existing Account role
  boundaries. [Go WebAuthn releases](https://github.com/go-webauthn/webauthn/releases)
- Generate a fresh SHA-512 TOTP seed for the local demo. The six-digit code and 30-second
  period remain compatible with the repository's authenticator tool. Test other authenticator
  apps before accepting them as a supported SHA-512 path. Continue wrapping the seed with
  XChaCha20-Poly1305 using a separate 256-bit key. [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238.html)

## File scope

| File or directory | Intended change |
| --- | --- |
| [Server authentication](../../../crates/server/src/auth.rs), [WebAuthn verifier](../../../tools/ple-passkey-verifier/main.go), [API container](../../../containers/Containerfile.api) | Connect the WebAuthn verifier to passkey registration and sign-in. |
| [PostgreSQL authentication procedures](../../../schemas/base_schema/50_functions/authentication.sql), [PostgreSQL stores](../../../crates/learning-data-access/src/postgres) | Store credentials and atomically consume five-minute browser-bound challenges. |
| [Browser authentication](../../../src/pages/authentication), [Profile](../../../src/pages/profile/profile_page.tsx) | Add passkey sign-in and Profile enrollment through native WebAuthn. |
| [Local TOTP provisioning](../../../local_stack_control/local_totp_authenticator.py), [local authenticator CLI](../../../devel/local_demo_totp.py) | Use a versioned SHA-512 authenticator artifact and preserve existing legacy files. |

## Milestones

| M | Title | Summary | Goal |
| --- | --- | --- | --- |
| 1 | Credential policy | Build the maintained verifier and test its signature choices. | Accept verified P-521 and ML-DSA passkeys alongside native provider fallbacks. |
| 2 | Account flow | Wire enrollment and sign-in through the browser, Store, and Session boundary. | One Account can enroll more than one passkey. Replay and mismatched bindings fail. |
| 3 | Sysadmin TOTP | Switch the verifier and provisioner together and check RFC vectors. | A fresh local authenticator verifies with HMAC-SHA-512 and a 64-byte seed. |
| 4 | Acceptance | Run fast checks and a connected browser journey. Record device coverage. | Confirm enrollment and Session creation through PLE's normal browser routes. |

## Verification

- Fast checks passed, including 9,063 Python tests. A fresh PostgreSQL
  installation passed the role, credential, challenge binding, and replay checks.
- Signed software fixtures passed registration and authentication for P-521
  and ML-DSA-44, ML-DSA-65, and ML-DSA-87.
- Chromium passed Student passkey enrollment, challenge replay rejection, and
  passkey sign-in on the disposable HTTPS stack with seeded Accounts. A separate
  browser check verified local Sysadmin sign-in with the SHA-512 authenticator.
  Focused screenshots covered both passkey controls. Device-provider testing
  remains open for Apple Passwords, Google Password Manager, and Windows Hello.

*Plan created with `vosslab-skills:medium-plan-drafter`.*
