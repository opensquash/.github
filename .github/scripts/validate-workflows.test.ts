import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..");
const WORKFLOWS_DIR = join(ROOT, ".github", "workflows");

const SHA40_ACTION_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*@[0-9a-f]{40}$/;
const ZERO_SHA40 = "0".repeat(40);
const PYTHON_CMD_RE = /(^|[\s;&|(])(python3?|pip3?|pipx|virtualenv)(\s|$)/m;
const BUN_PUBLISH_RE = /(^|[\s;&|(])bun\s+publish(\s|$)/m;
const FORBIDDEN_SIGN_RUN_RE = /(^|[\s;&|(])(bun|bunx|npx|pnpm|yarn|node)(\s|$)|scripts\//m;
const TEMPLATE_INJECT_RE = /\$\{\{\s*(?:inputs\.|github\.event\.|github\.head_ref|github\.ref_name)/;
const PSEUDO_TERNARY_TRAP_RE = /&&\s*(?:\(\s*)?(?:''|""|false|null|0(?:\.0+)?)(?:\s*\))?\s*\|\|/i;
const GHA_EXPR_BLOCK_RE = /\$\{\{([\s\S]*?)\}\}/g;

interface WorkflowStep {
  name?: string;
  if?: string;
  uses?: string;
  with?: Record<string, unknown>;
  run?: string;
}

interface WorkflowJob {
  if?: string;
  needs?: string | string[];
  uses?: string;
  "runs-on"?: unknown;
  permissions?: Record<string, string> | string;
  steps?: WorkflowStep[];
}

interface WorkflowDoc {
  on?: Record<string, unknown>;
  permissions?: Record<string, string> | string;
  jobs?: Record<string, WorkflowJob>;
}

function stripShellComments(script: string): string {
  return script
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

function collectYamlStrings(value: unknown, path: string, out: Array<{ path: string; text: string }>): void {
  if (typeof value === "string") {
    out.push({ path, text: value });
    return;
  }
  if (Array.isArray(value)) {
    for (const [i, item] of value.entries()) {
      collectYamlStrings(item, `${path}[${i}]`, out);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      collectYamlStrings(v, path ? `${path}.${k}` : k, out);
    }
  }
}

export function validateWorkflowText(fileName: string, yamlText: string): string[] {
  const errors: string[] = [];
  let doc: WorkflowDoc;
  try {
    doc = Bun.YAML.parse(yamlText) as WorkflowDoc;
  } catch (err) {
    return [`${fileName}: invalid YAML: ${(err as Error).message}`];
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return [`${fileName}: root must be a YAML mapping`];
  }

  const allStrings: Array<{ path: string; text: string }> = [];
  collectYamlStrings(doc, "", allStrings);
  for (const { path, text } of allStrings) {
    for (const match of text.matchAll(GHA_EXPR_BLOCK_RE)) {
      if (PSEUDO_TERNARY_TRAP_RE.test(match[1] ?? "")) {
        errors.push(
          `${fileName} (${path || "root"}): pseudo-ternary trap (falsy literal between && and ||) in '${match[0]}'`,
        );
      }
    }
  }

  // 1. Top-level permissions: contents: read only
  if (!doc.permissions || typeof doc.permissions !== "object" || Array.isArray(doc.permissions)) {
    errors.push(`${fileName}: top-level permissions must be a mapping with contents: read`);
  } else {
    if (doc.permissions.contents !== "read") {
      errors.push(`${fileName}: top-level permissions.contents must be 'read'`);
    }
    for (const [scope, level] of Object.entries(doc.permissions)) {
      if (level === "write") {
        errors.push(`${fileName}: top-level permissions.${scope} must not be 'write'`);
      }
    }
  }

  const jobs = doc.jobs ?? {};
  if (typeof jobs !== "object" || Object.keys(jobs).length === 0) {
    errors.push(`${fileName}: missing jobs`);
    return errors;
  }

  for (const [jobId, job] of Object.entries(jobs)) {
    if (typeof job.if === "string" && !job.if.includes("${{") && PSEUDO_TERNARY_TRAP_RE.test(job.if)) {
      errors.push(`${fileName} jobs.${jobId}.if: pseudo-ternary trap (falsy literal between && and ||) in '${job.if}'`);
    }
    if (job.uses) {
      const ref = job.uses.trim();
      const sha = ref.slice(ref.lastIndexOf("@") + 1);
      if (!SHA40_ACTION_RE.test(ref) || sha === ZERO_SHA40) {
        errors.push(`${fileName} jobs.${jobId}: unpinned job uses '${job.uses}'`);
      }
      continue;
    }

    if (job["runs-on"] !== "ubuntu-latest") {
      errors.push(`${fileName} jobs.${jobId}: runs-on must be 'ubuntu-latest' (got ${JSON.stringify(job["runs-on"])})`);
    }

    const steps = job.steps ?? [];
    if (!steps[0]?.uses?.startsWith("step-security/harden-runner@")) {
      errors.push(`${fileName} jobs.${jobId}: step 0 must be step-security/harden-runner`);
    }

    for (const [idx, step] of steps.entries()) {
      const label = step.name ?? `step[${idx}]`;
      if (typeof step.if === "string" && !step.if.includes("${{") && PSEUDO_TERNARY_TRAP_RE.test(step.if)) {
        errors.push(
          `${fileName} jobs.${jobId} (${label}) if: pseudo-ternary trap (falsy literal between && and ||) in '${step.if}'`,
        );
      }
      if (step.uses) {
        const ref = step.uses.trim();
        const sha = ref.slice(ref.lastIndexOf("@") + 1);
        if (!ref.startsWith("./") && (!SHA40_ACTION_RE.test(ref) || sha === ZERO_SHA40)) {
          errors.push(`${fileName} jobs.${jobId} (${label}): unpinned uses '${step.uses}'`);
        }
        if (ref.startsWith("actions/checkout@") && step.with?.["persist-credentials"] !== false) {
          errors.push(`${fileName} jobs.${jobId} (${label}): checkout must set persist-credentials: false`);
        }
        if (ref.startsWith("actions/setup-python@") || ref.startsWith("astral-sh/setup-uv@")) {
          errors.push(`${fileName} jobs.${jobId} (${label}): Python setup forbidden`);
        }
        if (/gh-aw|claude-code-action|codex-action/i.test(ref)) {
          errors.push(`${fileName} jobs.${jobId} (${label}): LLM/gh-aw action forbidden in public CI`);
        }
      }
      if (typeof step.run === "string") {
        const code = stripShellComments(step.run);
        if (PYTHON_CMD_RE.test(code)) {
          errors.push(`${fileName} jobs.${jobId} (${label}): Python invocation forbidden`);
        }
        if (BUN_PUBLISH_RE.test(code)) {
          errors.push(`${fileName} jobs.${jobId} (${label}): bun publish forbidden (use npm publish --provenance)`);
        }
        if (TEMPLATE_INJECT_RE.test(step.run)) {
          errors.push(`${fileName} jobs.${jobId} (${label}): direct GitHub expression in run: (use env:)`);
        }
      }
    }
  }

  return errors;
}

export function validateReusableRelease(yamlText: string): string[] {
  const errors = validateWorkflowText("reusable-release.yml", yamlText);
  let doc: WorkflowDoc;
  try {
    doc = Bun.YAML.parse(yamlText) as WorkflowDoc;
  } catch {
    return errors;
  }

  // Contracted inputs check (PROJECT.md Interface Contracts #4)
  const wfCall = doc.on?.workflow_call as { inputs?: Record<string, unknown> } | undefined;
  const requiredInputs = [
    "tag",
    "entrypoint",
    "binary-name",
    "targets",
    "pack-npm",
    "publish-npm",
    "push-oci",
    "oci-image",
    "dockerfile-path",
  ];
  for (const key of requiredInputs) {
    if (!wfCall?.inputs || !(key in wfCall.inputs)) {
      errors.push(`reusable-release.yml: missing contracted workflow_call input '${key}'`);
    }
  }

  // ADR-0051 build job
  const build = doc.jobs?.build;
  if (!build) {
    errors.push("reusable-release.yml: missing jobs.build");
  } else {
    const perms = typeof build.permissions === "object" ? build.permissions : {};
    if (perms.contents !== "read" || Object.keys(perms).length !== 1) {
      errors.push("reusable-release.yml: jobs.build.permissions must be { contents: read } only");
    }
    const setupBun = (build.steps ?? []).find((s) => s.uses?.startsWith("oven-sh/setup-bun@"));
    if (!setupBun || setupBun.with?.["no-cache"] !== true) {
      errors.push("reusable-release.yml: jobs.build setup-bun must set no-cache: true");
    }
    const sbom = (build.steps ?? []).find((s) => s.uses?.startsWith("anchore/sbom-action@"));
    if (!sbom || sbom.with?.["upload-artifact"] !== "false" || sbom.with?.["upload-release-assets"] !== "false") {
      errors.push("reusable-release.yml: sbom-action must set upload-artifact: 'false' and upload-release-assets: 'false'");
    }
    if (!(build.steps ?? []).some((s) => s.uses?.startsWith("actions/upload-artifact@"))) {
      errors.push("reusable-release.yml: jobs.build must upload artifacts via actions/upload-artifact");
    }
  }

  // ADR-0051 sign-and-release job
  const sign = doc.jobs?.["sign-and-release"];
  if (!sign) {
    errors.push("reusable-release.yml: missing jobs.sign-and-release");
  } else {
    const needs = [sign.needs ?? []].flat();
    if (!needs.includes("build")) {
      errors.push("reusable-release.yml: jobs.sign-and-release must need build");
    }
    const perms = typeof sign.permissions === "object" ? sign.permissions : {};
    if (perms.contents !== "write" || perms["id-token"] !== "write" || perms.attestations !== "write") {
      errors.push("reusable-release.yml: jobs.sign-and-release needs contents/id-token/attestations write");
    }
    const steps = sign.steps ?? [];
    const harden = steps[0];
    if (!harden?.uses?.startsWith("step-security/harden-runner@") || harden.with?.["egress-policy"] !== "block") {
      errors.push("reusable-release.yml: jobs.sign-and-release step 0 must be harden-runner with egress-policy: block");
    }
    if (!steps.some((s) => s.uses?.startsWith("actions/download-artifact@"))) {
      errors.push("reusable-release.yml: jobs.sign-and-release must use actions/download-artifact");
    }
    if (!steps.some((s) => s.uses?.startsWith("actions/attest-build-provenance@"))) {
      errors.push("reusable-release.yml: jobs.sign-and-release must attest SLSA build provenance");
    }
    if (!steps.some((s) => s.uses?.startsWith("softprops/action-gh-release@"))) {
      errors.push("reusable-release.yml: jobs.sign-and-release must publish via softprops/action-gh-release");
    }
    for (const s of steps) {
      if (s.uses?.startsWith("actions/checkout@")) {
        errors.push("reusable-release.yml: jobs.sign-and-release must NOT checkout repo");
      }
      if (s.uses?.startsWith("oven-sh/setup-bun@")) {
        errors.push("reusable-release.yml: jobs.sign-and-release must NOT setup Bun");
      }
      if (s.uses?.startsWith("actions/setup-node@") && s.with?.["package-manager-cache"] !== false) {
        errors.push("reusable-release.yml: jobs.sign-and-release setup-node must set package-manager-cache: false");
      }
      if (s.run) {
        const code = stripShellComments(s.run);
        if (FORBIDDEN_SIGN_RUN_RE.test(code)) {
          errors.push(`reusable-release.yml: jobs.sign-and-release must NOT run repo/bun/node commands (${s.name ?? "run"})`);
        }
        if (/(^|[\s;&|(])npm\s+(?!publish\b)/m.test(code)) {
          errors.push(`reusable-release.yml: only 'npm publish --provenance --ignore-scripts' allowed in sign-and-release`);
        }
        if (/\bnpm\s+publish\b/.test(code) && (!code.includes("--provenance") || !code.includes("--ignore-scripts"))) {
          errors.push("reusable-release.yml: npm publish must include --provenance and --ignore-scripts");
        }
      }
    }
  }

  return errors;
}

type GhaToken =
  | { kind: "lparen" | "rparen" | "and" | "or" | "eq" | "neq" | "not" | "null" }
  | { kind: "str"; value: string }
  | { kind: "num"; value: number }
  | { kind: "bool"; value: boolean }
  | { kind: "ident"; value: string };

type GhaAst =
  | { type: "lit"; value: string | number | boolean | null }
  | { type: "path"; parts: string[] }
  | { type: "not"; arg: GhaAst }
  | { type: "bin"; op: "==" | "!=" | "&&" | "||"; left: GhaAst; right: GhaAst };

function tokenizeGhaExpr(src: string): GhaToken[] {
  const tokens: GhaToken[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen" });
      i++;
      continue;
    }
    if (src.startsWith("&&", i)) {
      tokens.push({ kind: "and" });
      i += 2;
      continue;
    }
    if (src.startsWith("||", i)) {
      tokens.push({ kind: "or" });
      i += 2;
      continue;
    }
    if (src.startsWith("==", i)) {
      tokens.push({ kind: "eq" });
      i += 2;
      continue;
    }
    if (src.startsWith("!=", i)) {
      tokens.push({ kind: "neq" });
      i += 2;
      continue;
    }
    if (ch === "!") {
      tokens.push({ kind: "not" });
      i++;
      continue;
    }
    if (ch === "'") {
      i++;
      let value = "";
      let closed = false;
      while (i < src.length) {
        if (src[i] === "'") {
          if (src[i + 1] === "'") {
            value += "'";
            i += 2;
          } else {
            i++;
            closed = true;
            break;
          }
        } else {
          value += src[i++];
        }
      }
      if (!closed) throw new Error(`Unterminated GHA string in: ${src}`);
      tokens.push({ kind: "str", value });
      continue;
    }
    const numMatch = /^-?\d+(?:\.\d+)?/.exec(src.slice(i));
    if (numMatch) {
      tokens.push({ kind: "num", value: Number(numMatch[0]) });
      i += numMatch[0].length;
      continue;
    }
    const identMatch = /^[A-Za-z_][A-Za-z0-9_.-]*/.exec(src.slice(i));
    if (identMatch) {
      const raw = identMatch[0];
      const lower = raw.toLowerCase();
      if (lower === "true") tokens.push({ kind: "bool", value: true });
      else if (lower === "false") tokens.push({ kind: "bool", value: false });
      else if (lower === "null") tokens.push({ kind: "null" });
      else tokens.push({ kind: "ident", value: raw });
      i += raw.length;
      continue;
    }
    throw new Error(`Unexpected token in GHA expression near '${src.slice(i)}'`);
  }
  return tokens;
}

function isGhaTruthy(v: unknown): boolean {
  return !(
    v === false ||
    v === "" ||
    v === 0 ||
    v === null ||
    v === undefined ||
    (typeof v === "number" && Number.isNaN(v))
  );
}

function ghaEquals(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

function evaluateGhaExpression(expr: string, context: Record<string, unknown>): unknown {
  const inner = expr.trim().replace(/^\$\{\{([\s\S]*)\}\}$/, "$1");
  const tokens = tokenizeGhaExpr(inner);
  let pos = 0;

  const peek = (): GhaToken | undefined => tokens[pos];
  const consume = (): GhaToken => {
    const tok = tokens[pos++];
    if (!tok) throw new Error("Unexpected end of GHA expression");
    return tok;
  };

  function parsePrimary(): GhaAst {
    const tok = consume();
    if (tok.kind === "lparen") {
      const node = parseOr();
      const close = consume();
      if (close.kind !== "rparen") throw new Error("Expected ')' in GHA expression");
      return node;
    }
    if (tok.kind === "str" || tok.kind === "num" || tok.kind === "bool") {
      return { type: "lit", value: tok.value };
    }
    if (tok.kind === "null") {
      return { type: "lit", value: null };
    }
    if (tok.kind === "ident") {
      return { type: "path", parts: tok.value.split(".") };
    }
    throw new Error(`Unexpected token '${tok.kind}' in GHA primary`);
  }

  function parseUnary(): GhaAst {
    if (peek()?.kind === "not") {
      pos++;
      return { type: "not", arg: parseUnary() };
    }
    return parsePrimary();
  }

  function parseEquality(): GhaAst {
    let left = parseUnary();
    while (peek()?.kind === "eq" || peek()?.kind === "neq") {
      const op = consume().kind === "eq" ? "==" : "!=";
      left = { type: "bin", op, left, right: parseUnary() };
    }
    return left;
  }

  function parseAnd(): GhaAst {
    let left = parseEquality();
    while (peek()?.kind === "and") {
      pos++;
      left = { type: "bin", op: "&&", left, right: parseEquality() };
    }
    return left;
  }

  function parseOr(): GhaAst {
    let left = parseAnd();
    while (peek()?.kind === "or") {
      pos++;
      left = { type: "bin", op: "||", left, right: parseAnd() };
    }
    return left;
  }

  const ast = parseOr();
  if (pos !== tokens.length) {
    throw new Error(`Trailing tokens in GHA expression near '${JSON.stringify(tokens[pos])}'`);
  }

  function evalNode(node: GhaAst): unknown {
    if (node.type === "lit") return node.value;
    if (node.type === "path") {
      let cur: unknown = context;
      for (const part of node.parts) {
        if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) {
          cur = (cur as Record<string, unknown>)[part];
        } else {
          return undefined;
        }
      }
      return cur;
    }
    if (node.type === "not") return !isGhaTruthy(evalNode(node.arg));
    const l = evalNode(node.left);
    if (node.op === "&&") return isGhaTruthy(l) ? evalNode(node.right) : l;
    if (node.op === "||") return isGhaTruthy(l) ? l : evalNode(node.right);
    const r = evalNode(node.right);
    return node.op === "==" ? ghaEquals(l, r) : !ghaEquals(l, r);
  }

  return evalNode(ast);
}

describe("opensquash/.github workflow & hygiene validation", () => {
  test("every workflow parses cleanly, pins 40-char SHAs, uses ubuntu-latest, and bans Python/gh-aw", () => {
    const files = readdirSync(WORKFLOWS_DIR).filter((f) => /\.ya?ml$/i.test(f)).sort();
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of files) {
      const raw = readFileSync(join(WORKFLOWS_DIR, f), "utf8");
      expect(validateWorkflowText(f, raw)).toEqual([]);
    }
  });

  test("reusable workflows declare contracted workflow_call inputs", () => {
    const expectedInputs: Record<string, string[]> = {
      "reusable-bun-ci.yml": [
        "bun-version",
        "working-directory",
        "install",
        "typecheck-command",
        "test-command",
        "llms-check-command",
        "gate-command",
      ],
      "reusable-security.yml": [
        "dockerfile-path",
        "run-bun-audit",
        "run-codeql",
        "run-scorecard",
        "kev-enforce",
      ],
      "reusable-release-please.yml": ["release-type", "config-file", "manifest-file"],
    };

    for (const [file, required] of Object.entries(expectedInputs)) {
      const doc = Bun.YAML.parse(readFileSync(join(WORKFLOWS_DIR, file), "utf8")) as WorkflowDoc;
      const wfCall = doc.on?.workflow_call as { inputs?: Record<string, unknown> } | undefined;
      expect(wfCall?.inputs).toBeDefined();
      for (const key of required) {
        expect(key in (wfCall?.inputs ?? {})).toBe(true);
      }
    }
  });

  test("ci.yml runs zizmor-action with contents:read compatible flags", () => {
    const ci = Bun.YAML.parse(readFileSync(join(WORKFLOWS_DIR, "ci.yml"), "utf8")) as WorkflowDoc;
    const validateJob = ci.jobs?.validate;
    expect(validateJob).toBeDefined();
    const zizmor = (validateJob?.steps ?? []).find((s) => s.uses?.startsWith("zizmorcore/zizmor-action@"));
    expect(zizmor).toBeDefined();
    expect(zizmor?.with?.["advanced-security"]).toBe("false");
    expect(zizmor?.with?.annotations).toBe("true");
  });

  test("reusable-release.yml enforces strict ADR-0051 split", () => {
    const raw = readFileSync(join(WORKFLOWS_DIR, "reusable-release.yml"), "utf8");
    expect(validateReusableRelease(raw)).toEqual([]);
  });

  test("known-bad controls: unpinned SHA, build write scope, sign-and-release checkout/bun, Python, self-hosted, and bun publish are rejected", () => {
    const raw = readFileSync(join(WORKFLOWS_DIR, "reusable-release.yml"), "utf8");
    expect(
      validateReusableRelease(raw.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@v4")).some((e) =>
        e.includes("unpinned uses"),
      ),
    ).toBe(true);
    expect(
      validateReusableRelease(
        raw.replace("contents: read\n    env:", "contents: read\n      id-token: write\n    env:"),
      ).some((e) => e.includes("jobs.build.permissions")),
    ).toBe(true);
    expect(
      validateReusableRelease(
        raw.replace(
          "      - name: Verify SHA-256 checksums",
          "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n      - name: Verify SHA-256 checksums",
        ),
      ).some((e) => e.includes("must NOT checkout")),
    ).toBe(true);
    expect(
      validateWorkflowText(
        "bad.yml",
        raw.replace("runs-on: ubuntu-latest", "runs-on: self-hosted"),
      ).some((e) => e.includes("ubuntu-latest")),
    ).toBe(true);
    expect(
      validateWorkflowText(
        "bad-py.yml",
        "permissions:\n  contents: read\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: step-security/harden-runner@a0aec960f8e7f7f2a0335a089fb53d28a4bedeab\n      - run: pip install zizmor\n",
      ).some((e) => e.includes("Python invocation forbidden")),
    ).toBe(true);
    expect(
      validateWorkflowText(
        "bad-pub.yml",
        "permissions:\n  contents: read\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: step-security/harden-runner@a0aec960f8e7f7f2a0335a089fb53d28a4bedeab\n      - run: bun publish --access public\n",
      ).some((e) => e.includes("bun publish forbidden")),
    ).toBe(true);
  });

  test("org community health files, templates, dependabot, and profile/README.md meet contracts", () => {
    const requiredFiles = [
      "profile/README.md",
      "SECURITY.md",
      "CONTRIBUTING.md",
      "CODE_OF_CONDUCT.md",
      "GOVERNANCE.md",
      "SUPPORT.md",
      "README.md",
      "AGENTS.md",
      "LICENSE",
      "llms.txt",
      ".github/PULL_REQUEST_TEMPLATE.md",
      ".github/dependabot.yml",
      ".github/ISSUE_TEMPLATE/config.yml",
      ".github/ISSUE_TEMPLATE/bug.yml",
      ".github/ISSUE_TEMPLATE/feature-request.yml",
    ];
    for (const rel of requiredFiles) {
      expect(existsSync(join(ROOT, rel))).toBe(true);
    }

    const issueConfig = Bun.YAML.parse(
      readFileSync(join(ROOT, ".github/ISSUE_TEMPLATE/config.yml"), "utf8"),
    ) as { blank_issues_enabled?: boolean };
    expect(issueConfig.blank_issues_enabled).toBe(false);

    for (const form of ["bug.yml", "feature-request.yml"]) {
      const parsed = Bun.YAML.parse(readFileSync(join(ROOT, ".github/ISSUE_TEMPLATE", form), "utf8")) as {
        name?: string;
      };
      expect(typeof parsed.name).toBe("string");
    }

    const dependabot = Bun.YAML.parse(readFileSync(join(ROOT, ".github/dependabot.yml"), "utf8")) as {
      updates?: Array<{ "package-ecosystem"?: string; cooldown?: { "default-days"?: number } }>;
    };
    const ghaUpdate = dependabot.updates?.find((u) => u["package-ecosystem"] === "github-actions");
    expect(ghaUpdate?.cooldown?.["default-days"]).toBe(7);

    const profile = readFileSync(join(ROOT, "profile/README.md"), "utf8");
    expect(profile).toContain("https://squash.tools/work");
    expect(profile).toContain("assistant-gm");
    expect(profile).toContain("agm");
    const legacyPilotSlugRe = /[f]antasy[\s_.-]*[e]ngine/i;
    expect(profile).not.toMatch(legacyPilotSlugRe);
    expect(profile).not.toContain("index.html");
  });

  test("AI surface & shim hygiene: AGENTS.md <=120 lines, valid llms.txt, and zero prohibited shim directories", () => {
    const agentsPath = join(ROOT, "AGENTS.md");
    const lines = readFileSync(agentsPath, "utf8").replace(/\r?\n$/, "").split("\n").length;
    expect(lines).toBeLessThanOrEqual(120);

    const banned = ["CLAUDE.md", ".claude", ".jules", ".gemini-kit", ".agents/plugins", ".agents/rules"];
    for (const rel of banned) {
      expect(existsSync(join(ROOT, rel))).toBe(false);
    }

    const llms = readFileSync(join(ROOT, "llms.txt"), "utf8").trimEnd().split(/\r?\n/);
    expect(llms[0]).toBe("# opensquash/.github");
    expect(llms).toContain("## Index");
    const indexed: string[] = [];
    for (const line of llms) {
      const m = /^- \[([^\]]+)\]\(([^)]+)\): .+$/.exec(line);
      if (!m) continue;
      expect(m[1]).toBe(m[2]);
      expect(existsSync(join(ROOT, m[2]!))).toBe(true);
      indexed.push(m[2]!);
    }
    const sorted = [...indexed].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(indexed).toEqual(sorted);
  });

  test("rejects && '' ||, && \"\" ||, && false ||, and && 0 || pseudo-ternary traps in workflows", () => {
    const makeWf = (exprLine: string) =>
      [
        "permissions:",
        "  contents: read",
        "jobs:",
        "  t:",
        "    runs-on: ubuntu-latest",
        "    steps:",
        "      - uses: step-security/harden-runner@a0aec960f8e7f7f2a0335a089fb53d28a4bedeab",
        "      - uses: googleapis/release-please-action@45996ed1f6d02564a971a2fa1b5860e934307cf7",
        "        with:",
        `          ${exprLine}`,
      ].join("\n");

    for (const trap of [
      "val: ${{ inputs.flag && '' || inputs.fallback }}",
      'val: ${{ inputs.flag && "" || inputs.fallback }}',
      "val: ${{ inputs.flag && false || inputs.fallback }}",
      "val: ${{ inputs.flag && 0 || inputs.fallback }}",
    ]) {
      const errs = validateWorkflowText("trap.yml", makeWf(trap));
      expect(errs.some((e) => e.includes("pseudo-ternary trap"))).toBe(true);
    }

    const bareIfTrap = [
      "permissions:",
      "  contents: read",
      "jobs:",
      "  t:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: step-security/harden-runner@a0aec960f8e7f7f2a0335a089fb53d28a4bedeab",
      "      - if: inputs.flag && false || inputs.fallback",
      "        run: echo ok",
    ].join("\n");
    expect(validateWorkflowText("if-trap.yml", bareIfTrap).some((e) => e.includes("pseudo-ternary trap"))).toBe(true);

    const safeExpr = makeWf("val: ${{ inputs.flag && 'true' || 'false' }}");
    expect(validateWorkflowText("safe.yml", safeExpr)).toEqual([]);

    const safeBashRun = [
      "permissions:",
      "  contents: read",
      "jobs:",
      "  t:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: step-security/harden-runner@a0aec960f8e7f7f2a0335a089fb53d28a4bedeab",
      "      - run: true && false || echo fallback",
    ].join("\n");
    expect(validateWorkflowText("safe-bash.yml", safeBashRun)).toEqual([]);
  });

  test("reusable-release-please.yml disables release-type in manifest mode and preserves it in single-package mode", () => {
    const raw = readFileSync(join(WORKFLOWS_DIR, "reusable-release-please.yml"), "utf8");
    const doc = Bun.YAML.parse(raw) as WorkflowDoc;
    const wfInputs = (
      doc.on?.workflow_call as { inputs?: Record<string, { default?: string }> } | undefined
    )?.inputs;
    expect(wfInputs).toBeDefined();

    const defaults = {
      "release-type": String(wfInputs?.["release-type"]?.default ?? ""),
      "config-file": String(wfInputs?.["config-file"]?.default ?? ""),
      "manifest-file": String(wfInputs?.["manifest-file"]?.default ?? ""),
    };
    expect(defaults).toEqual({
      "release-type": "node",
      "config-file": "",
      "manifest-file": "",
    });

    const rpStep = (doc.jobs?.["release-please"]?.steps ?? []).find((s) =>
      s.uses?.startsWith("googleapis/release-please-action@"),
    );
    expect(rpStep).toBeDefined();
    const releaseTypeExpr = String(rpStep?.with?.["release-type"] ?? "");
    expect(releaseTypeExpr).toMatch(/^\$\{\{[\s\S]+\}\}$/);

    const evalWith = (overrides: Partial<typeof defaults>) =>
      evaluateGhaExpression(releaseTypeExpr, { inputs: { ...defaults, ...overrides } });

    // Single-package mode
    expect(evalWith({})).toBe("node");
    expect(evalWith({ "release-type": "rust" })).toBe("rust");
    expect(evalWith({ "release-type": "" })).toBe("");

    // Manifest mode (config-file, manifest-file, or both)
    expect(evalWith({ "config-file": "release-please-config.json" })).toBe("");
    expect(evalWith({ "manifest-file": ".release-please-manifest.json" })).toBe("");
    expect(
      evalWith({
        "config-file": "release-please-config.json",
        "manifest-file": ".release-please-manifest.json",
      }),
    ).toBe("");
    expect(
      evalWith({
        "config-file": "release-please-config.json",
        "manifest-file": ".release-please-manifest.json",
        "release-type": "rust",
      }),
    ).toBe("");

    // Regression proof: the old buggy expression leaks "node" in manifest mode
    const oldBuggy = "${{ (inputs.config-file != '' || inputs.manifest-file != '') && '' || inputs.release-type }}";
    expect(
      evaluateGhaExpression(oldBuggy, {
        inputs: {
          ...defaults,
          "config-file": "release-please-config.json",
          "manifest-file": ".release-please-manifest.json",
        },
      }),
    ).toBe("node");
  });
});
