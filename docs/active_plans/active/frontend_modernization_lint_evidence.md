# Frontend lint evidence

## Scope

This is the permanent summary of the M02--M04 lint evidence. The command receipts used to create
it are `/private/tmp/ple-frontend-lint-receipt.md` and
`/private/tmp/ple-oxlint-parity.z9oqxbcz/receipts.log`. Paths in `/private/tmp` are retained only
during runner retention. This document keeps the behavior findings with the active plan.

## M02 baseline

The isolated predecessor `d49b3e562` used Node 26.13.1, npm 12.2.3, and lock SHA-256
`31f9c5a87c0e5176bbdc2f33127507d18de0a74d14a8c3b0bf8e50935e006198`. A clean install resolved
Solid 1.9.18, Router 1.0.1, Playwright 1.65.0, ESLint 10.14.0, TypeScript 7.0.2's compiler, and
TypeScript 6.0.3's compatibility API. Generated contracts and `npm run check` passed: both
TypeScript projects, typed ESLint with no warnings, Prettier, and 23 Node tests completed in 10.83
seconds.

The canonical predecessor Wasm pipeline succeeded in 54.09 seconds. Its browser payload was
922,474 bytes, glue was 16,356 bytes, SHA-256 was
`a1125d3ecb85e09e4f4ebbf4ce1aebee287c35750d02f8cce352f9e0a31fcb6c`, and the Node bridge test
passed. The isolated starter sync `ae4992ea1` did not clean-install under `--strict-peer-deps`:
the Solid 2.0.4 and Router 2.0.1 manifest conflicted with the Solid 1 lock.

The exact unmodified predecessor client build is the canonical build baseline. It fails because its
old Babel route rejects the first type annotation in the JSX async callback at
`src/features/blueprint_course/blueprint_history.tsx:359`. A supplemental experiment temporarily
pre-transformed TSX before that plugin, restored the plugin byte-for-byte, and changed no source.
It produced a client artifact. It is supplemental diagnostic evidence only, never a successful
canonical predecessor build or connected-journey baseline.

## M03 parity

Oxlint 1.95.0 with tsgolint 7.0.2009 matches the baseline behavior for loose equality, implicit
coercion, missing function returns, unsafe template conversion, explicit and unsafe `any`, unsafe
member access and return, dropped and misused promises, awaits on non-thenables, primitive throws
and rejections, missing Node-tool globals, and application console warnings. It also preserves
intended allowances: underscore-prefixed unused values, explicit `void` promise use, TypeScript
test progress logging and test-runner promises, Node utility logging, and browser globals in
browser probes, E2E, and Playwright files. Unsafe returns still fail in TypeScript tests.

The production fixture is not byte-for-byte diagnostic parity. ESLint reports 16 errors and one
warning. Oxlint reports 15 errors and two warnings. The error count differs because ESLint reports
primitive throws through two rules. Oxlint reports the selected TypeScript rule once. Oxlint
also emits its additional warning for the same non-thenable `await` that the typed rule rejects.
This delta preserves failure for every required invalid behavior and is accepted only because it is
explicitly recorded here. The parity requirement was FAIL until this ledger evidence existed. It is
now documented as an accepted, behavior-preserving diagnostic delta.

The normal discovery path omits ignored generated API files. The production gate passes those
generated paths individually, so their typed diagnostics remain covered. Both TypeScript project
commands remain required. Oxlint does not replace project type checking.

Native standalone `no-octal` and `no-dupe-args` rules are not available. Oxlint's strict ESM
parser rejects the representative legacy octal and duplicate-parameter syntax before execution.
The selected TypeScript rule rejects primitive throws once, avoiding the predecessor's redundant
second diagnostic.

`--tsconfig tsconfig.lint.json` did not alter tsgolint's typed options for an isolated test. With no
discovered test configuration it falsely flagged `items[0]!` under
`no-unnecessary-type-assertion`. A nearest `tests/tsconfig.json` that inherits
`noUncheckedIndexedAccess` gives the intended result. This is a configuration behavior, not a
deferred semantic check.

Seven new Oxlint defaults are deliberately disabled for baseline parity:

- `no-callback-in-promise`
- `no-meaningless-void-operator`
- `no-misused-spread`
- `no-useless-default-assignment`
- `require-array-sort-compare`
- `no-useless-spread`
- `prefer-string-starts-ends-with`

The `no-misused-spread` default rejects deliberate code-point counting under an existing release
contract. The other six add new policy beyond the predecessor's lint behavior. They are controlled
omissions from this migration, not unsupported safety categories. Future work
may enable each only with a behavior decision and focused coverage.

## M04 cutover

On Apple arm64, the fresh lock passed `npm ci --strict-peer-deps`, package-policy checking,
`npm run check`, `bash -n check_codebase.sh`, and `git diff --check`. The lock SHA-256 at handoff
was `1e70f61e2de45712d169f804beb9f9f0dc23ba8fbdab213932802d5e43de0e34`. Solid 1.9.18 and Router
1.0.1 remained in the baseline lane. TypeScript 7.0.2 was direct. No installed transitive package
required `minimatch`. Both npm audit trees had zero findings. This check ran both TypeScript
projects, typed Oxlint, scoped Prettier, and 23 Node tests.

This evidence establishes the lint configuration and initial cutover. Aggregate lint repair remains
complete in the candidate: `npm run check` passes both TypeScript scopes, typed Oxlint with no
warnings, full Prettier, and 24 of 24 Node tests. A fresh isolated install has zero vulnerabilities
and matching lock bytes. The active dependency graph contains no old lint tooling, TypeScript 6, or
`minimatch`. M20 still repeats this gate as part of whole-release evidence.
