# Plan: Verify hybrid browser TLS

## Goal and context

Verify that the normal Podman Live Demo serves browser HTTPS with TLS 1.3 hybrid key agreement
using `X25519MLKEM768` and still supports classical `X25519` clients. The hybrid group combines
X25519 with ML-KEM-768 for key agreement. Certificate authentication is a separate part of the
handshake. [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024.html)

The repository contains an [AWS deployment design](../../MULTI_SERVER_SETUP.md). Production
hosting remains undecided.

## Design philosophy

Use the TLS defaults of the service that terminates browser HTTPS and verify the negotiated group.
Go 1.24 enables `X25519MLKEM768` by default when curve preferences are unset. The running Caddy
gateway determines what the Live Demo actually serves. [Go TLS defaults](https://go.dev/doc/go1.24#crypto/tls)

## Scope

- Start the normal Podman Live Demo. Test fresh TLS 1.3 sessions against its browser HTTPS hostname
  with certificate and hostname verification enabled. Offer only `X25519MLKEM768` in one probe and
  only `X25519` in the other. Confirm the group and successful HTTPS response in each run.
- Use a current browser with default TLS settings and a trusted endpoint. Record the negotiated
  group for a fresh connection. Keep the Caddy group defaults. Update the gateway base image
  only if the running build lacks hybrid support, then repeat the probes and run the canonical
  connected browser suite.
- If the AWS deployment design is selected, stage its existing `TLSv1.2_2021` CloudFront viewer
  policy on the public staging hostname with a trusted certificate. Repeat the hybrid and
  classical probes, then verify seeded sign-in and an Assessment. Report the browser-to-CloudFront
  and CloudFront-to-origin results independently. [CloudFront viewer TLS](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/secure-connections-supported-viewer-protocols-ciphers.html)
  [CloudFront certificate requirements](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-requirements.html)
- Keep the work at the browser transport boundary. Passkey, SSH, TOTP, and database changes are
  outside scope.

## File scope

| File | Intended change |
| --- | --- |
| [SECURITY_MODEL.md](../../SECURITY_MODEL.md) | Record the verified TLS policy, probe procedure, and deployment evidence. |
| [Containerfile.gateway](../../../containers/Containerfile.gateway) | Update the base image only if the runtime lacks hybrid support. |
| [CHANGELOG.md](../../CHANGELOG.md) | Record the outcome after the fast checks pass. |

## Milestones

| M | Title | Summary | Goal |
| --- | --- | --- | --- |
| 1 | Local verification | Probe the normal Live Demo with both limited-group clients and a browser at its defaults. | Verify hybrid negotiation and classical compatibility. |
| 2 | Conditional staging | If AWS is selected, probe its viewer policy and exercise seeded sign-in and an Assessment. | Verify the public staging entry point and report origin evidence independently. |
| 3 | Documentation and checks | Record the measured policy and probes, run `source ./source_me.sh && ./launchers/run_fast_checks.sh`, and update the changelog. If the gateway changes, run `source ./source_me.sh && ./devel/run_playwright_tests.sh`. | Make the evidence reproducible and check the affected behavior. |

*Plan created with `vosslab-skills:medium-plan-drafter`.*
