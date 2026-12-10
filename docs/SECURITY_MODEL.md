# Security model

This document applies [HUMAN_GUIDANCE.md](HUMAN_GUIDANCE.md) to trust,
authorization, Question Backends, FERPA records, and browser boundaries. It
does not infer product features from current tables, workers, routes, or old
plans.

## Trust model

Treat browsers, URLs, form fields, JSON, uploaded archives, imported Questions,
backend documents, callback payloads, cache entries, queue messages, and object
paths as untrusted input. The server derives authority from an authenticated
Account plus the exact stored relationship required by the operation.

Each Account has one immutable User Role: Student, Instructor, or Sysadmin.
Course relationships supply Course authority. User Role, object possession,
or a visible ID never substitutes for that relationship.

## Authorization boundaries

### Student

A Student may access only Courses with an active Student relationship and only
that Student's own Coursework, Assessment Attempts, saved responses, submitted
work, and disclosed results. Removing Course access or deactivating the Account
blocks new access without deleting Student Work.

### Instructor

All current co-Instructors have equal authority within the Course Instance. The
creator or first Instructor has no greater access. Teaching actions and FERPA
reads are limited to the exact Course relationship.

### Sysadmin

Sysadmins have full administrative access to PLE, including Course and Student records.
That access supplies the power needed for support work, which is recorded for audit.
Much of the functionality beyond Instructor Account creation is deferred until concrete
needs are established.

### Future Course roles

Course Observer, Student Observer, and Grader are future Course relationships.
They have no authority until their capability, consent/disclosure, and privacy
contracts are explicitly implemented. Grader is not currently needed because
Question grading is automatic.

## Database enforcement

Protected PostgreSQL operations use server-installed Account context, exact
Course/workspace/Blueprint relationships, forced RLS, and least-privilege
roles. Security-definer functions are narrow, have a fixed trusted search path,
are unavailable to `PUBLIC`, and recheck the exact target.

Foreign protected records use non-enumerating failures where revealing
existence would leak information. A route check and database check defend the
same relationship; neither trusts the other layer's caller-supplied ID.

See [DATABASE_AUTHORIZATION.md](DATABASE_AUTHORIZATION.md).

## Account authentication

Students and Instructors can add multiple passkeys from Profile. PLE consumes
each short-lived WebAuthn ceremony once. Registration binds the ceremony to the
current Session. Discoverable sign-in binds it to a private browser cookie.
PostgreSQL stores registered public credentials and ceremony state. The passkey
provider keeps the private key. The verifier checks the exact configured
browser origin, relying-party ID, challenge, credential, and user verification
before PLE issues a Session. Email-code sign-in is independent.

The local Sysadmin second factor uses RFC 6238 HMAC-SHA-512 with a 64-byte
random seed, a six-digit code, and a 30-second period. XChaCha20-Poly1305 wraps
the seed with a separate 32-byte key before storage. Local setup generates a
new authenticator artifact for the SHA-512 seed. Import it into a compatible
authenticator or use the repository's local authenticator tool.

## Question authoring and publication

A Draft Question is private, mutable, unpublished, and unversioned. Its source,
Answer Key, private feedback, provider configuration, and preview remain inside
the authorized workspace.

Publication validates server-held source and creates or advances a stable
Published Question with complete Question Revision records. Source and grading content stay
fixed; permitted metadata edits preserve the Revision Number. Published
answer-free content may be discovered by Instructors. Private source,
Answer Keys, grading inputs, workspace identifiers, and credentials remain
private.

A Published Question ID is a human reference, not access authority. Question
Archive makes a Published Question read-only and removes it from normal discovery, preserving
its Revisions and existing references. Archived Questions can be restored or forked.

## Question Backend boundary

The selected Question Backend is the only authority for its render, controls,
response interpretation, grading, feedback, and backend-specific state. PLE
must not parse backend-owned controls or trust browser claims about Question
Type, source, correct answers, or credit.

PLE supplies trusted source, exact Revision, and randomization/backend state.
It receives an answer-free presentation plus opaque state, then later a credit
fraction and protected feedback. The fraction is immutable. PLE calculates
scores from current Assessment Question point values without regrading.

Backend failure never becomes an incorrect Student response. A backend-specific
continuation, callback, token, or signature remains server-only and scoped to
the exact Student, Course, Attempt, Question Revision, and operation. It cannot
create a public grading queue, Retry action, mutable result, or second Attempt
lifecycle.

## Native PLE Question JSON

The native format is private, unpublished, unversioned, static, and strictly
validated. Server grading is authoritative. Author JavaScript runs in an
isolated untrusted context with no session credential, Answer Key authority,
same-origin application access, storage authority, or network authority beyond
the deliberately supplied sandbox.

Strict decoders reject unknown fields, invalid types, unsupported controls,
unsafe URLs, and out-of-bound data. Browser validation improves feedback but
does not replace server validation.

## Assessment Attempt boundary

The server binds each operation to:

```text
authenticated Account
  -> active Student Course relationship
  -> Student record
  -> released Assessment
  -> open Assessment Attempt
  -> Question position and exact Revision/backend state
```

A complete response can be saved and replaced while the Attempt is open. An
incomplete response is not saved as complete or graded. Saving changes only the
working response and exposes no Student-visible grading outcome.

The Student submits the whole Assessment Attempt, or the deadline submits it
automatically. That action finalizes all saved responses together. Other
positions remain visibly unanswered, receive zero credit, and count as
incorrect without being sent to a backend. Repeating submission is idempotent. After
submission, responses and credit fractions are immutable.

Protected Attempt routes return only the answer-free presentation, saved-state
information, the Student's response, authoritative timing, and scores after
submission and automatic grading. Correct answers follow the selected visibility
setting; optional Question Feedback timing remains deferred in HG. These routes
do not expose private Answer Keys, private grading
inputs, backend credentials, worker state, or raw provider output.

## Assessment Unrelease

Unrelease requires current equal co-Instructor authority, Released state, and
typed confirmation of the exact Assessment title. It atomically changes the
Assessment to Unreleased and deletes all Student Work for that Assessment while
preserving its definition, Course relationships, and shared Published content.
Failure leaves both state and Student Work unchanged.

## Blueprint boundary

All Blueprints and their history are visible to Instructors. Active Blueprints are
adoptable. Archived Blueprints are read-only,
excluded from ordinary discovery and new adoption, available only through
explicit archived inclusion, and forkable.

Only the owner saves or changes lifecycle state. Archived restores to Active. Blueprint content has no
Students, dates, time zones, or relative schedules.

Newer Blueprint Revisions are offered to daughter Course Instructors for
review; existing Assessment changes are never silently applied. A newly added
Blueprint Assessment is automatically copied as an Unreleased Assessment, but
that system action gives the Blueprint owner no access to daughter Course or
Student records. A Blueprint Course Change Proposal is accepted only by the
receiving Blueprint owner and never changes a daughter Course directly.

## Import and backend-document boundaries

QTI and other imports are hostile archives. Enforce size/count/path/media
bounds, reject traversal and external entity/network resolution, and convert
only supported items. Imported runtime Questions become native Draft Questions;
the archive does not remain a second runtime model.

WeBWorK and similar documents remain opaque. The browser may receive one
authorized document in an isolated frame and return bounded ordered form data.
PLE does not inspect hidden fields or controls to reproduce backend semantics.
Credentials, renderer URLs, source bytes, cookies, and raw grading output remain
private.

## Object and asset boundary

The database owns logical object identity and scope. The server constructs
typed storage keys, verifies checksums and media types, and returns only
authorized bytes or short-lived delivery results. A bucket name, prefix, object
ID, checksum, or signed URL is not durable authorization.

Only answer-free published assets are eligible for shared delivery. Draft
source, Answer Keys, backend state, Student responses, grades, and FERPA records
remain in private scopes.

## Retention boundary

The Course Instance becomes Inactive six months after creation. That limit
prevents Course reuse or deadline extensions from indefinitely delaying FERPA
retention and deletion, but becoming Inactive does not itself delete Student
records. The latest Assessment deadline starts the FERPA retention clock; it
does not itself archive or remove Student data. The configured policy later
sends notice, removes FERPA-protected records from normal interfaces, preserves
them during recovery, and permanently deletes them. Course metadata, Assessment
definitions, Questions, and settings remain.

The processing pass is idempotent and cannot report a stage that did not
complete. Backup and operational-log policy must not become an undeclared
Student-record archive. See [RETENTION_POLICY.md](RETENTION_POLICY.md).

## Browser, cache, export, and diagnostics

- Use secure, HttpOnly, host-bound session cookies and same-origin protected
  requests.
- Keep credentials, private source, Answer Keys, responses, grades, backend
  state, and FERPA payloads out of URLs, persistent browser storage, logs,
  traces, screenshots, and generic analytics.
- Use `no-store` for protected Student and Assessment responses.
- Cache only answer-free immutable data under exact keys; a cache never
  authorizes, grades, submits, or extends an Attempt.
- Exports require an explicit field allowlist, exact authorization, and a
  retention owner. Human Guidance does not define an Assessment Export service.
- Browser errors are bounded and accessible without exposing protected details.

### Live Demo browser HTTPS

The Podman Live Demo terminates browser HTTPS at Caddy. Keep the gateway's
default TLS group settings so it can negotiate TLS 1.3 `X25519MLKEM768` and
retain classical HTTPS compatibility, including TLS 1.3 `X25519`. The hybrid
group combines X25519 and ML-KEM-768 to establish session keys for the
browser-to-gateway connection. Certificate authentication continues to use
the gateway's local CA. Evaluate a public edge and its origin connection
independently if a deployment is selected. [Caddyfile](../containers/Caddyfile),
[RFC 10024](https://www.rfc-editor.org/rfc/rfc10024.html),
[MULTI_SERVER_SETUP.md](MULTI_SERVER_SETUP.md).

Start the Live Demo and use the port from its printed `https://localhost`
URL. From the repository root, run these probes with OpenSSL 3.5 or later.
If your system `openssl` is LibreSSL, set `openssl_bin` to the full path to
your OpenSSL 3.5 or later binary.
Each process starts a fresh TLS 1.3 handshake, offers one group, and verifies
the `localhost` certificate against the current gateway CA before requesting
`/sign-in`. [USAGE.md](USAGE.md#start-the-live-demo),
[OpenSSL s_client](https://docs.openssl.org/3.5/man1/openssl-s_client/).

```bash
(
  set -euo pipefail
  read -r -p 'Live Demo localhost HTTPS port: ' port
  openssl_bin=${openssl_bin:-openssl}
  ca=local_stack_state/live_demo_browser/workspace/gateway-root.crt
  for group in X25519MLKEM768 X25519; do
    printf 'GET /sign-in HTTP/1.1\r\nHost: localhost:%s\r\nConnection: close\r\n\r\n' "$port" |
      "$openssl_bin" s_client -4 -connect "localhost:$port" -servername localhost \
        -verify_hostname localhost -verify_return_error -CAfile "$ca" \
        -tls1_3 -groups "$group" -brief -ign_eof |
      awk 'NR == 1 { print; ok = ($1 == "HTTP/1.1" && $2 == "200") } END { exit !ok }'
  done
)
```

Check for `Protocol version: TLSv1.3`, `Verification: OK`, and
`HTTP/1.1 200 OK` in both results.
OpenSSL 3.5 reports `Negotiated TLS1.3 group: X25519MLKEM768` for the hybrid
probe and `Peer Temp Key: X25519, 253 bits` for the classical probe.

Use the controller-managed browser tests as the scoped trust example. Set
`NODE_EXTRA_CA_CERTS` to the same owner's `gateway-root.crt` before calling
`liveDemoChromiumArgs(origin)` for the printed origin. The helper returns the
flag for that gateway intermediate's SPKI. Launch a fresh Chrome profile with
that flag and default TLS settings, then open `/sign-in` on the printed
origin. Confirm the page loads and the origin's connection details in
DevTools show TLS 1.3 and `X25519MLKEM768`.
[run_playwright_tests.sh](../devel/run_playwright_tests.sh),
[helper_gateway_trust.mjs](../tests/playwright/helper_gateway_trust.mjs),
[Privacy and security panel](https://developer.chrome.com/docs/devtools/security).

On 2026-12-10, the launcher-managed Live Demo gateway ran Caddy 2.11.9 built
with Go 1.27.3. The running gateway's OCI image configuration ID was
`27bc949d207bbb57dab752096e220de4582d55e197190eea82a45127e9910b8b`.
At `https://localhost:8399/sign-in`, OpenSSL 3.5.10 verified
the gateway CA and `localhost`, negotiated TLS 1.3 `X25519MLKEM768` and
`X25519` in fresh connections, and received HTTP 200 for each. Chrome
158.0.8127.108 used default TLS settings, a fresh profile, and the gateway
intermediate pin. It received HTTP 200 and DevTools reported TLS 1.3
`X25519MLKEM768`. These probes ran during course import.

## Change control

A new security-sensitive path names its authenticated principal, exact stored
relationship, protected data class, browser projection, storage scope,
retention behavior, failure behavior, and boundary-level acceptance evidence.
Do not add generalized audit, snapshot, recovery, background-worker, or
compatibility machinery without a concrete Human Guidance-compatible need.
