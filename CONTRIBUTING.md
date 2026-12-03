# Contributing to opensquash

Thank you for contributing to `opensquash` projects. Every repository follows a local-first, Bun-only, deterministic engineering workflow.

## Prerequisites

- **Bun** (pinned in `.bun-version` when present; install from [bun.sh](https://bun.sh))
- **git**

Use **Bun** for all dependency installation, tests, scripts, and typechecking. Do not substitute `npm`, `npx`, `node`, or `pip` in local development or CI workflows.

```bash
bun install --frozen-lockfile
bun run typecheck
bun test
```

## Local-First & Synthetic Data Only

- Everything must run offline/locally without requiring cloud LLM API keys.
- All test fixtures, demos, and documentation examples must use **synthetic** data only.
- Never commit real API keys, tokens, personal handles, personal emails, private tailnet hostnames, or local home-directory paths.

## Commit Style (Conventional Commits)

Use [Conventional Commits](https://www.conventionalcommits.org/) so `release-please` can generate accurate changelogs and semantic version bumps:

- `feat:` — new capability or flag (minor bump)
- `fix:` — bug fix or security patch (patch bump)
- `docs:` — documentation or runbook updates
- `test:` — test additions or improvements
- `refactor:` — internal code restructuring without behavior change
- `chore:` / `ci:` / `build:` / `perf:` — maintenance, CI workflows, build, or performance
- Append `!` (or a `BREAKING CHANGE:` footer) for breaking changes to CLI flags, exit codes, or schemas (major bump)

## Developer Certificate of Origin (DCO 1.1)

All commits must be signed off under the **Developer Certificate of Origin (DCO 1.1)** by adding a `Signed-off-by:` trailer (`git commit -s`):

```text
Signed-off-by: Your Name <you@example.com>
```

No Contributor License Agreement (CLA) or copyright assignment is required. Contributions are licensed under the target repository's `LICENSE`.

## AI Assistance Disclosure

If an AI coding agent substantially authored or assisted with your pull request, disclose that assistance in the PR description (or in a commit trailer). Human contributors remain fully responsible for verifying code correctness, tests, security boundaries, and citations before submitting.

## Pull Request Checklist

Before opening a pull request:

1. `bun test` passes cleanly.
2. `bun run typecheck` passes cleanly (when defined in `package.json`).
3. Hygiene / `open-gate` checks pass with zero secrets, personal identifiers, or prohibited AI shims.
4. `README.md`, `docs/runbooks/`, or `llms.txt` are updated if CLI surfaces or docs changed.
5. Commits follow Conventional Commits and carry `Signed-off-by:` (DCO 1.1).
6. AI assistance disclosure is completed in the PR template.
