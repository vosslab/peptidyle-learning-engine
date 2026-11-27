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
| RDKit publication | accepted focused | The private thumbnail helper captured all four molecules using the API's two reviewed RDKit asset routes, and connected publication passed the previously failing PG source |
| Static bank conversion | accepted one-time | All 242 discovered static banks converted through the regular QPM command, including both current glycolysis banks |
| Full seeded import | accepted connected | The stock-renderer stack imported 524 source sets, adopted the Biochemistry Blueprint, provisioned representative Student work, and reached controller-owned HTTPS readiness |
| Mixed connected proof | accepted connected | Production Chromium published and released a mixed Assessment, saved and restored both response types, retried a failed save, and verified protected review after one Submission |
| Frontend release gates | accepted locally | The complete aggregate, three serial production browser scenarios, optimized three-engine checks, and 254-image canonical corpus passed |

The focused renderer cutover acceptance covers the seeded stack and the mixed
Assessment workflow. The integrated release acceptance is recorded below.

## Traceability

The public repository has zero tags, releases, and deployment artifacts. No earlier deployment has
independent acceptance evidence. The diagnostic predecessor `d49b3e562` client artifact retains
JS SHA-256 `bb6a1ab042b3e59c0abf0a5368dc73b27fb2797583d34c71458a550c4d2419a1`.

Node-only audited exceptions are optional. A full dated dependency-freshness snapshot is outside
this modernization scope and expires before it can support a release decision.

| Milestone | State | Dependency | Evidence |
| --- | --- | --- | --- |
| M01 | complete | none | Headless startup, all 524 imports, seeded HTTPS sign-in, and cleanup passed on the existing macOS Podman machine |
| M02 | complete | M01 | Independent review verified the recorded predecessor build failure, lint and Wasm results, lockfile, and diagnostic artifact |
| M03 | complete | M02 | parity delta and configuration decision recorded |
| M04 | complete | M03 | candidate-wide check passes with no lint warnings |
| M05 | complete | M04 | accepted ES2024 behavior coverage passed on main |
| M06 | complete | M05 | accepted deferred-promise behavior coverage passed on main |
| M07 | complete | M04 | focus and zoom behavior accepted in three engines |
| M08 | complete | M04 | IME correction accepted in Chromium, Firefox, and WebKit |
| M09 | complete | M04 | container-query CSS verified in three engines |
| M10 | complete | M04 | macOS and native Linux arm64 compiler proofs pass |
| M11 | complete | M10 | Focused routing and seeded direct-route, history, fallback, and focus checks passed |
| M12 | complete | M11 | Seeded sign-out and delayed prior-session read isolation passed |
| M13 | complete | M11 | Focused read and seeded Course Progress checks passed |
| M14 | complete | M12, M13 | Focused write probes and seeded Instructor editing, publication, and release passed |
| M15 | complete | M12, M13 | Focused four-viewport checks and seeded mixed Student Work passed |
| M16 | complete | M05-M09, M14, M15 | Solid 2 clean install, type and lint checks, and seeded public, Instructor, and Student flows passed |
| M17 | complete | M16 | release bridge/facade proof passes. No connected timing claim |
| M18 | complete | M17 | eager path retained. No connected Attempt first-use comparison |
| M19 | complete | M16, M18 | Connected Chromium, Firefox, and WebKit passed on the optimized client. The canonical gallery and independent visual review passed |
| M20 | complete | M19 | Complete aggregate, serial Chromium, independent specification and quality reviews, and owned-resource cleanup passed |

## Evidence updates

The milestone table gives the current state. The dated attempts below preserve observations from
earlier revisions, including the renderer failure resolved in the stock cutover.

### Existing macOS Podman replay - 2026-11-26

- `./launchers/all_test.sh` passed schema checks, the Rust workspace, TypeScript,
  Oxlint, 25 Node tests, 9,073 pytest cases, and the disposable PostgreSQL oracle.
  The independent `./launchers/run_fast_checks.sh` run passed with the same
  offline counts. `./build.sh --debug` and the standalone Wasm bridge also passed.
- The fresh review identified stale Student capture selectors and Profile
  invocation's use of the newer `commandfor` attribute. Updated the selectors
  to the current accessible state and switched Profile to the native
  `popovertarget` toggle. The focused TypeScript, lint, and format checks passed.
- `python3 local_stack.py start --headless` imported all 524 source sets and reached
  HTTPS readiness on Podman 6.2.1 and Compose 1.6.0. Host Python used an isolated
  installation of its declared `lxml` dependency. The original sandboxed run
  stopped at a QPM table that launches Chromium. An isolated input-bank replay
  and the normal controller run both passed with normal macOS browser permissions.
  The official renderer ran as UID/GID `10001:10001` with a read-only filesystem.
- `python3 tests/e2e/e2e_live_demo_production_browser.py --running` passed the
  authentication and authorization, Sysadmin Student-data access, and mixed native
  and WeBWorK Student Work scenarios in serial order.
- `./pipeline/build_wasm.sh`, `node pipeline/build.mjs --skip-wasm`, and
  `node tests/e2e/e2e_wasm_bridge.mjs` built and checked the optimized Wasm and the
  minified frontend `2f617c23`. The served bridge path is
  `/wasm/f2aeeff92cf3/ple_bridge_bg.wasm`. Its body was 921,309 bytes in each engine.
- A one-time matrix confirmed seeded Instructor and Student sign-in, pointer
  and Escape dismissal, Profile arrow/Home/End/Tab navigation, the native
  DataSheet filter dialog, Student Courses navigation, and no horizontal overflow
  at 393 by 852 in Chromium 159.0.8154.6, Firefox 159.0, and WebKit 27.2 from
  Playwright 1.65.1. JavaScript, CSS, and bridge assets stayed on the exact loopback
  origin. Chromium used the controller's SPKI pin. Node independently validated
  the CA chain. Firefox and WebKit used context-local certificate handling under a
  same-origin request guard. The three single-sample bridge timings were 8.6 ms,
  7 ms, and 7 ms.
- Receipts: `/private/tmp/ple-finish-plan.33vW5ZgW/`, including `aggregate.log`,
  `fast.log`, `browser-replay.log`, `browser-serial.log`, `release-wasm.log`,
  `release-client.log`, `release-http-assets.log`, and `connected-matrix/stable/result.json`.
- The BPW checkout used for this replay matches its public `main` at
  `4d1b697f0604d6fcab9ab066db2a2786fd5b314d`. The shared browser catalog lookup
  selects current imported Questions by backend, response type, format, and
  availability. Instructor preview checks cover the distinct PG and PGML radio
  controls and PGML matching selects. Student delivery asserts the selected live
  publication revisions. The separate renderer and content repositories keep
  ownership of their sources.

### M01, M19, and M20 acceptance - complete - 2026-11-26

- Owner and candidate: manager, base revision `20c58ac85` plus the final working tree.
  Node 26.13.1, Rust 1.100.0, Python 3.12.16, Playwright 1.65.1, Podman 6.2.1,
  and Compose 1.6.0 ran on macOS arm64. The lockfile digests recorded below
  were unchanged. The prior locally working bundle is retained in
  `/private/tmp/ple-finish-plan.33vW5ZgW/prior-local-bundle`.
- `python3 tests/e2e/e2e_live_demo_production_browser.py --running` passed all
  three scenarios with the current BPW catalog discovery. The clean canonical
  run seeded all 524 source sets and served the same optimized bundle. The
  authored Hotspot checked its published image through the authorized delivery
  route before use. The publisher drained the import queue, then the real
  pointer and keyboard journeys passed save, reload, submission, and grading.
- `./devel/capture_screenshots.sh --build none` published 254 screenshots across
  31 scenarios, including all nine Student response types at four widths.
  `node --import tsx tests/playwright/capture_live_demo_screenshots.mjs --verify-static`
  passed route coverage, manifest, image receipt, and atlas verification.
  The manifest SHA-256 is
  `309e92ea3edd9174d3235c4102fd87be32fdbe858f087cba0b3792c3cba907e3`.
- Independent specification and quality reviews approved live catalog selection,
  exact receipt IDs, keyboard and dismissal behavior, and the Student
  history-only privacy allowance. The visual reviewer found comparable stable
  states in all three engines. The fresh captures preserved readable controls
  and actions at their recorded viewports. Compact Response Stats prioritizes
  the Question and review action on phones, with the counts available in Cards,
  Visual Boxes, or column options. The phone WeBWorK capture showed a small
  partly visible control at the frame edge. The Question and selected answer
  remained readable.
- `./launchers/run_live_demo.sh stop` removed the owned demo resources.
  `./launchers/all_test.sh` passed schema, both Rust feature lanes, Wasm,
  TypeScript, Oxlint, 25 Node tests, 9,070 pytest cases, and the disposable
  PostgreSQL schema, authority, and persistence oracle.
- Final receipts in `/private/tmp/ple-finish-plan.33vW5ZgW/` include
  `canonical-ready-start.log`, `canonical-ready-publish.log`,
  `canonical-verify-static.log`, `browser-serial-imported.log`,
  `connected-matrix/stable/result.json`, `final-stop.log`, and
  `final-aggregate.log`.

### Stock renderer cutover - connected checks passed - 2026-11-26

- Owner: manager and stock-renderer lanes.
- Candidate: `20c58ac85` with the publication and browser-harness changes in
  the working tree. The Linux runner used Node 24.22.3, Rust 1.100.0, Python
  3.14.4, and Podman 5.7.0. Cargo lock SHA-256 is
  `27d055c9d6aa4a3be1cccc6f7a2f61029b39d419b5c37ba1be6e855b497978e6`.
  Node lock SHA-256 is
  `e9d753ddccb75d501f61b134d14be9071a6bbb8da83c0972e08ac764d6f64e92`.
- Commands: `npm run check`, `./check_rust.sh`, focused pytest packaging and
  socket checks, and the packaged renderer's `probe_render_api.sh --exercise`.
- Evidence: `npm run check` passed types, typed lint, format, and 25 Node tests.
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
- Connected commands: `python3 local_stack.py start --headless` followed by
  `python3 tests/e2e/e2e_live_demo_production_browser.py --running --scenario student_work`
  in the task-only Linux arm64 runner. Import completed all 524 source sets and
  the controller published HTTPS readiness. Production Chromium passed the
  mixed Assessment in 20 seconds. The test delayed the real public bridge
  request while retaining the HTTPS document, retried a failed response save,
  restored both response types, and verified that correct answers appear only
  after Submission while the recorded response stays read-only.
- `python3 tests/e2e/e2e_live_demo_production_browser.py --running` passed all
  three registered scenarios serially on the same owner. Authorization and
  session isolation took 3.3 seconds, Sysadmin Student-data confirmation and
  audit receipt took 20 seconds, and mixed Student Work took 12.2 seconds. The
  route test distinguishes the transport-level 400 for malformed escaping and
  the rejected Course state for well-formed encoded ID variants.
- On the same seeded production build, Firefox and WebKit passed sign-in,
  native Profile Escape, Courses routing, main-content focus and same-origin
  asset requests. The one-time browser contexts accepted the local certificate
  after a separate Node TLS request validated the fixed controller CA and origin.
- Independent review verified the two exact RDKit publication routes and the
  resulting thumbnail. The 242-bank QPM conversion sweep passed with the same
  flags the normal importer uses.
- `./devel/capture_screenshots.sh --build none` captured seven current
  source-backed stock PG previews and reached `student_scores`. Mary's Scores
  route did not present the table or the expected empty state. The focused
  Scores replay reproduced the missing state. The complete corpus and its
  manifest were not published.
- The task-only Lima VM, portable executable bundle, private state directories,
  and that setup's downloaded images were removed. The host's existing Podman
  machine passed its disk guard.

### M02 - baseline recorded - 2026-11-26

- Owner: manager baseline lane.
- Commands: clean `npm ci`, `npm run check`, Wasm build, Node Wasm bridge test, and the exact
  predecessor client build described in the lint evidence.
- Evidence: predecessor `d49b3e562` clean-installed Solid 1.9.18, Router 1.0.1, Playwright
  1.65.0, ESLint 10.14.0, and TypeScript 7.0.2. `npm run check` passed both TypeScript projects,
  typed ESLint, Prettier, and 23 Node tests in 10.83 seconds. The canonical predecessor client
  build fails at `src/features/blueprint_course/blueprint_history.tsx:359` because the old Babel
  path rejects a type annotation in a JSX async callback. This prevents the canonical predecessor
  browser journeys. A supplemental diagnostic artifact used a temporary plugin workaround and
  restored that plugin byte-for-byte.
- Independent review: checked the canonical error against `git show`, the Git lockfile against
  its recorded SHA-256, the recorded lint and Wasm timings, and the supplemental JavaScript and
  canonical Wasm digests. Accepted the versioned record of the failed build and its available checks.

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

### Historical pre-cutover attempt for M01, M19, and M20 - 2026-11-26

- Owner: renderer and release lane.
- Evidence: the Fedora stack reaches healthy HTTPS. Full seed publication is blocked by public
  renderer `a06111e`: it has no PLE `ple_embed`, every public branch lacks the template, no public
  release or registry coordinate supplies it, and the runner checkout was clean. The compatible
  historical configuration `296f4f4...` is from September. The separate 2026-10-13 revision
  `eada5de385c19296a06f1753659ac8dbb43e309c11bfd07d8cdf9d4bcb1b5660` was built from a modified,
  unpublished sibling. See
  [webwork_pgcore_investigation.md](../active_plans/reports/webwork_pgcore_investigation.md).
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
  [WEBWORK_PG_RENDERER_API_USAGE.md](../WEBWORK_PG_RENDERER_API_USAGE.md#renderer-independence).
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
