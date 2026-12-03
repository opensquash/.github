# opensquash/.github

Organization-wide defaults, community health files, issue/PR templates, and deterministic SHA-pinned reusable GitHub Actions workflows for [opensquash](https://github.com/opensquash) (`https://squash.tools/work`).

## Contents

- [`profile/README.md`](./profile/README.md) — Organization profile displayed on `github.com/opensquash`
- Inherited org-default health files: [`SECURITY.md`](./SECURITY.md), [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md), [`GOVERNANCE.md`](./GOVERNANCE.md), [`SUPPORT.md`](./SUPPORT.md)
- Templates & automation: [`.github/ISSUE_TEMPLATE/`](./.github/ISSUE_TEMPLATE/), [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md), [`.github/dependabot.yml`](./.github/dependabot.yml)
- Self-validation CI: [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) and [`.github/scripts/validate-workflows.test.ts`](./.github/scripts/validate-workflows.test.ts)

## Reusable Workflows (`workflow_call`)

All reusable workflows run exclusively on `ubuntu-latest`, set top-level `permissions: contents: read`, use `persist-credentials: false`, pin every `uses:` to a verified 40-char commit SHA, require zero Python, and contain zero `gh-aw` jobs.

| Workflow | Purpose | Key Contract Highlights |
|---|---|---|
| [`reusable-bun-ci.yml`](./.github/workflows/reusable-bun-ci.yml) | Bun install, typecheck, test, `llms.txt` drift, and generic hygiene gate | Supports `working-directory`, auto-detects `llms:check` and `gate` scripts |
| [`reusable-security.yml`](./.github/workflows/reusable-security.yml) | CodeQL, Rust `zizmor`, checksummed TruffleHog, `bun audit`, Hadolint, CycloneDX + CISA KEV, Scorecard | Zero Python; `zizmor` runs cleanly under `contents: read`; KEV enforces on schedule/dispatch or `kev-enforce: true` |
| [`reusable-release.yml`](./.github/workflows/reusable-release.yml) | ADR-0051 split release (`build` -> `sign-and-release`, plus isolated `publish-oci`) | Read-only `build` (`no-cache: true`); checkout-free `sign-and-release` with `harden-runner` block, SLSA L2 provenance, and opt-in `npm publish --provenance` |
| [`reusable-release-please.yml`](./.github/workflows/reusable-release-please.yml) | Conventional Commits Release PR automation | Blocks egress except `api.github.com:443`; supports single-package `release-type` or manifest mode |

### Caller Usage

Pin callers to the exact 40-character commit SHA of `opensquash/.github` (never `@main` or floating tags):

```yaml
jobs:
  ci:
    uses: opensquash/.github/.github/workflows/reusable-bun-ci.yml@<40-char-commit-sha> # v1.0.0
```

## Local Validation

Zero `node_modules` or `package.json` required:

```bash
bun test ./.github/scripts/validate-workflows.test.ts
```
