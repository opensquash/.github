# Governance

## Maintainers and Succession

`opensquash` repositories operate under a **BDFL (Benevolent Dictator For Life) with a named successor** governance model:

- **Lead maintainer:** Holds final stewardship over architecture, security posture, release tags, and repository access.
- **Named successor maintainer:** Holds backup repository and release permissions and automatically assumes lead stewardship if the lead maintainer is unreachable for 30 consecutive days or steps down.

Every pull request requires maintainer approval and green deterministic CI checks before merge; unreviewed auto-merges are disabled. Reach maintainers via repository issues/pull requests for public work, or via GitHub Private Vulnerability Reporting (`SECURITY.md`) for sensitive security or conduct matters.

## Contributors and AI Parity

1. **No special trust:** Agent-authored and human-authored pull requests face the exact same deterministic checks (`bun test`, `bun run typecheck`, `open-gate`, workflow security scans) and human maintainer review.
2. **Mandatory authorship disclosure:** Any pull request substantially authored or assisted by an AI coding agent must disclose that assistance in the pull request description or commit trailer so reviewers can scrutinize logic, security boundaries, and citations closely.

## Semantic Versioning (SemVer) Policy

All `opensquash` packages and tools follow [Semantic Versioning 2.0.0](https://semver.org/):

- **Patch (`x.y.z` -> `x.y.(z+1)`):** Bug fixes, security patches, dependency updates, and documentation corrections.
- **Minor (`x.y.z` -> `x.(y+1).0`):** Backward-compatible features, new optional CLI flags, and additive schema fields.
- **Major (`x.y.z` -> `(x+1).0.0`):** Breaking changes to CLI flags, exit code contracts, MCP tool schemas, or public TypeScript APIs (accompanied by migration notes in `CHANGELOG.md`).

## Deprecation Policy

Deprecated CLI flags, MCP fields, or workflows are announced in `CHANGELOG.md` and emit clear warnings with migration guidance at least one minor release before removal in a subsequent major release, unless an urgent security defect requires immediate removal.

## Code of Conduct

Participation in all `opensquash` spaces is governed by the [Code of Conduct](./CODE_OF_CONDUCT.md).
