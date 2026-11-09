import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Violation } from "../violation.ts";

/** The root tiers that have no root runner: they fan out to the packages that declare them. */
const FANOUT_SCRIPTS = ["test:slow", "test:e2e"] as const;

/** A test runner run directly, where a fan-out belongs (`pytest -m slow` is Python's fan-out). */
const RUNNER = /\b(?:vp\s+test|vitest|playwright\s+test)\b/;

/** `yarn workspaces foreach ... run <script>`: the scripts a command fans out to. */
const FOREACH_RUN = /\bworkspaces\s+foreach\b[^&|;]*?\brun\s+([\w:.-]+)/g;

function scriptsOf(root: string, path: string): Record<string, string> {
  try {
    const pkg = JSON.parse(readFileSync(join(root, path), "utf8")) as {
      scripts?: Record<string, string>;
    };
    return pkg.scripts ?? {};
  } catch {
    return {};
  }
}

/** A root script's text with every `yarn <root script>` it calls expanded in place. */
function expand(scripts: Record<string, string>, name: string, seen = new Set<string>()): string {
  if (seen.has(name)) return "";
  seen.add(name);
  const text = scripts[name] ?? "";
  return text.replaceAll(/\byarn\s+(?:run\s+)?([\w:.-]+)/g, (call, called: string) =>
    called in scripts ? `${call} (${expand(scripts, called, seen)})` : call,
  );
}

/**
 * The root `test:slow` and `test:e2e` fan out to the packages that declare them (toolchain skill,
 * `references/commands.md`, Root scripts). Two findings:
 *
 * - `root-fanout` error: a `foreach run <script>` whose colon-named script only the root declares.
 *   Yarn's cross-workspace fallback then runs the root's own script in every workspace, and the
 *   fan-out recurses without end.
 * - `root-fanout` warning: the root script runs a test runner itself instead of fanning out.
 */
export function checkRootFanout(root: string, workspaceDirs: readonly string[]): Violation[] {
  if (!existsSync(join(root, "package.json"))) return [];
  const scripts = scriptsOf(root, "package.json");
  const declared = new Set(
    workspaceDirs
      .filter((dir) => existsSync(join(root, dir, "package.json")))
      .flatMap((dir) => Object.keys(scriptsOf(root, `${dir}/package.json`))),
  );
  const out: Violation[] = [];
  for (const name of FANOUT_SCRIPTS) {
    if (!(name in scripts)) continue;
    const text = expand(scripts, name);
    for (const [, target = ""] of text.matchAll(FOREACH_RUN)) {
      if (!target.includes(":") || !(target in scripts) || declared.has(target)) continue;
      out.push({
        rule: "root-fanout",
        severity: "error",
        path: "package.json",
        key: `script ${name} ${target}`,
        message: `\`yarn ${name}\` fans out to \`${target}\`, which no workspace declares: Yarn falls back to the root's own \`${target}\` in every workspace and the fan-out never ends. Drop that part until a package declares the script.`,
      });
    }
    if (RUNNER.test(text))
      out.push({
        rule: "root-fanout",
        severity: "warning",
        path: "package.json",
        key: `script ${name} runner`,
        message: `\`yarn ${name}\` runs a test runner itself. Fan out to the packages that declare \`${name}\` (\`yarn workspaces foreach -A --exclude . run ${name}\`; Python: \`uv run pytest -m slow\`), test-doctor skill.`,
      });
  }
  return out;
}
