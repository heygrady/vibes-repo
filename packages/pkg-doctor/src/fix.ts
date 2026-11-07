import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkWorkspaces } from "./check.ts";
import type { Finding } from "./finding.ts";
import { dropMembers, registerPython } from "./register.ts";
import { moveStrayTests } from "./tests-layout.ts";
import type { PackageJson } from "./rules/index.ts";
import { findWorkspaceDirs, readText } from "./workspaces.ts";

/** Apply every fixable finding; return what was fixed, plus any part a fix had to leave (not fixable). */
export function fixWorkspaces(root: string, only: readonly string[] = []): Finding[] {
  const fixable = checkWorkspaces(root, only).filter((f) => f.fixable);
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
