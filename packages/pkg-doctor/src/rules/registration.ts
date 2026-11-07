import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import { requirementName, stringArray, tableKeys } from "../toml.ts";
import { isDenoOnly, readText, type WorkspaceDir } from "../workspaces.ts";

export function nodeGlobs(root: string): string[] {
  const pkg = JSON.parse(readText(root, "package.json") || "{}") as {
    workspaces?: string[] | { packages?: string[] };
  };
  const ws = pkg.workspaces;
  return Array.isArray(ws) ? ws : (ws?.packages ?? []);
}

/** The root `deno.json` `workspace` members (globs or folders), without a leading `./`. */
export function denoGlobs(root: string): string[] {
  const deno = JSON.parse(readText(root, "deno.json") || "{}") as {
    workspace?: string[] | { members?: string[] };
  };
  const ws = deno.workspace;
  const list = Array.isArray(ws) ? ws : (ws?.members ?? []);
  return list.map((g) => g.replace(/^\.\//, "").replace(/\/+$/, ""));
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
} {
  const toml = readText(root, "pyproject.toml");
  return {
    members: stringArray(toml, "tool.uv.workspace", "members")?.items ?? [],
    dependencies: (stringArray(toml, "project", "dependencies")?.items ?? []).map(requirementName),
    sources: tableKeys(toml, "tool.uv.sources"),
  };
}

/** Yarn and Deno find TS workspaces by glob; uv needs each Python member listed three times. */
export function checkRegistration(root: string, dirs: readonly WorkspaceDir[]): Finding[] {
  const findings: Finding[] = [];
  const globs = nodeGlobs(root);
  const deno = denoGlobs(root);
  const uv = uvRegistration(root);
  const add = (path: string, rule: string, message: string, fixable = true): void => {
    findings.push({ rule, severity: "error", path, message, fixable });
  };
  for (const w of dirs) {
    if (w.hasPackageJson && !w.hasPyproject && !coveredByGlob(w.dir, globs))
      add(w.dir, "yarn-workspace", "not covered by the root package.json `workspaces`.", false);
    if (isDenoOnly(w) && !coveredByGlob(w.dir, deno))
      add(w.dir, "deno-workspace", "not covered by the root deno.json `workspace`.", false);
    if (!w.hasPyproject || w.hasPackageJson || !w.name) continue;
    if (!uv.members.includes(w.dir))
      add(
        w.dir,
        "uv-member",
        "missing from [tool.uv.workspace].members in the root pyproject.toml.",
      );
    if (!uv.dependencies.includes(w.name))
      add(w.dir, "uv-root-dependency", `${w.name} is not a root dependency, so uv sync skips it.`);
    if (!uv.sources.includes(w.name))
      add(w.dir, "uv-source", `${w.name} has no { workspace = true } entry in [tool.uv.sources].`);
  }
  for (const member of uv.members)
    if (!existsSync(join(root, member, "pyproject.toml")))
      add(member, "uv-member", "listed as a uv workspace member but has no pyproject.toml.");
  return findings;
}
