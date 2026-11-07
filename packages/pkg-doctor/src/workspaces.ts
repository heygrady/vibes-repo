import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { stringValue } from "./toml.ts";

export const WORKSPACE_ROOTS: readonly string[] = ["apps", "packages", "tools"];

/** A folder under apps/, packages/ or tools/, whatever manifests it has (or lacks). */
export interface WorkspaceDir {
  /** Repo-relative, e.g. `packages/block-store`. */
  readonly dir: string;
  readonly hasPackageJson: boolean;
  readonly hasPyproject: boolean;
  /** Distribution or package name from its manifest, when it has one. */
  readonly name?: string;
}

export function readText(root: string, path: string): string {
  const full = join(root, path);
  return existsSync(full) ? readFileSync(full, "utf8") : "";
}

export function findWorkspaceDirs(root: string): WorkspaceDir[] {
  const found: WorkspaceDir[] = [];
  for (const top of WORKSPACE_ROOTS) {
    if (!existsSync(join(root, top))) continue;
    for (const entry of readdirSync(join(root, top)).toSorted()) {
      const dir = `${top}/${entry}`;
      if (entry.startsWith(".") || !statSync(join(root, dir)).isDirectory()) continue;
      const hasPackageJson = existsSync(join(root, dir, "package.json"));
      const hasPyproject = existsSync(join(root, dir, "pyproject.toml"));
      const name = hasPackageJson
        ? (JSON.parse(readText(root, `${dir}/package.json`)) as { name?: string }).name
        : hasPyproject
          ? stringValue(readText(root, `${dir}/pyproject.toml`), "project", "name")
          : undefined;
      found.push({ dir, hasPackageJson, hasPyproject, name });
    }
  }
  return found;
}

/** The folders named on the command line that do not exist (a typo, usually). */
export function missingFolders(root: string, paths: readonly string[]): string[] {
  return paths.filter((p) => !existsSync(join(root, p)));
}

/** The import name of a Python distribution: `block-store` -> `block_store`. */
export function moduleName(distribution: string): string {
  return distribution.replaceAll("-", "_").replaceAll(".", "_");
}
