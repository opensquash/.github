# AGENTS.md

Contributor and coding-agent guide for `opensquash/.github`. See [README.md](./README.md) for overview and reusable workflow contracts.

## Commands

Bun only. Do not use `npm`, `npx`, `node`, or `pip`.

```bash
bun test ./.github/scripts/validate-workflows.test.ts
```

No `package.json` or `node_modules` is required; all validation scripts rely solely on Bun built-ins (`Bun.YAML.parse`, `bun:test`, `node:fs`, `node:path`).

## Invariants

- **Verified 40-char SHA pinning:** Every `uses:` in `.github/workflows/*.yml` must pin a real 40-character commit SHA annotated with `# vX.Y.Z` — never `@main`, floating tags, or fabricated hex.
- **GitHub Free `ubuntu-latest` only:** Every workflow job uses `runs-on: ubuntu-latest`, sets top-level `permissions: contents: read`, and sets `persist-credentials: false` on `actions/checkout`.
- **Zero Python and zero `gh-aw`:** Never use `actions/setup-python`, `pip`, `uv`, `python`, `gh-aw`, or `claude-code-action`. Use Rust `zizmorcore/zizmor-action` (`advanced-security: "false"`, `annotations: "true"` where `contents: read` only).
- **ADR-0051 strict release split:** In `reusable-release.yml`, `jobs.build` has `permissions: { contents: read }` and `no-cache: true`; `jobs.sign-and-release` runs zero `actions/checkout`, zero `setup-bun`, and zero `bun` commands; `npm publish --provenance --ignore-scripts` uses `actions/setup-node` (never `bun publish`); OCI builds stay isolated in `publish-oci`.
- **Zero template injection:** Pass `${{ inputs.* }}` and `${{ github.event.* }}` through `env:` instead of interpolating inside `run:`.
- **Clean public surface:** Zero private identifiers, personal emails, tailnet hostnames, `index.html`, or root Cloudflare DNS references. Keep `assistant-gm` / `agm` in `profile/README.md` and link `https://squash.tools/work`.
- **Keep this file <= 120 lines.** Never add `CLAUDE.md`, `.claude/`, `.jules/`, `.agents/plugins/`, or `.agents/rules/`.

## Conventions

- Conventional Commits (`feat`, `fix`, `docs`, `chore`, `test`, `refactor`, `ci`) with DCO 1.1 `Signed-off-by:`.
- Keep `llms.txt` in sync with repository docs.
