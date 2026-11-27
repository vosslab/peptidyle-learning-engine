# WebAssembly modernization evidence

## Decision

Retain the eager application provider. The scratch consumer-scoped build removes both bridge
requests from sign-in and Instructor Library and preserves Draft validation when the bridge loads.
At modernization acceptance, the client sent a fallback request after a failed download, and the
production server had no matching route. The follow-up made WebAssembly a
[startup requirement](../CONTRACTS.md#boundary-invariants) and removed the fallback HTTP calls.
The scratch build starts the bridge
after the Student Attempt context arrives, so the Draft result cannot establish Attempt latency.
A controller-owned timing comparison would be needed before adopting the scoped provider.

## M17 release bridge and browser parity

The Solid 2 production package had client bundle `main.7e0888a5.js` and bridge path
`/wasm/f2aeeff92cf3/`. Node used the sibling release binding and reported version `26.11.0`.
The browser probe loaded the package's actual web binding on loopback in Playwright 1.65.1.
Each of Chromium, Firefox, and WebKit ran three samples in fresh browser contexts. Browser
readiness spans import through completed bridge initialization and excludes document load.

| Browser | Cold bridge readiness samples in ms | Median in ms |
| --- | --- | ---: |
| Chromium | 5.0, 4.6, 4.5 | 4.6 |
| Firefox | 12, 9, 13 | 12 |
| WebKit | 12, 10, 19 | 12 |

| Release asset | Raw bytes | Gzip bytes | Brotli bytes |
| --- | ---: | ---: | ---: |
| `ple_bridge.js` | 16,356 | 3,807 | 3,272 |
| `ple_bridge_bg.wasm` | 921,309 | 200,041 | 147,810 |
| Total | 937,665 | 203,848 | 151,082 |

Gzip and Brotli are local compression measurements. The uncompressed loopback HTTP probe saw
one same-origin 200 response per asset with JavaScript and `application/wasm` MIME types, and
938,265 total bytes in browser Resource Timing including headers. Production Caddy headers,
conditional requests, and on-wire compression remain unmeasured.

All browser samples matched the 14 fixture results computed by native Rust `domain` and
`question_model` code.

- Public format validation accepted complete and blank matching responses and reported a missing
  required choice and excess short-text length.
- Presented format validation reported a missing required choice.
- Timing returned the finalized-within-grace verdict and checked ordinary countdown,
  zero clamping, and untimed countdown.
- Assessment capability validation reported a missing `serverGrading` capability.
- Draft preview returned a ready PLE prompt and an unavailable WeBWorK offline preview.
- Presentation verification accepted the native token and rejected a title mutation.

Browsers also matched the Rust package version and rejected malformed response-format JSON and a
duration beyond JavaScript's safe integer range. The focused native Cargo run passed all 10
tests in the two owner crates.

The timing fixture calls the generated bridge with the Rust wire key `timer`. An earlier
TypeScript facade declared and serialized `timing`, which the release bridge rejected with
`invalid timer evaluation: missing field timer`. The current facade uses `timer`. The Attempt
route calls the separate assessment remaining-duration export.

## M18 consumer-scoped experiment

A matched scratch pair used the production pipeline on the same Solid 2 source snapshot and
identical `f2aeeff92cf3` bridge assets. The eager baseline was `main.a5070d0e.js` and the
consumer-scoped candidate was `main.6da1eaf5.js`. The prototype moved the existing shared
provider from the root to the two actual browser call sites, Student Assessment Attempt and
Question Draft Editor. The diff covered four source files, with 28 insertions and 12 deletions.
Both underlying consumers retained their existing facade calls and shared promise. The prototype
kept the existing fallback and reload behavior.

The Chromium fixture served the actual bundles and synthetic same-origin API responses. The
five normal cold samples below exclude the separate clean load after failure. Readiness means the
visible email field, Library keyword search field, or Draft preview radio control was present.
First Draft validation measures radio change to the Test response button becoming usable.

| Measure | Eager baseline samples in ms | Consumer-scoped samples in ms | Medians in ms |
| --- | --- | --- | --- |
| Sign-in ready | 68.5, 66.4, 65.1, 65.5, 65.1 | 56.3, 53.6, 54.7, 53.4, 53.1 | 65.5 / 53.6 |
| Instructor Library ready | 92.3, 87.8, 88.1, 89.9, 88.4 | 82.8, 80.9, 80.9, 81.2, 80.6 | 88.4 / 80.9 |
| Direct Native Draft ready | 99.0, 99.3, 97.8, 99.9, 101.4 | 101.3, 100.2, 100.9, 101.7, 101.2 | 99.3 / 101.2 |
| First Draft validation | 1.6, 1.5, 1.5, 1.4, 1.5 | 1.6, 1.6, 1.5, 1.5, 1.6 | 1.5 / 1.6 |

The scratch candidate removed both bridge requests and all 938,265 transfer bytes from sign-in
and Library. Direct Draft continued fetching both assets and transferred the same bytes. The
small Draft timing differences are descriptive. They provide no estimate of connected latency.

A 250 ms server-side hold on the Wasm response delayed eager sign-in to 321.1 ms and eager
Library to 349.7 ms. The scoped build showed those controls in 55.2 and 80.4 ms respectively and
made no bridge requests. The same delayed response left Draft interactive at 360.2 ms and
363.9 ms in the eager and scoped builds.

An injected HTTP 503 entered the existing fallback on both Draft builds. A radio change made one
POST to `/api/validation/response-format` and enabled Test response after the fixture returned a
native Rust format check. That check took 27.2 and 22.9 ms in the two injected samples. The next
untouched context loaded Wasm and completed Draft validation locally. This verifies recovery in
a fresh document. Both builds use the existing one-initialization-per-document policy.

The 200 response was synthetic. The client declares `/api/validation/response-format` in
`src/api/http_client/request.ts`, and the existing implementation status records its missing
server route in `docs/archive/implementation_status.md`. A second experiment returned 404
for this path. Both builds entered the failed validation state and kept Test response disabled.
The next clean load returned to Wasm in both builds.

## Reproduction and connected results

The temporary scripts, patches, raw JSONL, and compared packages are in the integration worktree
under `tests/_temp/wasm-modernization/`. Run from its root with Node, Cargo, and the installed
Playwright engines. Use the checkout's compiled `dist/` with content-addressed assets for M17.
The two scratch packages were built with `node pipeline/build.mjs --skip-wasm` after copying the
same release output. Their four-file source delta is in `consumer-experiment.patch`.

```bash
source ./source_me.sh
probe=tests/_temp/wasm-modernization
CARGO_TARGET_DIR="$PWD/$probe/native-target" node "$probe/native_oracle.mjs"
node tests/e2e/e2e_wasm_bridge.mjs
node "$probe/offline_bridge.mjs" dist

pair="$probe/consumer-experiment"
node "$probe/offline_sign_in.mjs" "$pair/baseline-dist"
node "$probe/offline_sign_in.mjs" "$pair/dist" --expect-route-independent
node "$probe/offline_sign_in.mjs" "$pair/baseline-dist" --library
node "$probe/offline_sign_in.mjs" "$pair/dist" --library --expect-route-independent
node "$probe/offline_sign_in.mjs" "$pair/baseline-dist" --draft
node "$probe/offline_sign_in.mjs" "$pair/dist" --draft
node "$probe/offline_sign_in.mjs" "$pair/baseline-dist" --draft --unserved-fallback
node "$probe/offline_sign_in.mjs" "$pair/dist" --draft --unserved-fallback
```

The connected probe uses the existing controller HTTPS trust and receipt.

```bash
source ./source_me.sh && python3 tests/e2e/e2e_live_demo_production_browser.py \
  --running --spec tests/_temp/wasm-modernization/measure.spec.ts
```

It uses the seeded Instructor Library and the seeded Student Attempt from the ordinary visible
workflow. The selected Attempt ID lives in browser history. The probe copies the captured
history state into fresh contexts without reusing their cache. A native Draft is measured if one
exists. Setting `PLE_WASM_CREATE_DRAFT=1` creates a Draft through the visible UI on the disposable
stack if the list is empty. That probe is reserved for a future comparison if the scoped provider
is reconsidered.

The retained eager provider was measured on the existing macOS Podman machine with the optimized
bundle `main.2f617c23.js`. Each browser used a fresh context and signed in to the seeded Instructor
Library. The Wasm body was 921,309 bytes in all three engines. Single Resource Timing samples were
8.6 ms in Chromium, 7 ms in Firefox, and 7 ms in WebKit. These describe the observed loopback
download and exclude application initialization.

The controller-owned Caddy gateway returned `text/javascript` for the 16,356-byte glue and
`application/wasm` for the Wasm body. This Live Demo profile returned `Cache-Control: no-store` and
an `ETag` for both. A conditional request with the capture's `ETag` returned HTTP 304 with zero
body bytes for each asset. Neither response used compression when requested with
`Accept-Encoding: br, gzip`.
