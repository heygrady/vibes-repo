import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { type NodeManifest, readNodeManifest } from "../deps/declared.ts";
import type { Finding } from "../finding.ts";
import { sectionText } from "../toml.ts";
import { readText, type WorkspaceDir } from "../workspaces.ts";

/** Internal dependencies that do not use `workspace:*` (manypkg's internal-mismatch). */
export function internalMismatches(pkg: NodeManifest, internal: ReadonlySet<string>): string[] {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  return Object.entries(deps)
    .filter(([name, range]) => internal.has(name) && !range.startsWith("workspace:"))
    .map(([name]) => name);
}

/** The names of the repo's TS workspaces: the ones a sibling depends on as `workspace:*`. */
function internalNames(dirs: readonly WorkspaceDir[]): Set<string> {
  return new Set(dirs.flatMap((d) => (d.hasPackageJson && d.name ? [d.name] : [])));
}

/**
 * How each workspace is a member of the repo: `node-internal-dep`, a TS workspace that depends on
 * a sibling by a range instead of `workspace:*`; `python-virtual`, a uv member that is
 * registered but not importable by name (`[tool.uv] package = false`).
 */
export function checkMembers(root: string, dirs: readonly WorkspaceDir[]): Finding[] {
  const internal = internalNames(dirs);
  return dirs.flatMap((w): Finding[] => {
    if (w.hasPyproject && !w.hasPackageJson) {
      const toml = readText(root, `${w.dir}/pyproject.toml`);
      if (!/^package\s*=\s*false/m.test(sectionText(toml, "tool.uv"))) return [];
      return [
        {
          rule: "python-virtual",
          severity: "warning",
          path: w.dir,
          message:
            "virtual member ([tool.uv] package = false): registered, not importable by name. Fine for scripts; packages get src/ and a backend.",
          fixable: false,
        },
      ];
    }
    // A skills package is content, with no code to depend on anything.
    if (!w.hasPackageJson || w.hasPyproject || w.kind === "skills") return [];
    return internalMismatches(readNodeManifest(root, `${w.dir}/package.json`), internal).map(
      (dep) => ({
        rule: "node-internal-dep",
        severity: "error",
        path: w.dir,
        message: `${dep} is a workspace: depend on it as "workspace:*".`,
        fixable: true,
        key: dep,
      }),
    );
  });
}

/** `node-internal-dep`'s fix: every internal dependency of the workspace at `dir` as `workspace:*`. */
export function fixInternalDeps(root: string, dir: string, dirs: readonly WorkspaceDir[]): void {
  const path = `${dir}/package.json`;
  const pkg = JSON.parse(readText(root, path)) as Record<string, Record<string, string>>;
  const internal = internalNames(dirs);
  for (const deps of [pkg.dependencies, pkg.devDependencies])
    for (const name of Object.keys(deps ?? {}))
      if (deps && internal.has(name)) deps[name] = "workspace:*";
  writeFileSync(join(root, path), `${JSON.stringify(pkg, null, 2)}\n`);
}
