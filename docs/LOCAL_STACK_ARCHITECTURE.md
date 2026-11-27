# Local stack architecture

This document answers one operational question: why does each container in the
fixed developer stack exist? The owner uses
[containers/compose.yaml](../containers/compose.yaml) plus
`tests/e2e/compose.live-demo-browser.yaml`.
The base defines common services, networks, hardening, and one-shot setup. It
selects the `live-demo` application image with disposable-storage support; the
API and application workers share that image. The base `containers/Caddyfile`
owns the one HTTPS gateway. The owner overlay supplies seeded authentication
fixtures, the gateway's public-asset network attachment, and fixed
gateway-network addressing for the same runtime. The
normal path is `./launchers/run_live_demo.sh`. Direct controller operations use
`source source_me.sh && python3 local_stack.py`.
Focused private `local_stack_control` modules and the canonical browser owner
hold the lease through bootstrap, startup, database initialization,
installation data, Question Renderer Version, polling, readiness, and exact
cleanup.

The profile-only `database-migrator` job runs the canonical base installation
or recognized SQLx forward migrations, then verifies compatibility inside the
Compose data network. It is a short-lived controller dependency, not an
application service or host-facing database client.

The stack includes PLE's standalone WeBWorK PG renderer. The owner serves the
browser over HTTPS and uses production authentication; it does not select a
alternate authentication or SMTP overlay.

The lifecycle initializes the canonical schema before the API starts. After the
services are ready, the host shared Python importer creates complete public BPW
Blueprint Courses through ordinary HTTP routes. Trusted Rust phases supply the
temporary Instructor session and fictional membership. Biochemistry adoption and
representative Student Work remain ordinary HTTP product operations.

## Long-running services

The current local stack has the Services listed below. Its one long-running worker is the
Assessment Attempt expiry worker: it submits expired Attempts through the ordinary
whole-Assessment path and reaches the private renderer adapter only when that work is WeBWorK.
It exposes no grading lifecycle. Public-asset publication is a separate one-shot profile, not
generic worker work. Both remain separate from the browser-facing API.

| Service                  | Necessary role                                                                                                                                                         | Durable state                                                                          | Network boundary                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `gateway`                | Serves the built browser client and forwards same-origin `/api`, `/health`, and public-asset requests. It is the only PLE browser entry point.                         | None. The built `dist/` directory is mounted read-only.                                | Publishes one loopback port; joins `gateway_api`, plus the browser owner's data network only for public assets. |
| `api`                    | Authenticates sessions, authorizes course actions, coordinates attempts, and delivers either PLE-native presentations or exact backend-owned documents.                | None in the container. Authoritative records live in PostgreSQL and MinIO.             | Joins the data network, `gateway_api`, and `renderer_private`.                                  |
| `worker`                 | Runs Assessment Attempt expiry submission through the ordinary whole-Assessment path; it has read-only Question Source access and private renderer access for WeBWorK. | None in the container. Attempt records are in PostgreSQL; source objects are in MinIO. | Joins the data network and `renderer_private`; no browser, gateway, or public outbound network. |
| `public-asset-publisher` | One-shot, profile-selected public-asset publication after its own pending registry record exists; it is not a generic background worker.                               | None in the container. Its own Job state is in PostgreSQL.                             | Joins the data network only.                                                                    |
| `postgres`               | Stores relational platform authority: identities, courses, memberships, assignments, attempts, submissions, scores, jobs, and audit records.                           | `ple_pgdata`, a named volume mounted at PostgreSQL's data directory.                   | Publishes a loopback development port and joins the data network.                               |
| `minio`                  | Stores typed objects too large or inappropriate for relational rows: content packages, Student-specific exports and annotated exams, and temporary processing objects. | `ple_miniodata`, a named volume mounted at `/data`.                                    | Publishes loopback development API and console ports and joins the data network.                |
| `webwork-renderer`       | Runs the external `webwork-pg-renderer` image to execute PG/PGML render and grade requests. It is an engine, not a second assignment platform.                         | None. It has no volume and no SQL database.                                            | Joins only `renderer_private`; it has no host-published port.                                   |
| `question-thumbnail-renderer` | Captures bounded WebWork document previews with Playwright and encodes WebP thumbnails. It has no persistence authority. | None. Browser contexts and temporary files are ephemeral. | Joins only `renderer_private`; it has no host-published port. |

PostgreSQL is replaceable as a container, but the database service is not
semantically stateless. Its data is correctly outside the writable container
layer in the named `ple_pgdata` volume. Removing and recreating the container
keeps that volume unless the operator explicitly requests volume deletion.

The external renderer is genuinely stateless from PLE's perspective. PLE owns
immutable Question Source, the exact attempt-bound backend document, saved
opaque response, and recorded grade. The E1 WeBWorK path keeps no replay mapping
or renderer session state, so a renderer restart cannot lose an educational record.

The PLE-owned Question Thumbnail Renderer uses the same private network so it
can request packaged embed assets through the API's constrained renderer-asset
proxy during capture. The API depends on its healthy `/health` endpoint before
starting. That endpoint starts Chromium and reports readiness without calling
the API, so startup has no dependency cycle. The helper has no host port,
volumes, or credentials. Its image uses the repository-root npm manifest and
lockfile and is built separately from the Rust application image.

Every long-running local service is non-root where its upstream image permits,
has a read-only root filesystem, drops all Linux capabilities, sets
`no-new-privileges`, and has bounded CPU, memory, process, and writable-tmpfs
budgets. The exception is not a broad privilege grant: the networkless,
one-shot `local-data-volume-permissions` helper has only `CAP_CHOWN`, then exits
after setting the PostgreSQL volume root and retained MinIO tree owners. The Live
Demo accepts either rootless or rootful local Podman. These controls
contain accidental service escape and resource exhaustion; they do not make a host or Podman-socket
administrator unable to read disposable developer data.

## One-shot services

These containers run a bounded initialization task and exit successfully. They
are preferable to giving long-running application containers elevated startup
permissions.

| Service                         | Necessary role                                                                                                                             | Safety property                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `local-data-volume-permissions` | Assigns the PostgreSQL volume root and retained MinIO tree to the fixed daemon UIDs.                                                       | Rootless, networkless, one-shot, read-only-root task with only `CAP_CHOWN`; it changes ownership metadata and does not remain running. |
| `postgres-major-guard`          | Reads an existing `PG_VERSION` before PostgreSQL starts.                                                                                   | Read-only volume, no network, and refusal when the retained volume does not match the selected image's PostgreSQL major. It never migrates or deletes data.            |
| `createbuckets`                 | Creates the four required MinIO buckets idempotently.                                                                                      | It exits after setup; the API does not need bucket-administration behavior.                                                            |
| `identity-secret-init`          | Copies the host-owned invitation issuer and Question ID capabilities into an API-only runtime volume with the fixed API UID and mode 0600. | Networkless with a minimal capability set; raw host paths are not mounted into the API.                                                |
| `database-migrator`             | Initializes the modular base or applies recognized forward migrations, then verifies schema compatibility before application startup.      | Profile-only, no host port, and receives one controller-written private migration URL.                                                 |

Stopped successful one-shot containers may appear in `podman ps -a`. They are
not failed daemons and consume no running CPU after completion.

The fixed owner reports success only after each required one-shot exits zero and
every current daemon is healthy. It refuses duplicate owner-labelled
service instances rather than choosing one.

## Volumes

| Volume                 | Owner                      | Meaning                                                                                                                                   |
| ---------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `ple_pgdata`           | PostgreSQL                 | Durable relational authority. Preserve it across normal `down` and rebuild operations.                                                    |
| `ple_miniodata`        | MinIO                      | Durable object bytes and metadata. Preserve it with the relational volume.                                                                |
| `ple_identity_runtime` | Secret initializer and API | Runtime-only permission-normalized invitation issuer and Question ID capability copies, mounted only by the API; not educational records. |

PostgreSQL, MinIO, and `createbuckets` use fixed non-root identities, immutable
container roots, empty capability sets, `no-new-privileges`, bounded resources,
and bounded non-executable temporary filesystems. PostgreSQL writes only its
data volume plus an ephemeral Unix-socket directory; MinIO writes only its data
volume; `createbuckets` writes only temporary client configuration. The retained
data volumes are deliberately disposable developer state, not a host-compromise
barrier: a user who controls the Podman socket or host account can read
them. Production protection is separately owned by managed database/object
storage, IAM, and KMS controls.

The normal stop command is authenticated owner cleanup:

```bash
./launchers/run_live_demo.sh stop
```

The owner verifies exact cleanup of its resources; do not remove unrelated
projects or volumes with global Podman commands.

## Networks

| Network              | Members                                                     | Purpose                                                                                                                                             |
| -------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| default data network | `postgres`, `minio`, `api`, setup jobs, `database-migrator` | Relational and object-storage communication.                                                                                                        |
| `gateway_api`        | `gateway`, `api`                                            | Same-origin browser delivery without publishing the API directly.                                                                                   |
| `renderer_private`   | `api`, `worker`, `webwork-renderer`                         | Private PG render/grade traffic for the API and Assessment Attempt expiry path. The browser, gateway, PostgreSQL, and MinIO do not join it. |

There is no `webwork_db_private` network because PLE does not run WeBWorK2 or
MariaDB. WebWork2 remains reference material for application behavior; the
runtime integration is the smaller external PG renderer.

## External components

The image named by `PLE_WEBWORK_RENDERER_IMAGE` is built by PLE-owned packaging
from the pinned, unmodified upstream renderer and PG sources. Build-mode local
lifecycle startup rebuilds an absent local image from
`containers/Containerfile.webwork_renderer`; it pulls an absent published
selection only by immutable digest. PLE resolves the selected image to an OCI
configuration ID, verifies that the container uses that exact ID, records both
observations, probes real render and grade behavior, and consumes its documented
API. PLE does not copy the renderer implementation into this repository.

`OTHER_REPOS/pg`, `OTHER_REPOS/webwork2`, and
`OTHER_REPOS/webwork-pg-renderer` are comparison snapshots only. They are not
Compose build contexts, mounts, imports, or runtime dependencies.

An unrelated container such as a manually started `pg-test` is not a PLE
service. Compose project labels, rather than a name resemblance, determine
whether the PLE lifecycle may manage a container.

## Failure behavior

- If PostgreSQL or MinIO is unavailable, API readiness reports degradation
  because authoritative state cannot be accessed safely.
- If the renderer is unavailable while the API is running, WeBWorK-backed
  questions fail closed. PLE questions and stored records remain intact.
- Restarting or recreating the renderer requires no data recovery.
- A supported full start reattaches PostgreSQL and MinIO to their named volumes.
- The owner cleans and recreates its complete disposable stack rather than
  exposing individual developer-project restart controls.
- A Worker failure leaves durable jobs available for a later authorized lease.
- Gateway failure removes browser reachability but does not mutate records.

## Verification tiers

Fast permanent tests inspect durable topology and security properties: the
renderer has no database, volume, host port, or browser network; required
services remain in the normal stack; and controller parsing, project ownership,
and cleanup confirmation preserve their bounded contracts.

The current live acceptance command is:

```bash
source source_me.sh && python3 local_stack.py acceptance
```

It runs exactly two browser-free, disposable real-service lanes in order: the
PostgreSQL schema, authority, and persistence oracle; then the Course
Appearance PostgreSQL and MinIO coherence oracle. It does not start a gateway,
serve `dist/`, or execute a browser scenario. Its conflict preflight excludes
an existing default or fixed live-demo stack so these bounded service owners
cannot be confused with a browser lifecycle.

Browser and screenshot journeys are separate named evidence lanes. They build
and serve the production bundle through the fixed same-origin gateway and use
the same seeded product data as the local stack. Their results establish only
the visible workflows they exercise; [TEST_EVIDENCE_MODEL.md](TEST_EVIDENCE_MODEL.md)
defines the distinction from permanent and browser-free connected checks.

See [LOCAL_STACK_OPERATIONS.md](LOCAL_STACK_OPERATIONS.md) for operating commands and
[MULTI_SERVER_SETUP.md](MULTI_SERVER_SETUP.md) for replica and production
boundaries.

The local renderer has a pinned image reference and private network, but that
evidence does not approve an AWS renderer. Production keeps that feature
disabled until the external service is separately attested for private ingress,
image provenance, TLS identity, no database/object-store authority, and
fail-closed behavior.
