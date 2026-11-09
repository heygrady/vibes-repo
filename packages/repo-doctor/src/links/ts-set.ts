import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { findWorkspaceDirs, readText } from "../workspaces.ts";
import { readHost, type Host } from "./host.ts";

/** The fields Yarn installs for a linked package: its devDependencies stay in its own repo. */
const INSTALLED = ["dependencies", "optionalDependencies", "peerDependencies"] as const;

type Deps = Partial<Record<(typeof INSTALLED)[number], Record<string, string>>>;

/**
 * The TS packages a linked `host` needs from its own checkout: every `workspace:` dependency,
 * and theirs, as hosts in the same repo (the TS twin of pinning a Python set at one tag). A
 * `workspace:` dependency only resolves inside its repo, so a consumer needs a `portal:` for
 * each, or Yarn stops with "Workspace not found".
 */
export function tsSiblings(host: Host): Host[] {
  if (host.language !== "ts") return [];
  const dirs = new Map(
    findWorkspaceDirs(host.repo).flatMap((d) =>
      d.hasPackageJson && d.name ? [[d.name, join(host.repo, d.dir)] as const] : [],
    ),
  );
  const found = new Map<string, Host>();
  const visit = (dir: string): void => {
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Deps;
    for (const field of INSTALLED)
      for (const [name, spec] of Object.entries(pkg[field] ?? {})) {
        const at = dirs.get(name);
        if (!spec.startsWith("workspace:") || !at || found.has(name) || name === host.name)
          continue;
        const sibling = readHost(at);
        if (typeof sibling === "string") continue;
        found.set(name, sibling);
        visit(at);
      }
  };
  visit(host.dir);
  return [...found.values()];
}

/** A TS link whose same-checkout workspace dependencies are not all linked too. */
export interface PartialLink {
  readonly name: string;
  /** The linked package's folder: `link` it again to link the rest. */
  readonly dir: string;
  readonly missing: readonly string[];
}

/** The root `resolutions` that are `portal:` folders, standing links to the standard included. */
function portals(root: string): [string, string][] {
  const pkg = JSON.parse(readText(root, "package.json") || "{}") as {
    resolutions?: Record<string, string>;
  };
  return Object.entries(pkg.resolutions ?? {}).flatMap(([name, spec]) => {
    const dir = /^portal:(.+)$/.exec(spec)?.[1];
    return dir ? [[name, dir] as [string, string]] : [];
  });
}

/**
 * Every TS link (its `portal:` in the root `resolutions`) whose same-checkout `workspace:`
 * dependencies are not linked as well: a `yarn` that fails. Links to folders that are gone are
 * left to the other checks.
 */
export function partialLinks(root: string): PartialLink[] {
  const linked = portals(root);
  const names = new Set(linked.map(([name]) => name));
  return linked.flatMap(([name, dir]): PartialLink[] => {
    const abs = isAbsolute(dir) ? dir : resolve(root, dir);
    if (!existsSync(join(abs, "package.json"))) return [];
    const host = readHost(abs);
    if (typeof host === "string") return [];
    const missing = tsSiblings(host)
      .map((s) => s.name)
      .filter((n) => !names.has(n));
    return missing.length > 0 ? [{ name, dir: host.dir, missing }] : [];
  });
}
