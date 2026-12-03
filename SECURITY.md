# Security Policy

## Supported Versions

Security fixes are released for the latest tagged release of each `opensquash` repository (and `main` for pre-1.0 pilot tools). Older minor or major versions are not backported unless explicitly announced in the repository's `CHANGELOG.md`.

## Reporting a Vulnerability

**Do not report security vulnerabilities in public GitHub issues, pull requests, or discussions.**

Report vulnerabilities privately through GitHub Private Vulnerability Reporting on the affected repository:

- Navigate to **Security -> Advisories -> Report a vulnerability** on the target repository (`https://github.com/opensquash/<repo>/security/advisories/new`).

Please include:

1. Affected repository, version or commit SHA, and component/surface (CLI, HTTP/MCP server, container, browser extension, or CI workflow).
2. Clear reproduction steps or a minimal proof-of-concept using synthetic inputs.
3. Impact assessment (for example: command/path injection, localhost `Origin` bypass / DNS rebinding, supply-chain gate bypass, or secret exposure).

We request a **90-day coordinated disclosure window** from initial acknowledgment while a fix and release advisory are prepared.

## Scope

In scope for `opensquash` repositories:

- Command injection, path traversal, or arbitrary file read/write in CLI or container entrypoints
- Localhost HTTP/MCP `Origin` validation bypasses, DNS rebinding, or unbounded request body issues
- CI/CD release integrity or provenance bypasses (ADR-0051 signing isolation, SHA-pinning, SBOM/KEV gate bypasses)
- Secret, credential, or private-data exposure in shipped artifacts or workflows

Out of scope:

- Theoretical denial-of-service reports without a realistic exploit vector
- Upstream dependency advisories already tracked unless proven exploitable in a shipped surface
- Findings that depend on physical access or already-compromised local administrator privileges

## Response Timeline

| Category | Target SLA |
|---|---|
| Initial acknowledgment | Within 48 hours |
| Initial triage & severity assessment | Within 7 days |
| CISA KEV catalog entry in a shipped component | By the catalog's due date for that entry, or within 14 days of confirming impact (whichever is shorter) |
| Critical severity fix | Within 14 days |
| High severity fix | Within 30 days |
| Medium severity fix | Within 90 days |
| Low severity fix | Within 180 days, or next planned release if sooner |

### Where the KEV Figure Comes From

CISA's Known Exploited Vulnerabilities (KEV) catalog due dates apply to US federal civilian agencies; `opensquash` voluntarily adopts those catalog due dates alongside a hard 14-day ceiling for any confirmed-impactful KEV entry in a shipped dependency or container base.

## Vulnerability Exploitability Statements (OpenVEX)

When a scanner or SBOM finding in a dependency is investigated and confirmed non-exploitable in a repository's shipped surface (for example, `component_not_present` or `vulnerable_code_not_in_execute_path`), maintainers may publish an assessed **OpenVEX v0.2.0** document alongside the release CycloneDX SBOM. Unassessed findings are never marked `not_affected`.
