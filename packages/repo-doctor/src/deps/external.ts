import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findWorkspaceDirs } from "../workspaces.ts";

interface Manifest {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

function readManifest(root: string, dir: string): Manifest | undefined {
  const path = join(root, dir, "package.json");
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Manifest) : undefined;
}

/**
 * The dependencies under a scope (`@heygrady`) that come from a registry: declared by the root or
 * a workspace, not a workspace of this repo and not a `workspace:` range. `yarn up '@scope/*'`
 * also matches the repo's own workspaces (YN0027), so the bump names only these.
 */
export function externalDeps(root: string, scope: string): string[] {
  const manifests = ["", ...findWorkspaceDirs(root).map((w) => w.dir)].flatMap((dir) => {
    const m = readManifest(root, dir);
    return m ? [m] : [];
  });
  const own = new Set(manifests.map((m) => m.name));
  const found = new Set<string>();
  for (const m of manifests) {
    const all = { ...m.dependencies, ...m.devDependencies, ...m.optionalDependencies };
    for (const [name, range] of Object.entries(all)) {
      if (name.startsWith(`${scope}/`) && !own.has(name) && !range.startsWith("workspace:"))
        found.add(name);
    }
  }
  return [...found].toSorted();
}
