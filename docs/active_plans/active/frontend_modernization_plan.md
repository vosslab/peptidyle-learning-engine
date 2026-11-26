# Modern frontend plan

## Purpose

Modernize the TypeScript browser client without reimplementing platform behavior that current
browsers, SolidJS, or established tooling already provide. Move linting from ESLint to Oxlint and
migrate the client to SolidJS 2.0 while preserving PLE roles, routes, API contracts, and learning
flows. The manager and subagents can complete every milestone unattended.

This plan is the execution authority. Its companion
[frontend_modernization_status.md](frontend_modernization_status.md) records evidence and state.

## Principles and scope

- Let the browser own standard UI behavior. Use native `dialog`, popover, focus, dismissal,
  layout, and modern JavaScript where they meet the product requirement.
- Let Solid own reactive rendering and lifecycle. Retain PLE client and Rust code for domain rules,
  authorization, persistence, rendering, and deliberate custom interaction.
- Keep the existing client-side SPA, Rust API boundary, esbuild delivery, role model, and data
  model. This is a direct pre-production design migration, not a compatibility layer.
- Use a measured WebAssembly boundary only where its startup, transfer, and runtime trade-off wins.
- Preserve public routes, server-enforced authorities, session sanitization, and iframe boundaries.
- Every milestone has automated acceptance. A failing gate creates a reproducible issue for the
  next agent. No milestone waits for a person, email response, visual sign-off, or external pilot.

## Starting evidence

The client already uses native forms, dialogs, details, and selects. The profile menu still has
document-level outside-click and Escape behavior, and the DataSheet filter has duplicate Escape
handling. The modern-browser scan identified nine native candidates, two sorting candidates, and
one deferred-promise candidate. The client has extensive `createResource` and `createEffect` use,
the router is material, and the Wasm root provider awaits its bridge.

The starter sync at `ae4992ea1` added an Oxlint configuration and check invocation. The manifest
still names ESLint, the lockfile resolves Solid 1, and declared Solid ranges are not the installed
application. Current target browsers are Chrome, Edge, Firefox, and Safari. Automated
viewports cover desktop Instructor and Sysadmin at 1280x800 and Student at 1280x800, 800x1280,
393x852, and 800x800.

## Ownership and review

The manager owns integration, the status ledger, release evidence, and one connected browser lane.
Each implementer owns one bounded change and its narrow checks. A separate agent reviews each
completed milestone against this plan, its diff, and its evidence. Failures return a reproducible
issue to the owning milestone. A fresh specification review and a fresh quality review approve the
integrated candidate. Neither is a human gate.

Independent work can proceed in these lanes: M01 and M02, M03 after M02, M05--M09 after M04,
M10 after M04, M14 and M15 after their shared prerequisites, M17 after M16, and M19 after M16 and
M18. The manager serializes contract-affecting integration and records all outcomes in the ledger.

## Milestones

### M01: Provision unattended runner

Create an isolated reproducible runner with repository toolchains, Python, `cwebp`, and locked
Playwright Chromium, Firefox, and WebKit. On macOS use Podman with AppleHV when a VM is available.
otherwise use an isolated Linux runner. Fetch the public BPW, QPM, and renderer dependencies by
HTTPS with prompts disabled. Build the QPM BBQ converter and controller renderer. Acceptance is a
headless boot, HTTPS seeded sign-in, and cleanup. The runner retries its own provisioning and
records an unavailable dependency as failed evidence and continues without an operator.

### M02: Capture baseline

In an isolated checkout, reproduce coherent predecessor `d49b3e562` and starter sync
`ae4992ea1`. Clean-install dependencies. Run contracts, TypeScript, ESLint, baseline timings,
artifact-size capture, and public, Instructor, and Student journeys. Treat the coherent Solid 1
baseline as the source for M03--M09, then migrate Solid 2 as one connected candidate. Acceptance
is a versioned baseline report with revision, lockfile, commands, results, and artifacts.

### M03: Prove Oxlint parity

Add disposable Oxlint and typed-lint candidates using Oxlint 1.95 and TypeScript 7.0.2009. Map
current ESLint rules, project membership, test/app boundaries, and browser globals. Compare real
diagnostics on the client and fixtures. Explicitly test whether `--tsconfig` changes typed linting
and record the result. Acceptance is a rule-coverage matrix, a diagnostic delta, and a selected
configuration that rejects equivalent production mistakes.

### M04: Cut over to Oxlint

Make the selected lint configuration the only lint path in the check script. Remove ESLint after
M03 parity, use TypeScript 7 directly, remove `minimatch` if it becomes unreachable, and regenerate
the lockfile. A clean `npm ci`, package-policy check, and `npm run check` are required. Record the
typed-lint limitation and deferred rule in the plan evidence. Do not silently claim unsupported
type-aware behavior.

### M05: Raise JavaScript target

Move TypeScript libraries, compiler target, and esbuild output to ES2024. Replace eligible sorting
with `toSorted` after proving dense input behavior and preserve explicit ordering semantics. Use
native `Error` causes where applicable. Rerun the native scan. Acceptance covers sorting, decoder
imports, production build, and target-browser execution.

### M06: Replace deferred boilerplate

Use `Promise.withResolvers<boolean>` for unsaved-change and capture coordination while preserving
the resolver ownership and cleanup lifetime. Prove Stay, Save, Continue, duplicate navigation,
capture timeout, retry, and cleanup behavior. Acceptance is focused behavioral coverage plus a
review confirming the old deferred helper is gone from the migrated path.

### M07: Modernize profile dismissal

Replace profile document listeners with an immediate native popover/invoker arrangement, CSS anchor
placement, and native toggle behavior. Preserve arrow navigation, Home/End, Tab exit, actions,
Escape, outside dismissal, focus return, sign-out edge behavior, zoom, and the Student phone view.
Use a minimal capability fallback only where the target browser blocks the native invocation or
placement. Acceptance proves the listener removal and all stated keyboard and pointer behavior.

### M08: Modernize DataSheet filter dismissal

Use native `showModal` and close cleanup for the filter, removing duplicate Escape handling while
retaining a specific handler only if a browser intercept requires it. Prove abort, clear search,
selection retention, and focus return to the opener. Acceptance is focused controller coverage and
all supported-browser checks.

### M09: Make DataSheet sizing local

Use container queries and named containers for the 40rem layout transition. Preserve the sticky
layout and 32-column semantic priority model. Retain only the measurement logic that actually
expresses priority. Acceptance covers widths, clipping, sticky order, and keyboard navigation at
all product viewports.

### M10: Prove Solid 2 compiler

In an isolated candidate, select compatible `solid-js`, `solid-js/web`, router, and compiler
versions. Configure JSX import source and a minimal esbuild `onLoad` transform with DOM output and
source maps. Compile a routed entry point and a reactive control. Verify macOS arm and Linux,
reactivity, routed links, CSS output, source maps, and fingerprints. Use the official Babel route
only if the native compiler path is demonstrably blocked. Acceptance is a reproducible compiler
proof and selected implementation record.

### M11: Migrate router and shell

Convert routing and the application shell to Solid 2 using explicit route definitions and a
fallback shell. Verify case-sensitive route normalization, direct route loads, history back/forward,
404 behavior, and focus management. Acceptance is browser coverage for the shell and routes.

### M12: Verify session isolation

Preserve query clearing and cancellation across session/account changes. Create a delayed old-read
versus next-session test so stale responses cannot alter the next user's UI. Acceptance proves
logout/login, reauthentication, cancellation, and stale-response isolation.

### M13: Migrate shared reads

Move shared read paths to the selected Solid 2 async model. Cover loading, error, eligibility,
refresh, stale retry, empty states, effect splitting, and cleanup. Acceptance includes unit and
browser behavior for the shared data boundary.

### M14: Migrate Instructor writes

Migrate Instructor draft and assessment mutations while retaining guards, revisions, and save
results. Prove navigation, Stay, failed save, Save and Continue, and reload behavior. Acceptance
is controller and browser evidence for each write outcome.

### M15: Migrate Student Work

Migrate Student attempt timing, response, feedback, native/backend capture, keyboard save, reload,
reauthentication, submission, duplicate submission, and late responses. Acceptance is end-to-end
Student Work coverage across the defined viewports.

### M16: Complete Solid 2 cutover

After M05--M09, M14, and M15, convert remaining routes and lifecycle code, including `onSettled`
cleanup and synchronous stale-value flushing where tests prove it necessary. Remove the old
compiler/plugin only after a coherent candidate works. Acceptance is a clean install, release type
and lint check, and connected public/Instructor/Student flows.

### M17: Measure Wasm parity

Measure Wasm size, transfer, readiness, route impact, HTTP behavior, browser export, and Rust
fixture parity after the Solid 2 cutover. Acceptance is a benchmark report with fixtures and a
repeatable browser export check.

### M18: Evaluate consumer-scoped Wasm

Evaluate a consumer-scoped initializer and feature fallback against M17 measurements. Compare
startup, transfer, readiness, error recovery, and caller complexity. Adopt it only when objective
thresholds improve. Otherwise retain the current boundary and record the evidence. Acceptance is a
tested decision, not a presumed rewrite.

### M19: Verify browser and visual behavior

Run the connected candidate against a controller-gated trust model in headless Chromium, Firefox,
and WebKit, serving the actual production build from loopback. Record compatibility. Assert focus,
geometry, keyboard, route, dialog, popover, sizing, and critical workflow behavior. An independent
agent compares deterministic screenshots and reports deltas. The implementer fixes and replays
failures. Acceptance is cross-engine behavioral and visual evidence.

### M20: Verify integrated release

Stop owned demo services before aggregate verification. Run the aggregate gate, then the serial
browser suite. A fresh specification review and quality review inspect the integrated candidate,
repair any issue, and rerun affected gates. Preserve the prior accepted bundle as rollback input.
Acceptance is a complete evidence bundle, updated status ledger, temporary-resource cleanup, and
a release candidate that passes all automated gates.

## Test and evidence policy

For each milestone, record exact commands, revision, lockfile hash, tool versions, artifacts, and
pass/fail result. Use `npm run check`, production build plus Node Wasm tests, actual-browser export,
existing Playwright controller flows, and cross-engine screenshots. Run the repository fast and
complete suites separately and label them as independent evidence. Automated geometry and focus
assertions supplement screenshots. Screenshot similarity alone never approves an interaction.

## Migration safeguards

Keep the latest accepted artifact until M20 succeeds. Do not weaken API contracts, permissions,
session sanitization, route behavior, or server-side authorization to make a migration pass. The
manager may roll back to the prior accepted bundle whenever an integrated candidate fails, then
dispatch the smallest failing milestone with its recorded reproduction.

## Closure

M20 moves this plan and its status evidence to the archive only after all acceptance records are
complete. Subsequent bounded implementation tasks update `docs/CHANGELOG.md` under the repository
workflow. This documentation handoff does not alter product or release documentation.
