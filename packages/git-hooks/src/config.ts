import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Formatter {
  /** Regex on the repo-relative path. */
  readonly pattern: string;
  /** Command and arguments; the files are appended. */
  readonly command: readonly string[];
}

export interface Gate {
  readonly name: string;
  /** A shell command run at the repo root. */
  readonly command: string;
  /**
   * A command whose run on the same tree also answers this gate (`recordGates`): the full suite
   * (`yarn test`) for the changed-only one (`yarn test:changed`), since it runs every test the
   * changed-only gate would pick.
   */
  readonly coveredBy?: string;
}

export interface HookConfig {
  readonly format: readonly Formatter[];
  readonly gates: readonly Gate[];
  readonly timeoutSeconds: number;
  /** Fail the commit when a gate fails. Off by default: red work is committed and reported. */
  readonly block: boolean;
  /** Regexes for staged paths that do not need the gates (docs). */
  readonly skip: readonly string[];
  /**
   * Branches that change only by merged PR: `pre-push` refuses a push to any of them. `["main"]` by
   * default in every repo; an explicit `[]` in `vibes-hooks.json` opts out.
   */
  readonly protectedBranches: readonly string[];
  /**
   * The commit-msg hook: `true` (the default) is the built-in Conventional Commits check
   * (blocking; the one parser `@heygrady/publish` versions with, ADR 0003),
   * `{ "command": "yarn commitlint --edit" }` runs the repo's own linter on the message file,
   * `false` installs no commit-msg hook. The built-in check also allows only the repo's scopes
   * (workspace folders, skills, changesets and the repo-wide ones); `{ "scopes": { "extra":
   * ["brand"] } }` adds some and `{ "scopes": false }` turns the scope check off.
   */
  readonly commitMsg:
    | false
    | true
    | { readonly command: string }
    | { readonly scopes?: false | { readonly extra?: readonly string[] } };
}

/** The default branch is protected in every repo, `prs` or not (feature-branch ceremony is the baseline). */
export const DEFAULT_PROTECTED: readonly string[] = ["main"];

const JS_LIKE = String.raw`\.(c|m)?[jt]sx?$|\.jsonc?$|\.css$`;

function scripts(root: string): Record<string, string> {
  const path = join(root, "package.json");
  if (!existsSync(path)) return {};
  return (
    (JSON.parse(readFileSync(path, "utf8")) as { scripts?: Record<string, string> }).scripts ?? {}
  );
}

/** Defaults from the repo's toolchain, overridden by `vibes-hooks.json` at the root. */
export function loadConfig(root: string): HookConfig {
  const s = scripts(root);
  const format: Formatter[] = [];
  if (existsSync(join(root, "vite.config.ts")))
    format.push({
      pattern: JS_LIKE,
      command: ["yarn", "vp", "fmt", "--no-error-on-unmatched-pattern"],
    });
  const pyproject = join(root, "pyproject.toml");
  if (existsSync(pyproject) && readFileSync(pyproject, "utf8").includes("ruff"))
    format.push({
      pattern: String.raw`\.py$`,
      command: ["uv", "run", "-q", "ruff", "format", "-q"],
    });
  const gates: Gate[] = [];
  if (s.check) gates.push({ name: "check", command: "yarn check" });
  // `test` is the fast tier by contract (toolchain skill, commands); the slow tier is `test:slow`.
  // `test:changed` is that tier cut to the tests the uncommitted work reaches (vitest's
  // `--changed`, test-impacted for Python; a change they cannot scope runs them all): the hook
  // runs it when the repo has it. The whole suite runs in the ceremony's gate.
  if (s["test:changed"])
    gates.push({ name: "test", command: "yarn test:changed", coveredBy: "yarn test" });
  else if (s.test) gates.push({ name: "test", command: "yarn test" });
  const defaults: HookConfig = {
    format,
    gates,
    timeoutSeconds: 60,
    block: false,
    skip: [String.raw`\.md$`, String.raw`^\.devnotes/`],
    protectedBranches: DEFAULT_PROTECTED,
    commitMsg: true,
  };
  const path = join(root, "vibes-hooks.json");
  if (!existsSync(path)) return defaults;
  return { ...defaults, ...(JSON.parse(readFileSync(path, "utf8")) as Partial<HookConfig>) };
}
