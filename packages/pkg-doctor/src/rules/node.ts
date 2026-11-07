import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import { denoNamedTests, hasTestsFolder, strayTests } from "../tests-layout.ts";
import { readText, type WorkspaceDir } from "../workspaces.ts";

export interface PackageJson {
  name?: string;
  type?: string;
  exports?: unknown;
  private?: boolean;
  publishConfig?: unknown;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

/** Internal dependencies that do not use `workspace:*` (manypkg's internal-mismatch). */
export function internalMismatches(pkg: PackageJson, internal: ReadonlySet<string>): string[] {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  return Object.entries(deps)
    .filter(([name, range]) => internal.has(name) && !range.startsWith("workspace:"))
    .map(([name]) => name);
}

/** A TS workspace: ESM, used from source through ./src/index.ts, with tests and a README. */
export function checkNode(root: string, w: WorkspaceDir, internal: ReadonlySet<string>): Finding[] {
  if (!w.hasPackageJson || w.hasPyproject) return [];
  const pkg = JSON.parse(readText(root, `${w.dir}/package.json`)) as PackageJson;
  const out: Finding[] = [];
  const push = (
    rule: string,
    message: string,
    severity: Finding["severity"],
    fixable = false,
  ): void => {
    out.push({ rule, severity, path: w.dir, message, fixable });
  };
  if (!pkg.name) push("node-name", "package.json has no name.", "error");
  if (pkg.type !== "module")
    push("node-esm", 'package.json needs "type": "module".', "error", true);
  const exportsDot =
    typeof pkg.exports === "object" && pkg.exports !== null
      ? (pkg.exports as Record<string, unknown>)["."]
      : pkg.exports;
  const isApp = w.dir.startsWith("apps/");
  // A published library exports its build; the source entry is swapped in for the workspace.
  const published = pkg.private !== true && pkg.publishConfig !== undefined;
  if (!isApp && !published && exportsDot !== "./src/index.ts")
    push("node-exports", 'exports "." should be "./src/index.ts" (used from source).', "warning");
  if (!isApp && !existsSync(join(root, w.dir, "src", "index.ts")))
    push("node-entry", "no src/index.ts entry file.", "warning");
  for (const dep of internalMismatches(pkg, internal))
    out.push({
      rule: "node-internal-dep",
      severity: "error",
      path: w.dir,
      message: `${dep} is a workspace: depend on it as "workspace:*".`,
      fixable: true,
      key: dep,
    });
  const stray = strayTests(root, w.dir, false);
  // Deno's `*_test.ts` beside the code (a Deno member that gained a package.json): report them too.
  const deno = denoNamedTests(root, w.dir);
  if (stray.length + deno.length > 0)
    push(
      "tests-layout",
      `${stray.length + deno.length} test file(s) outside tests/ (e.g. ${stray[0]?.from ?? deno[0]})${
        deno.length > 0 ? `; ${deno.length} Deno-named (*_test.ts), which fix leaves` : ""
      }.`,
      "warning",
      stray.length > 0,
    );
  else if (!hasTestsFolder(root, w.dir)) push("tests", "no tests/ folder.", "warning");
  if (!existsSync(join(root, w.dir, "README.md")))
    push("readme", "no README.md saying what it owns.", "warning");
  if (!existsSync(join(root, w.dir, "docs")))
    push("docs", "no docs/ saying how it works (mirrors src/; test-doctor skill).", "warning");
  return out;
}
