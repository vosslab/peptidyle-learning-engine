# WeBWorK PG renderer API usage

PLE uses the standalone `webwork-renderer` service as an opaque Question
Backend. WeBWorK owns PG/PGML rendering, the authored Question body and
controls, response interpretation, grading, partial credit, and backend state.
PLE owns the surrounding document, authorization, immutable Question Revision
selection, Assessment Attempt lifecycle, persistence, and recorded outcomes.

Question Type is editable classification metadata on the complete Question record. The author or
importer supplies it; reliable detection from PGML or PG source may help. PLE uses Type for labels,
filtering, and search while WeBWorK owns the actual rendering and grading behavior.

## Runtime boundary

The renderer is a private Podman service. Student browsers call PLE only:

```text
browser -> PLE API -> private webwork-renderer -> WeBWorK PG
```

PLE builds its private renderer image from unmodified upstream source pinned to
renderer `1134ffbbf5e656148e579f424f70bcd9f1d15936` and PG
`4b3e564cf4e5a36807ca5a341734f8d604e8b77d`. The PLE-owned container package
only establishes the stack's fixed non-root, read-only runtime. It carries no
PLE template, bridge, or source patch. PLE records the selected image reference
and OCI configuration ID in private Local Stack State. That OCI ID is the
`QuestionRendererVersion` retained with each rendered Question.

The renderer has no public host port, PLE database access, student session,
or persistent educational record. PLE calls its `POST /render-api` endpoint
with form data over the private service network. The adapter accepts only the
expected JSON envelope, checks its private renderer state, then discards that
state before the browser-facing document is stored or served.

## Render request

PLE derives the PG source, source path, Question Revision, seed, renderer
identity, and display settings from trusted attempt and deployment state. The
browser supplies none of them.

Each render request includes the server-owned fields below. The PG source is
base64 encoded in `problemSource`.

| Field | Value or purpose |
| --- | --- |
| `_format` | `json` |
| `problemSource`, `sourceFilePath`, `problemSeed` | Immutable source and attempt seed |
| `outputFormat` | `static` |
| `displayMode` | `MathJax` |
| `isInstructor` | `0` for Student rendering and grading |
| Student display flags | Server-selected answer-free settings |

The renderer's static output is private transport data. PLE projects the
Question-authored body, original controls, and approved renderer assets into
its own document. The stock form action, base element, buttons, footer,
renderer JWT inputs, and renderer-only metadata never enter that document.

## Backend-owned document

The adapter stores the PLE-projected document as one immutable backend document
per selected WeBWorK Question in an Assessment Attempt, along with its SHA-256
and renderer OCI identity. The Student document route re-authorizes the current
Student and attempt position before returning that exact document with
`no-store`.

The projected document has a PLE-owned form without a navigation target. PLE
can capture ordinary PG form data without exposing renderer credentials.
Legitimate PG hidden answer or control fields remain normal form fields.

PLE serves every WeBWorK document with an opaque server CSP and presents it in
an opaque iframe with:

```text
sandbox="allow-scripts"
```

The active Student canonical route permits the bridge's exact closed capture
message only from its exact frame source with opaque `null` origin. Opaque
preview and review routes remain resize-only. The document CSP permits only
the approved local scripts, styles, and assets, and blocks base URLs, objects,
form navigation, and external framing. This is the C2 decision recorded in
[webwork_opaque_render_findings.md](archive/reports/webwork_opaque_render_findings.md).

## Presentation and assets

WeBWorK owns Question-authored presentation. PLE supplies the generic
`/styles/ple_embed.css` baseline so a backend document fits the Student UI.
It sets document colors, a readable default typeface, available width,
inherited form fonts, and a visible focus outline. It does not recognize or
style PG control types, Question Types, macros, or individual elements.

The projected document orders styles as follows:

1. Renderer third-party styles.
2. PLE's generic `ple_embed.css` baseline.
3. PG `extra_css_files`.

PG-authored styles intentionally follow and can override the PLE baseline.

PLE rewrites approved stock renderer assets into its two fixed proxy
namespaces. The browser cannot select an upstream URL.

| PLE path | Renderer path | Cache policy |
| --- | --- | --- |
| `/api/webwork-assets/webwork2_files/...` | Stock renderer public asset | Public for one day |
| `/api/webwork-assets/pg_files/...` | Stock PG static asset | `no-store` |

The proxy accepts only `GET` for those namespaces. It rejects other prefixes,
queries, encoded path escapes, redirects, unsafe media types, and oversized
responses. Generated `/pg_files/tmp/...` images stay private. PLE fetches and
inlines approved generated images before it persists a Student or answer-review
document.

## Submission and grading

The PLE bridge is loaded only inside the backend-owned document. It serializes
the first form with `new FormData(form)` into a canonical JSON array of
`[name, value]` pairs. This preserves form order and duplicate names, including
repeated checkboxes and legitimate PG hidden fields. For Student delivery, it
queues this opaque snapshot after ordinary form `input` and `change` events,
then sends it to the parent. A parent-requested capture carries a per-request
identifier; an untouched document still returns its current form state. The
bridge does not interpret a control type or synthesize WeBWorK semantics.

PLE stores the opaque bounded pair array as the shared `BackendOwned` Student
Response. It does not inspect a field name to determine control behavior or
Question Type. Before grading, the adapter rejects invalid or server-owned
names, including source, seed, output, display, PLE-origin, JWT, credential,
answer-key, submission-control, and `showCorrectAnswers*` fields. It forwards
all remaining pairs in their original order, then appends its own
`submitAnswers=1` to the trusted render fields.

The selected E1 lifecycle is stateless: PLE sends one grade request using the
immutable source, seed, and submitted pair array. It stores no WeBWorK state
row and passes `None` through the shared backend-state slot. The renderer's
normalized score is validated and recorded as the PLE grading outcome; answer
keys and renderer-private state never enter the Student response or document.

## Completed-Attempt recorded work

The recorded-work renderer path reuses the immutable source, exact Revision,
Attempt seed, and saved opaque pair array to produce a read-only resume
document. It does not add `submitAnswers`, request grading, or disclose correct
answers. PLE authorizes completed-history access before source or renderer I/O
and again after it, without holding a database transaction over renderer work.

The completed-history marker `backendReview: "available"` means the owning
Student may request that document; it does not assert that rendering will
succeed. When a saved response cannot be replayed, PLE can use the retained
original backend document with an explicit unavailable-response notice. Score
and correctness remain outside this renderer document. The frame uses the
existing opaque script-only review sandbox and carries no save, submission, or
grading operation.

## Completed-Attempt correct answers

`WebworkRenderer::render_answer_review` and
`WebworkAdapter::answer_review_document` are server-only operations. They reuse
the verified immutable source, registered PG path, exact Revision, and stored
Attempt seed. An answer-free static render supplies the Question body. A
separate server-only `isInstructor=1`, `outputFormat=static` request obtains
the standard envelope's answer display fields. PLE extracts the PG-declared
answer order and display strings, projects them into a PLE-local answer list,
and disables every form control. It never returns that request's
`renderedHTML`. It does not send a `showCorrectAnswers` request that would also
expose Hints or Worked Solutions. The instructor render receives no Student
response pairs or submission flags.

Protected generated answer assets stay inline inside the authorized HTML. They
are not published under `pg_files`. Unsupported asset handling and upstream
PG errors fail review. The adapter checks the closed envelope, size and
deadline bounds, private JWT reflection, and upstream error flags. Only the
projected document leaves the server.

An owning Student fetches
`GET /api/assessment-attempts/{assessment_attempt}/questions/{position}/answer-review-document`.
The route accepts no query or body. It authorizes completed history and the
copied answer-disclosure policy before resolving source or calling the renderer,
then repeats the history/cohort decision after rendering. The final database
read is the disclosure decision's read instant. It holds no database lock over
renderer I/O. A newly current Student can reclose the Quiz/Exam gate; expiration
alone does not replace committed automatic Submission evidence.

The optional history marker `backendAnswerReview: "available"` means disclosure
is permitted at that history read, not that rendering has succeeded. The Answer
section uses `OpaqueWebworkPreviewFrame`, titled "Correct answer", with only the
existing bounded resize message. Its frame and response-level CSP both grant
`allow-scripts` without forms or same-origin access. Responses are UTF-8 HTML,
`no-store`, `nosniff`, and `no-referrer`; direct navigation remains sandboxed.
Withheld, foreign, unavailable, or wrong-backend positions return concealed
404 without a renderer call. Authorized source/renderer failures return generic
sandboxed 503 HTML. Retry reloads authorized history and the frame, without
save, submission, or grading. The transient document replaces no retained work.

## Renderer independence

The selected renderer must support the stock contract described here.
PLE owns its document projection, form wrapper, bridge, styles, asset mediation,
and disclosure policy. WeBWorK renders PG and PGML, supplies the original
controls, and evaluates responses. PLE calls the standard renderer API over its
private service network. The renderer repository remains independently usable.
See the [cutover ledger](active_plans/active/frontend_modernization_status.md#stock-renderer-cutover-ledger)
for connected acceptance evidence.

Upstream renderer revision
[`1134ffbb`](https://github.com/openwebwork/renderer/tree/1134ffbbf5e656148e579f424f70bcd9f1d15936)
pins PG with [`parserUtils.pl`](https://github.com/openwebwork/pg/blob/4b3e564cf4e5a36807ca5a341734f8d604e8b77d/macros/parsers/parserUtils.pl).
That pin includes the macro missing from the older runner image.
An isolated Mojolicious compile of the stock JSON template with the formatter's
stash rejected the missing `answerTemplate` variable.
[JSON template](https://github.com/openwebwork/renderer/blob/1134ffbbf5e656148e579f424f70bcd9f1d15936/templates/RPCRenderFormats/default.json.ep#L22)
and [formatter stash](https://github.com/openwebwork/renderer/blob/1134ffbbf5e656148e579f424f70bcd9f1d15936/lib/WeBWorK/FormatRenderedProblem.pm#L211-L239).

The static document includes a renderer session token. The stock correct-answer
request turns on Hints and Worked Solutions, which PLE discloses under separate
controls. [Static template](https://github.com/openwebwork/renderer/blob/1134ffbbf5e656148e579f424f70bcd9f1d15936/templates/RPCRenderFormats/default.html.ep#L35-L52)
and [disclosure flags](https://github.com/openwebwork/renderer/blob/1134ffbbf5e656148e579f424f70bcd9f1d15936/lib/WeBWorK/RenderProblem.pm#L195-L216).

The stock static document contains a renderer session token. Its direct
correct-answer path also enables Hints and Worked Solutions, which PLE discloses
under separate controls. The adapter must therefore construct the persisted PLE
document from bounded validated static output and retain credentials and
server-only answer fields on the server.

The automated cutover must prove normal issuance and grading, deterministic
choice, original controls, stable public assets, private generated review
images, and immutable WeBWorK credit. It must drive a mixed PLE-native and
WeBWorK Assessment through publication, issue, save, reload, and submission.
The answer-review proof must cover withheld and authorized access with a
generated answer image. Independent agent review and automated behavior checks
qualify the replacement before the stack image and adapter switch together.

## Verification

`devel/webwork_render_probe.py` is historical one-time evidence for the
customized renderer. It is not qualification for the stock document contract.
The stock cutover uses its own automated render, grade, document, asset, and
browser checks. The probe's representative findings are implementation
evidence, not a permanent compatibility corpus or fixture set.

Permanent tests cover stable contracts such as request construction, envelope
validation, ordered-pair forwarding, server-owned field refusal, score mapping,
document authorization, and the two-prefix asset route. Connected validation
uses a real local renderer and browser path when a renderer or document-boundary
change needs evidence. See [TEST_EVIDENCE_MODEL.md](TEST_EVIDENCE_MODEL.md) for
the test-lifetime policy and [QUESTION_BACKEND_SPEC.md](QUESTION_SPECS/QUESTION_BACKEND_SPEC.md)
for the shared Question Backend lifecycle.
