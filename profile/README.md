# opensquash

Local-first, deterministic open-source developer and decision-support tools built with Bun and TypeScript.

Browse the live tool catalog and project notes at [squash.tools/work](https://squash.tools/work).

## Tools

| Tool | CLI | Surfaces | Tier | License | Status | Summary |
|---|---|---|---|---|---|---|
| [`sleeper-gm`](https://github.com/opensquash/sleeper-gm) | `sgm` | CLI, MCP, Web UI, Container, Chrome MV3 | OSPS Tier 1 | MIT | Pilot | Deterministic Sleeper fantasy football GM: 4-factor copula Monte Carlo, FAAB auction shading, FantasyCalc & nflverse feeds, trade generator, read-only cited MCP server, and zero-DOM-injection Chrome Side Panel. |

## Engineering & Security Posture

- **Bun-first, zero-bloat cores:** Standalone TypeScript tooling built on Bun built-ins without unnecessary runtime dependencies.
- **Deterministic math over LLM guessing:** Quantitative state, simulations, and verification checks run deterministically; AI surfaces consume cited, read-only MCP and CLI outputs.
- **Supply-chain hardening:** 40-char SHA-pinned GitHub Actions, 7-day Dependabot cooldowns, CycloneDX SBOM + CISA KEV gating, SLSA Build L2 provenance attestations (`actions/attest-build-provenance`), and private vulnerability reporting.
- **AI-tooling-agnostic:** Standard `AGENTS.md`, `llms.txt`, `server.json` (MCP), and portable `.agents/skills/` definitions without vendor lock-in.

## Community & Governance

- [Security Policy](https://github.com/opensquash/.github/blob/main/SECURITY.md) — private vulnerability reporting and CISA KEV response SLAs
- [Contributing Guide](https://github.com/opensquash/.github/blob/main/CONTRIBUTING.md) — Bun-only workflow, Conventional Commits, DCO 1.1, and AI disclosure
- [Governance](https://github.com/opensquash/.github/blob/main/GOVERNANCE.md) — stewardship, AI contribution parity, and SemVer policy
- [Code of Conduct](https://github.com/opensquash/.github/blob/main/CODE_OF_CONDUCT.md) — Contributor Covenant v2.1
- [Support](https://github.com/opensquash/.github/blob/main/SUPPORT.md) — where to get help and open issues
