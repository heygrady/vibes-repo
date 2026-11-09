import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import type { RepoRule } from "../finding.ts";
import { requirementName, section, stringArray, tableKeys } from "../toml.ts";
import { readText, type WorkspaceDir } from "../workspaces.ts";

export function nodeGlobs(root: string): string[] {
  const pkg = JSON.parse(readText(root, "package.json") || "{}") as {
    workspaces?: string[] | { packages?: string[] };
  };
  const ws = pkg.workspaces;
  return Array.isArray(ws) ? ws : (ws?.packages ?? []);
}

export function coveredByGlob(dir: string, globs: readonly string[]): boolean {
  return globs.some((glob) =>
    glob.endsWith("/*")
      ? dir.startsWith(glob.slice(0, -1)) && !dir.slice(glob.length - 1).includes("/")
      : glob === dir,
  );
}

/** What the root pyproject registers: workspace members, root dependencies, uv sources. */
export function uvRegistration(root: string): {
  members: string[];
  dependencies: string[];
  sources: string[];
  /** A root `[project]`. Without one the root is virtual, and `uv sync` installs every member. */
  hasProject: boolean;
} {
  const toml = readText(root, "pyproject.toml");
  return {
    hasProject: section(toml, "project") !== undefined,
    members: stringArray(toml, "tool.uv.workspace", "members")?.items ?? [],
    dependencies: (stringArray(toml, "project", "dependencies")?.items ?? []).map(requirementName),
    sources: tableKeys(toml, "tool.uv.sources"),
  };
}

/**
 * Yarn finds TS workspaces by glob (a Deno-only member is not registered: `deno-only` warns); uv
 * needs each Python member listed as a member and a source, and as a root dependency when the
 * root has a `[project]` (a virtual root, with none, syncs every member: checked with uv 0.13.7).
 */
export function checkRegistration(root: string, dirs: readonly WorkspaceDir[]): Finding[] {
  const findings: Finding[] = [];
  const globs = nodeGlobs(root);
  const uv = uvRegistration(root);
  const add = (path: string, rule: RepoRule, message: string, fixable = true): void => {
    findings.push({ rule, severity: "error", path, message, fixable });
  };
  for (const w of dirs) {
    if (w.hasPackageJson && !w.hasPyproject && !coveredByGlob(w.dir, globs))
      add(w.dir, "yarn-workspace", "not covered by the root package.json `workspaces`.", false);
    if (!w.hasPyproject || w.hasPackageJson || !w.name) continue;
    if (!uv.members.includes(w.dir))
      add(
        w.dir,
        "uv-member",
        "missing from [tool.uv.workspace].members in the root pyproject.toml.",
      );
    if (uv.hasProject && !uv.dependencies.includes(w.name))
      add(w.dir, "uv-root-dependency", `${w.name} is not a root dependency, so uv sync skips it.`);
    if (!uv.sources.includes(w.name))
      add(w.dir, "uv-source", `${w.name} has no { workspace = true } entry in [tool.uv.sources].`);
  }
  for (const member of uv.members)
    if (!existsSync(join(root, member, "pyproject.toml")))
      add(member, "uv-member", "listed as a uv workspace member but has no pyproject.toml.");
  return findings;
}
