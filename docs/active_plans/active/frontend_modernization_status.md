# Modern frontend status

## Ledger rules

This ledger is the manager-owned implementation record for
[frontend_modernization_plan.md](frontend_modernization_plan.md). Each completed milestone records
the owning agent, revision, commands, artifact paths, independent-review result, and next state.
All acceptance is autonomous. A failure records the reproducible command and routes work to the
smallest affected milestone.

## Current state

The durable lint evidence is in
[frontend_modernization_lint_evidence.md](frontend_modernization_lint_evidence.md). Temporary
command receipts remain at `/private/tmp/ple-frontend-lint-receipt.md` and
`/private/tmp/ple-oxlint-parity.z9oqxbcz/receipts.log` during runner retention.
The finished M17/M18 artifact is
[frontend_modernization_wasm_evidence.md](frontend_modernization_wasm_evidence.md).

## Stock renderer cutover ledger

This manager-and-agent-only ledger removes the renderer dependency that blocked
M01. Each row closes only on its stated automated behavior check and an
independent agent assessment; module approval is not a human gate.

| Work item | State | Automated acceptance |
| --- | --- | --- |
| Small stock runtime | accepted one-time | Unmodified renderer `1134ffbb` with PG `4b3e564` issued, replayed, graded, and reviewed through the production adapter |
| Adapter body | accepted focused | Projected stock static output into the exact persisted PLE document and rejected token, base, and navigation leakage |
| Private review images | accepted one-time | A generated review PNG was absent from issue and data-URL-only in review; public temporary-asset access remained denied |
| Stack packaging | accepted focused | PLE-owned pinned image started privately with read-only UID 10001 runtime, health, and exact PGML proof |
| Mixed connected proof | pending | Publish, issue, save, reload, submit, and review a mixed native/WeBWorK Assessment with original controls and immutable credit |
| Full seeded gates | pending | Rerun the full BPW seed plus M01 and M19/M20 connected browser and release gates |

Connected mixed-assessment proof and full seeded gates remain pending. Command
receipts and agent assessments are added with the corresponding status change
rather than inferred from implementation work.

## Traceability

The public repository has zero tags, releases, and deployment artifacts. No earlier deployment has
independent acceptance evidence. The diagnostic predecessor `d49b3e562` client artifact retains
JS SHA-256 `bb6a1ab042b3e59c0abf0a5368dc73b27fb2797583d34c71458a550c4d2419a1`.

Node-only audited exceptions are optional. A full dated dependency-freshness snapshot is outside
this modernization scope and expires before it can support a release decision.

| Milestone | State | Dependency | Evidence |
| --- | --- | --- | --- |
| M01 | in progress | none | Fedora HTTPS is healthy. The historical custom-embed adapter blocked stock rendering; full stock seeded proof remains pending |
| M02 | partial | M01 | lint, Wasm, and build baseline captured. Canonical old client build fails |
| M03 | complete | M02 | parity delta and configuration decision recorded |
| M04 | complete | M03 | candidate-wide check passes with no lint warnings |
| M05 | complete | M04 | accepted ES2024 behavior coverage passed on main |
| M06 | complete | M05 | accepted deferred-promise behavior coverage passed on main |
| M07 | complete | M04 | focus and zoom behavior accepted in three engines |
| M08 | complete | M04 | IME correction accepted in Chromium, Firefox, and WebKit |
| M09 | complete | M04 | container-query CSS verified in three engines |
| M10 | complete | M04 | macOS and native Linux arm64 compiler proofs pass |
| M11 | in progress | M10 | focused routing proof passes. Seeded registry is unavailable |
| M12 | in progress | M11 | focused session proof passes. Seeded registry is unavailable |
| M13 | in progress | M11 | focused read probes pass. Seeded registry is unavailable |
| M14 | in progress | M12, M13 | focused write probes pass. Seeded registry is unavailable |
| M15 | in progress | M12, M13 | four viewports pass. Seeded registry is unavailable |
| M16 | in progress | M05-M09, M14, M15 | Solid 2 proof passes. Seeded registry unavailable |
| M17 | complete | M16 | release bridge/facade proof passes. No connected timing claim |
| M18 | complete | M17 | eager path retained. No connected Attempt first-use comparison |
| M19 | blocked | M16, M18 | local matrix passes. Canonical static gate and seed are blocked |
| M20 | blocked | M19 | fast and DB component gates pass. Real browser gate is blocked |

## Evidence updates

### Stock renderer cutover - partial - 2026-11-26

- Owner: manager and stock-renderer lanes.
- Commands: `npm run check`; `./check_rust.sh`; `source source_me.sh && python3 -m
  pytest -q tests/test_webwork_renderer_packaging.py
  tests/test_browser_suite_developer_socket_path.py`; and the packaged renderer's
  `probe_render_api.sh --exercise`.
- Evidence: `npm run check` passed types, typed lint, format, and 24 Node tests.
  The adapter unit suite passed 18 tests, and the renderer-packaging and
  browser-control socket tests passed seven. A one-time task-only Lima/Docker
  smoke used the production `HttpWebworkRenderer` against unmodified official
  renderer `1134ffbb` with PG `4b3e564`: PG issue, replay, right and wrong
  grading, answer-only review, and the genetics pilot's matching and which-one
  PGML all passed. Its generated PNG was absent from issue and was data-URL-only
  in authorized review. The live packaged image used Ubuntu 24 and Node 24 as
  UID 10001 with a read-only root and tmpfs, verified through both Compose mounts
  and built-in configuration. The packaged runtime passed its full-credit
  grading probe and issued all 282 discovered `.pg` and `.pgml` sources at
  seed 1 from BPW `4d1b697`. The answer-review sweep passed 281 original
  sources. `alpha_amino_acid_identification.pg` registers no answer with
  stock PG and scores all four submitted choices zero. A corrected test copy
  rendered four choices and passed right/wrong grading at five seeds and
  answer review at seed 1. It replaces the malformed `BEGIN_TEXT` interpolations
  with `TEXT(MODES(...))` for the cards and `ans_rule`, and removes malformed
  bold markup around the PGML solution's answer label. The upstream file
  still contains the original code. A one-time probe confirmed stock MathQuill
  and RDKit in opaque Chromium, Firefox, and WebKit frames without page errors
  or external asset requests.
- Independent review: runtime proof is one-time evidence only; it does not
  establish full-stack behavior or persisted credit.
- Next: run the mixed connected and full seeded gates.

### M02 - partial - 2026-11-26

- Owner: manager baseline lane.
- Commands: clean `npm ci`, `npm run check`, Wasm build, Node Wasm bridge test, and the exact
  predecessor client build described in the lint evidence.
- Evidence: predecessor `d49b3e562` clean-installed Solid 1.9.18, Router 1.0.1, Playwright
  1.65.0, ESLint 10.14.0, and TypeScript 7.0.2. `npm run check` passed both TypeScript projects,
  typed ESLint, Prettier, and 23 Node tests in 10.83 seconds. The canonical predecessor client
  build fails at `src/features/blueprint_course/blueprint_history.tsx:359` because the old Babel
  path rejects a type annotation in a JSX async callback. The supplemental successful build patched
  only its temporary plugin pipeline, restored it byte-for-byte, and is not canonical evidence.
- Independent review: pending runner-backed review.
- Next: preserve this failure as baseline evidence. Capture connected journeys once M01 recovers.

### M03 - complete - 2026-11-26

- Owner: lint parity lane.
- Commands: disposable ESLint and native Oxlint 1.95.0 with tsgolint 7.0.2009 probes.
- Evidence: both configurations reject the required unsafe, promise, equality, coercion, return,
  global, and console cases while allowing the documented intentional cases. The production fixture
  differs in diagnostic composition: ESLint reports 16 errors and one warning. Oxlint reports 15
  errors and two warnings. Oxlint emits one primitive-throw error in place of ESLint's duplicate
  rule reports, and also warns for the same non-thenable await that its typed rule rejects. This
  accepted delta, native parser coverage, generated-file handling, and controlled omissions are
  permanent in the lint evidence document.
- Independent review: probe receipts recorded. Final integrated lint review remains part of M04.
- Next: use the selected configuration for aggregate cleanup.

### M03-M04 - complete - 2026-11-26

- Owner: lint cutover lane.
- Commands: `npm ci --strict-peer-deps`, package-policy check, `npm run check`, `bash -n
  check_codebase.sh`, and `git diff --check`.
- Evidence: the candidate-wide `npm run check` now passes both TypeScript scopes, typed Oxlint
  with no warnings, full Prettier, and 24 of 24 Node tests. A fresh isolated `npm ci` has zero
  vulnerabilities and matching lock bytes. No old lint tooling, TypeScript 6, or `minimatch`
  remains in the active dependency graph. The lock hash and package graph evidence are in the lint
  evidence document.
- Independent review: a second independent reviewer passed the durable rule matrix and cutover.
- Next: replay this gate during M20.

### M05-M06 - in progress - 2026-11-26

- Owner: modern JavaScript lane.
- Evidence: narrow ES2024 sorting/error behavior and `Promise.withResolvers` behavior tests pass.
- Next: include these changes in the clean integrated candidate and release target-browser gate.

### M05-M06 - complete - 2026-11-26

- Owner: modern JavaScript lane.
- Evidence: accepted main coverage passes the ES2024 sorting/error behavior and
  `Promise.withResolvers` deferred-promise behavior. These are focused acceptance checks. M20 will
  replay the full release gate.
- Next: retain focused results as integrated-regression evidence.

### M06 - complete - 2026-11-26

- Owner: deferred-promise lane.
- Evidence: the quality replay in
  `/private/tmp/ple-m06-solid2-browser-evidence.md` passed Chromium, Firefox, and WebKit on
  2026-11-26. The source hashes matched across the integration and main candidates:
  `backend_owned_document.tsx` was
  `2812d47c26431a9cea76d819d23b0616512a6eb70c36c98918d2af5af7d60294`, and
  `unsaved_changes_guard.tsx` was
  `df488a3ef23d44f729f544dc97ebac68de0fdd1a2691f5bb841c284470538099`.
- Behavior: the component-level browser fixture proves timeout, retry with a distinct ID, stale and
  expired reply rejection, unchanged acknowledgement, preserved last good response, duplicate
  capture promise sharing, unmount cleanup, ordinary prompt, Escape, Discard, deferred save
  failure, focus restoration, and autosave success. Live Demo and real-backend behavior remain
  outside this probe and stay subject to M19/M20.
- Next: retain the receipt and rerun connected behavior under M19/M20.

### M07 - complete - 2026-11-26

- Owner: native profile lane.
- Evidence: profile dismissal, focus return, and zoom behavior are accepted in Chromium, Firefox,
  and WebKit.
- Next: retain the passing focused evidence for M19 replay.

### M08 - complete - 2026-11-26

- Owner: native filter lane.
- Evidence: native dialog semantics and the IME correction are accepted in trusted Chromium.
  normal-mode behavior passes in Chromium, Firefox, and WebKit.
- Next: retain the focused behavior results for M19 replay.

### M09 - complete - 2026-11-26

- Owner: DataSheet layout lane.
- Evidence: final narrow CSS coverage passes Chromium, Firefox, and WebKit across phone and
  desktop viewports in light and dark modes. The long Resume label wraps, Tab+Enter works, and
  393px `scrollWidth` is covered. Source is promoted. Final JS is `dcb72858`, auth CSS is
  `554978f4`, and `npm run check` passes 24 of 24 tests.
- Next: retain geometry probes for M19 replay.

### M10-M16 - in progress - 2026-11-26

- Owner: Solid 2 migration lane.
- Evidence: the candidate lock resolves Solid 2.0.4, `@solidjs/router` 2.0.1, TypeScript 7.0.2,
  and Oxlint 1.95.0. Native compiler proof passes on macOS arm64 and the Fedora arm64 guest,
  including the installed native addon, Chromium routing/reactivity/CSS behavior, and source maps.
  The actual main promotion contains 226 files. M11 found an inherited repeated-slash
  route that renders a blank 404 under both routers. Repair is under review. M15 review found an
  exact same-task duplicate Submit path and post-disposal response navigation. Its repair remains
  under re-review. Neither is complete until its focused and integrated regressions pass.
- Next: finish M11 and M15 review-backed repairs, complete Linux proof, and run connected flows.

### M11-M12 - in progress - 2026-11-26

- Owner: routing and session lane.
- Evidence: independent proof passed the repeated-slash repair at `e31e96ca`. Both old and new
  routers had rendered the inherited blank 404. The delayed old-request test aborts the request,
  and forced completion cannot replace the new account's value with the same key.
- Independent review: the exact targeted routing and delayed-request reviews pass.
- Next: add and run the durable actual-registry case before closing either milestone.

### M14 - in progress - 2026-11-26

- Owner: Instructor write lane.
- Evidence: an independent reviewer accepted real mocked Router behavior for failed save, exact
  compare-and-swap retry, and explicit conflict Reload behavior.
- Next: add guards for the Student instruction path and run the seeded-stack write workflow.

### M15 - in progress - 2026-11-26

- Owner: Student Work lane.
- Evidence: same-task duplicate-submit, post-disposal response, and restoration-effect fixes pass
  in actual-Wasm Chromium at all four product viewports. The focused runner is
  `/tmp/ple-solid2-student-attempt-browser.mjs`. Its workflow is documented in the repository
  README script. The registered exact-one-POST assertion still needs a connected run.
- Next: run the exact-one-POST assertion on the connected controller environment.

### M17 - complete - 2026-11-26

- Owner: Wasm parity lane.
- Evidence: the finished, byte-for-byte preserved Wasm artifact contains static production-bundle
  parity, MIME, sizes, readiness, and recovery evidence. It explicitly records no connected
  timing, production-header, or Student Attempt first-use result.
- Next: use its connected probe as M19 evidence. Do not reinterpret static figures as live timing.

### M17 - complete - 2026-11-26

- Evidence: the timer interface wire spelling `timer` was repaired. Actual release bridge/facade
  proof passes. Its earlier premeasurement mismatch remains documented. There is no server fallback
  route, and no connected timing is claimed.
- Next: retain this proof and measure the actual retained eager behavior only in M19.

### M18 - complete - 2026-11-26

- Owner: Wasm boundary lane.
- Evidence: a matched scratch prototype reduced median static sign-in readiness from 65.5 to
  53.6 ms and removed 938,265 Resource Timing bytes. Protected Instructor Library readiness moved
  from 88.4 to 80.9 ms. No validated connected timed Student Attempt first-use comparison exists.
  The manager therefore retained the eager provider. The complete evidence and limitations are in
  [frontend_modernization_wasm_evidence.md](frontend_modernization_wasm_evidence.md).
- Independent review: paired static prototype results and missing connected Attempt measurement
  reviewed against the M17 acceptance boundary.
- Next: retain eager initialization and carry the connected probe into M19. No adoption follows
  from prototype timing alone.

### M01 and M20 - in progress - 2026-11-26

- Owner: runner and release lane.
- Evidence: Podman 6.2 image creation conflicts in Ignition. Podman 5.8 starts services and the
  host SSH/API resets. Lima 2.3 now runs a portable VZ Fedora 45 arm64 task-only VM. Rootless
  Podman is healthy in the guest. Strict `npm ci` passes, and controller startup is next. Initial
  `./launchers/run_fast_checks.sh`
  and `./launchers/all_test.sh` exposed an inherited duplicate Rust attribute. An isolated
  `ae4992ea1` pytest also confirms 17 source line-limit files. Podman was unavailable then.
  The narrow candidate repair wraps only 64 lines with an unchanged AST, removes one redundant Rust
  attribute, and reports 1,713 checks passed. `./check_rust.sh` passes all nine stages. Receipt:
  `/private/tmp/ple-m20-rust-repair.log`. Main preflight Python has 8,999 passing tests. At that
  time `test_podman_disk_usage_stays_under_20_gb` could not connect to Podman on macOS. The
  initial official fast and complete checks stopped before repair on the duplicate Rust attribute.
  `./build.sh --release` passes in 81.1 seconds. The final frontend rebuild is `dcb72858` (current
  auth CSS has a separate hash), all nine Rust stages pass, 24 Node tools are clean, and both audits
  report zero findings.
- Next: final handoff runs in the native Fedora guest with `lxml` repaired. Cold
  `./build.sh --debug` is running. Start the controller, run seeded-stack M11/M12/M14/M15 and M19
  coverage, then rerun fast and complete release gates.

### M01 and M20 - in progress - 2026-11-26

- Owner: Linux runner and release lane.
- Evidence: the Fedora guest passes `./launchers/run_fast_checks.sh` with 9,001 Python tests, 24
  Node tests, and Rust including Wasm. One existing 900-line warning remains. `all_test.sh` has
  the same offline-stage result. `python3 local_stack.py acceptance` initially failed PostgreSQL
  readiness because of an unlabeled private 0600 file. A durable read-only `:ro,Z` scope fixed the
  label and the exact acceptance command passed database baseline E2E and cleanup. The Podman disk
  test passes 1 of 1.
- Evidence: the portable Fedora stack reaches healthy HTTPS. Its first real BPW Genetics
  publication returned 422 because official renderer `a06111e` on PG 2.17+ lacks `parserUtils.pl`.
  The exact source corpus is BPW `4d1b697`, with an inventory of 226 algorithmic files and 65
  needing the macro. The active retry uses an isolated derived image from official PG 2.18
  `e258ae`, with pin SHA-256
  `cb69ac30e62cf9697a51d402b56b4355688ea5e49620fa127386b460accd1095` and OCI image SHA-256
  `c07acbbd979307e7ee2b419b21173753e851a5c066ca96745fd211aabd704956`. It uses real source data.
- Evidence: all seven SELinux labels are confirmed against exact runtime sources and retain their
  modes. M19 records the final local screenshot evidence.
- Next: finish the real full-corpus seed retry and run seeded browser workflows. Keep M01,
  M11--M16, M19, and M20 open until their remaining gates pass.

### M01, M19, and M20 - blocked - 2026-11-26

- Owner: renderer and release lane.
- Evidence: the Fedora stack reaches healthy HTTPS. Full seed publication is blocked by public
  renderer `a06111e`: it has no PLE `ple_embed`, every public branch lacks the template, no public
  release or registry coordinate supplies it, and the runner checkout was clean. The compatible
  historical configuration `296f4f4...` is from September. The separate 2026-10-13 revision
  `eada5de385c19296a06f1753659ac8dbb43e309c11bfd07d8cdf9d4bcb1b5660` was built from a modified,
  unpublished sibling. See
  [webwork_pgcore_investigation.md](../reports/webwork_pgcore_investigation.md).
- Evidence: a derived renderer root macro at OCI `1d11eacd...` rendered exact PGML with empty PG
  errors. The first actual PLE publication still returned 422. Source trace identifies
  `FormatRenderedProblem.pm:209-213,290` mapping `ple_embed` to default HTML and echoing the same
  session JWT. Rust `http_renderer/client.rs:339,581-586` rejects that response, and publication
  reports `Draft Question cannot be published`. The source traces match the observed 422 contract.
- Evidence: M02 keeps the canonical predecessor Babel failure and supplemental diagnostic artifact.
  M11--M16 are implemented with focused checks passing. Their seeded registry gate is unavailable.
  M19 has 144 matrix and 18 phone comparisons plus the actual canonical static inherited failure.
  M20 has fast and database component passes after the private bind correction. Real browser and
  visual gates remain blocked. Task cleanup is complete: the runner receipt is
  `/Users/vosslab/nsh/PLE_M01_RUNNER/M01_RUNNER_RECEIPT.md`; only task-owned `ple-m01-lima` was
  stopped and deleted, the final Lima list is empty, and task containers and supervisors are absent.
- Next: qualify the standard renderer API from PLE using the acceptance checks in
  [WEBWORK_PG_RENDERER_API_USAGE.md](../../WEBWORK_PG_RENDERER_API_USAGE.md#renderer-independence).
  Route the integration change to PLE. Track renderer packaging and PG upgrades independently.
  Rerun the full BPW seed and connected gates after the PLE adapter passes the mixed-Assessment proof.

### M19 supplemental evidence - 2026-11-26

- Owner: visual verification lane.
- Evidence: independent review at `e31e96ca` compared 72 screenshot pairs across the browser and
  viewport matrix and found no modern-layout regression. Data was synthetic. The inherited narrow
  sign-in clipping at 393px was corrected to the 393px document width, replacing 534px. The final
  JS `dcb72858` and CSS `554978f4` replay has 144 matrix checks and 18 phone checks passed with
  zero page errors. Fifteen of 18 desktop pairs are pixel-identical. The remaining intentional
  phone and Profile visual changes are reviewed behavior. Baseline-inherited static screenshot
  verification reports `missing=myPools` and `unexpected=pendingCourseInvitations` until actual
  recapture.
- Next: reproduce the visual and workflow assertions with seeded controller data.

## Update format

Add one entry per status change:

```text
### MNN - state - YYYY-MM-DD

- Owner: agent task path
- Revision: commit or worktree revision
- Commands: exact automated commands
- Evidence: artifact paths and concise results
- Independent review: agent task path and result
- Next: pending, in progress, blocked by recorded failure, or complete
```

No ledger state depends on human review or approval.
