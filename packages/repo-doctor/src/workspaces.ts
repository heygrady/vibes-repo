import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { packageJsonKind, pyprojectKind } from "./kind.ts";
import { stringValue } from "./toml.ts";

export const WORKSPACE_ROOTS: readonly string[] = ["apps", "packages", "tools"];

/** A folder under apps/, packages/ or tools/, whatever manifests it has (or lacks). */
export interface WorkspaceDir {
  /** Repo-relative, e.g. `packages/block-store`. */
  readonly dir: string;
  readonly hasPackageJson: boolean;
  readonly hasPyproject: boolean;
  /** A `deno.json`: with a `package.json` beside it, Deno config for a node workspace; alone, a Deno member. */
  readonly hasDenoJson?: boolean;
  /** Distribution or package name from its manifest, when it has one. */
  readonly name?: string;
  /**
   * The kind its manifest records (`package.json` `"vibes": { "kind": ... }`, or pyproject
   * `[tool.vibes] kind`; `kind.ts`), such as `ts-cli`, or `skills` for a package of agent skills:
   * content, not code, so the code rules do not apply to it. pkg-doctor's registry says which
   * kinds exist.
   */
  readonly kind?: string;
}

export function readText(root: string, path: string): string {
  const full = join(root, path);
  return existsSync(full) ? readFileSync(full, "utf8") : "";
}

/**
 * Every workspace folder: each folder under apps/, packages/ and tools/, then each folder the
 * root `package.json` `workspaces` names by plain path elsewhere (such as `skills`, a package of
 * agent skills at the repo's top level) when it has a manifest.
 */
export function findWorkspaceDirs(root: string): WorkspaceDir[] {
  const found: WorkspaceDir[] = [];
  for (const top of WORKSPACE_ROOTS) {
    if (!existsSync(join(root, top))) continue;
    for (const entry of readdirSync(join(root, top)).toSorted()) {
      const dir = `${top}/${entry}`;
      if (entry.startsWith(".") || !statSync(join(root, dir)).isDirectory()) continue;
      found.push(readWorkspace(root, dir));
    }
  }
  for (const dir of namedWorkspaces(root)) {
    const w = readWorkspace(root, dir);
    if (w.hasPackageJson || w.hasPyproject) found.push(w);
  }
  return found;
}

/** The root's `workspaces` entries that are plain paths outside apps/, packages/ and tools/. */
function namedWorkspaces(root: string): string[] {
  const text = readText(root, "package.json");
  if (!text) return [];
  const raw = (JSON.parse(text) as { workspaces?: string[] | { packages?: string[] } }).workspaces;
  const globs = Array.isArray(raw) ? raw : (raw?.packages ?? []);
  return globs
    .map((g) => g.replace(/^\.\//, "").replace(/\/+$/, ""))
    .filter((g) => g && !/[*?[{]/.test(g) && !WORKSPACE_ROOTS.includes(g.split("/")[0] ?? ""))
    .filter((g) => existsSync(join(root, g)) && statSync(join(root, g)).isDirectory())
    .toSorted();
}

function readWorkspace(root: string, dir: string): WorkspaceDir {
  const hasPackageJson = existsSync(join(root, dir, "package.json"));
  const hasPyproject = existsSync(join(root, dir, "pyproject.toml"));
  const hasDenoJson = existsSync(join(root, dir, "deno.json"));
  const pkgText = hasPackageJson ? readText(root, `${dir}/package.json`) : "";
  const toml = hasPyproject ? readText(root, `${dir}/pyproject.toml`) : "";
  const pkg = hasPackageJson ? (JSON.parse(pkgText) as { name?: string }) : undefined;
  const name = pkg
    ? pkg.name
    : hasPyproject
      ? stringValue(toml, "project", "name")
      : hasDenoJson
        ? (JSON.parse(readText(root, `${dir}/deno.json`)) as { name?: string }).name
        : undefined;
  const kind = packageJsonKind(pkgText) ?? pyprojectKind(toml);
  return { dir, hasPackageJson, hasPyproject, hasDenoJson, name, ...(kind ? { kind } : {}) };
}

/** The folders named on the command line that do not exist (a typo, usually). */
export function missingFolders(root: string, paths: readonly string[]): string[] {
  return paths.filter((p) => !existsSync(join(root, p)));
}

/** The import name of a Python distribution: `block-store` -> `block_store`. */
export function moduleName(distribution: string): string {
  return distribution.replaceAll("-", "_").replaceAll(".", "_");
}

/** A Deno member: `deno.json` is its only manifest. */
export function isDenoOnly(w: WorkspaceDir): boolean {
  return (w.hasDenoJson ?? false) && !w.hasPackageJson && !w.hasPyproject;
}

/** The manifests in the folder, as code-rules names them (for `off` kinds). */
export function manifestsOf(w: WorkspaceDir): string[] {
  return [
    ...(w.hasPackageJson ? ["package.json"] : []),
    ...(w.hasPyproject ? ["pyproject.toml"] : []),
    ...(w.hasDenoJson ? ["deno.json"] : []),
  ];
}
