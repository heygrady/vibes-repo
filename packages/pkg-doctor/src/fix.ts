import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkWorkspaces } from "./check.ts";
import type { Finding } from "./finding.ts";
import type { RuleId } from "./layers.ts";
import {
  dropMembers,
  findWorkspaceDirs,
  fixYarnrc,
  readText,
  registerPython,
} from "@heygrady/repo-doctor";
import { moveStrayTests } from "./tests-layout.ts";
import type { PackageJson } from "./rules/index.ts";

const UV_RULES: readonly RuleId[] = ["uv-member", "uv-root-dependency", "uv-source"];

/**
 * Apply every fixable finding (but those `skip` says to leave, and, when `rules` names some, only
 * those rules; `select` narrows further, as the command does to what the check shows); return
 * what was fixed, plus any part a fix had to leave (not fixable). uv registration is one fix,
 * so naming any `uv-*` rule selects all three.
 */
export function fixWorkspaces(
  root: string,
  only: readonly string[] = [],
  skip: (finding: Finding) => boolean = () => false,
  rules: readonly string[] = [],
  select: (finding: Finding) => boolean = () => true,
): Finding[] {
  const uvWanted = rules.some((r) => (UV_RULES as readonly string[]).includes(r));
  const wanted = (f: Finding): boolean =>
    rules.length === 0 || rules.includes(f.rule) || (uvWanted && UV_RULES.includes(f.rule));
  // uv registration is one fix (member, root dependency, source together): any part off stops it.
  const uvOff = (f: Finding): boolean =>
    f.rule.startsWith("uv-") && UV_RULES.some((rule) => skip({ ...f, rule }));
  const fixable = checkWorkspaces(root, only, { locks: false }).filter(
    (f) => f.fixable && wanted(f) && select(f) && !skip(f) && !uvOff(f),
  );
  const dirs = new Map(findWorkspaceDirs(root).map((d) => [d.dir, d]));
  const stale: string[] = [];
  const left: Finding[] = [];
  for (const f of fixable) {
    const w = dirs.get(f.path);
    if (f.rule.startsWith("uv-")) {
      if (!existsSync(join(root, f.path, "pyproject.toml"))) stale.push(f.path);
      else if (w?.name) registerPython(root, f.path, w.name);
    } else if (f.rule === "node-esm" || f.rule === "node-internal-dep")
      fixPackageJson(root, f.path);
    else if (f.rule === "yarn-github-scope") fixYarnrc(root);
    else if (f.rule === "tests-layout")
      for (const why of moveStrayTests(
        root,
        f.path,
        existsSync(join(root, f.path, "pyproject.toml")),
      ))
        left.push({ ...f, message: `left in place: ${why}`, fixable: false });
  }
  dropMembers(root, stale);
  return [...fixable, ...left];
}

function fixPackageJson(root: string, dir: string): void {
  const path = `${dir}/package.json`;
  const pkg = JSON.parse(readText(root, path)) as PackageJson & Record<string, unknown>;
  const internal = new Set(
    findWorkspaceDirs(root).flatMap((d) => (d.hasPackageJson && d.name ? [d.name] : [])),
  );
  pkg.type = "module";
  for (const deps of [pkg.dependencies, pkg.devDependencies])
    for (const name of Object.keys(deps ?? {}))
      if (deps && internal.has(name)) deps[name] = "workspace:*";
  writeFileSync(join(root, path), `${JSON.stringify(pkg, null, 2)}\n`);
}
