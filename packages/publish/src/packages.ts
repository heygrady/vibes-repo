import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { ecosystemOf, ECOSYSTEMS } from "./ecosystems/registry.ts";
import type { Lockfile, Versioned } from "./ecosystems/types.ts";

/**
 * Every workspace whose manifest has a plain version: the folders under apps/, packages/ and
 * tools/, and any the root names by path (such as `skills`), as repo-doctor finds them.
 */
export function findPackages(root: string): Versioned[] {
  return findWorkspaceDirs(root).flatMap(({ dir }) => {
    const folder = basename(dir);
    for (const eco of ECOSYSTEMS) {
      const pkg = eco.find(root, dir, folder);
      if (pkg) return [pkg];
    }
    return [];
  });
}

/** The version in a manifest's text (package.json or pyproject.toml), if any. */
export function versionIn(kind: Versioned["kind"], text: string): string | undefined {
  return ecosystemOf({ kind }).versionIn(text);
}

/** The other files that carry a package's version (node's `deno.json`), repo-relative. */
export function extraManifests(root: string, pkg: Versioned): string[] {
  return ecosystemOf(pkg).extraFiles(root, pkg);
}

/** Rewrite the manifest's version in place (and any extra file's), leaving every other byte alone. */
export function writeVersion(root: string, pkg: Versioned, version: string): void {
  ecosystemOf(pkg).write(root, pkg, version);
}

/** The package's lockfile that exists in the repo, if its ecosystem has one. */
export function lockfileOf(root: string, pkg: Versioned): Lockfile | undefined {
  const lock = ecosystemOf(pkg).lockfile;
  return lock && existsSync(join(root, lock.path)) ? lock : undefined;
}
