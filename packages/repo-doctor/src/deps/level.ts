import type { Finding } from "../finding.ts";
import { externalSources, normalize, pyDeclared } from "../py-declared.ts";
import { requirementName, stringArray } from "../toml.ts";
import { readText, type WorkspaceDir } from "../workspaces.ts";
import { nodeDeclared, readNodeManifest } from "./declared.ts";
import { excepted, type DependencyException } from "./exceptions.ts";
import { tsImports } from "./ts-imports.ts";

function levelFinding(name: string, users: readonly string[], where: string, fix: string): Finding {
  const who =
    users.length === 0
      ? "no workspace declares it"
      : `only ${users[0]} uses it: move it into ${users[0]}/${fix}`;
  return {
    rule: "dependency-level",
    severity: "warning",
    path: ".",
    key: `level ${name}`,
    fixable: false,
    message: `${name} is a root ${where}, but ${who}. Packages own their deps and sources; the root holds tooling (its dev group: devDependencies, \`[dependency-groups]\`) and members (toolchain dependencies.md).`,
  };
}

/**
 * `dependency-level` for uv: a root `[project].dependencies` entry that is not a member, or a
 * root `[tool.uv.sources]` entry that is not `{ workspace = true }`, used by one member or none.
 * Used by two or more, a root source is the shared line (one place for many members). A source
 * for the root's own dev-group tool (`vibes-test-impacted`, run over the whole workspace) is
 * root tooling, where it belongs.
 */
export function pyLevel(
  root: string,
  dirs: readonly WorkspaceDir[],
  exceptions: readonly DependencyException[],
): Finding[] {
  const toml = readText(root, "pyproject.toml");
  if (!toml) return [];
  const py = dirs.filter((d) => d.hasPyproject && !d.hasPackageJson && d.name);
  const memberNames = new Set(py.map((d) => normalize(d.name ?? "")));
  const declaredBy = py.map((d) => {
    const own = pyDeclared(readText(root, `${d.dir}/pyproject.toml`));
    return { dir: d.dir, all: new Set([...own.runtime, ...own.dev]) };
  });
  const users = (name: string) =>
    declaredBy.filter((d) => d.all.has(normalize(name))).map((d) => d.dir);
  const out: Finding[] = [];
  const seen = new Set<string>();
  const deps = (stringArray(toml, "project", "dependencies")?.items ?? []).map(requirementName);
  const tooling = pyDeclared(toml).dev;
  for (const name of deps) {
    if (memberNames.has(normalize(name))) continue;
    const who = users(name);
    if (who.length > 1 || excepted(exceptions, "dependency-level", name, ".")) continue;
    seen.add(normalize(name));
    out.push(
      levelFinding(name, who, "dependency", "pyproject.toml `dependencies`, then `uv lock`"),
    );
  }
  for (const name of externalSources(toml)) {
    if (seen.has(normalize(name)) || tooling.has(normalize(name))) continue;
    const who = users(name);
    if (who.length > 1 || excepted(exceptions, "dependency-level", name, ".")) continue;
    out.push(
      levelFinding(
        name,
        who,
        "[tool.uv.sources] entry",
        "pyproject.toml `[tool.uv.sources]`, then `uv lock`",
      ),
    );
  }
  return out;
}

/**
 * `dependency-level` for Yarn: a root `dependencies` entry (runtime, not the devDependencies
 * that hold the tooling) that is not a workspace and that one workspace or none declares or imports.
 */
export function tsLevel(
  root: string,
  dirs: readonly WorkspaceDir[],
  exceptions: readonly DependencyException[],
): Finding[] {
  const pkg = readNodeManifest(root, "package.json");
  const names = Object.keys(pkg.dependencies ?? {});
  if (names.length === 0) return [];
  const ts = dirs.filter((d) => d.hasPackageJson);
  const internal = new Set(ts.map((d) => d.name));
  const usage = ts.map((d) => ({
    dir: d.dir,
    declared: nodeDeclared(readNodeManifest(root, `${d.dir}/package.json`)),
    imported: tsImports(root, d.dir).packages,
  }));
  return names
    .filter((name) => !internal.has(name))
    .flatMap((name) => {
      const who = usage
        .filter((u) => u.declared.has(name) || u.imported.has(name))
        .map((u) => u.dir);
      if (who.length > 1 || excepted(exceptions, "dependency-level", name, ".")) return [];
      return [levelFinding(name, who, "dependency", "package.json, then `yarn`")];
    });
}
