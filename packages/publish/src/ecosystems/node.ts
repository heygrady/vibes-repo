import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isContentKind } from "../policy.ts";
import type { Ecosystem, Versioned } from "./types.ts";

const VERSION = /("version"\s*:\s*")([^"]*)(")/;

/** The fields Yarn publishes, with `workspace:` replaced by a version; devDependencies are not. */
const PUBLISHED = ["dependencies", "optionalDependencies", "peerDependencies"] as const;

/** A node package's `deno.json`, when it has a version of its own to keep in step. */
function denoManifest(root: string, pkg: Versioned): string | undefined {
  const path = `${pkg.dir}/deno.json`;
  if (!existsSync(join(root, path))) return undefined;
  return VERSION.test(readFileSync(join(root, path), "utf8")) ? path : undefined;
}

/** Yarn workspaces: `package.json`, versioned in place, depending through `workspace:` ranges. */
export const node: Ecosystem = {
  kind: "node",
  find(root, dir, folder) {
    const json = `${dir}/package.json`;
    if (!existsSync(join(root, json))) return undefined;
    const pkg = JSON.parse(readFileSync(join(root, json), "utf8")) as Record<string, unknown>;
    if (typeof pkg.name !== "string" || typeof pkg.version !== "string") return undefined;
    const content = isContentKind((pkg.vibes as { kind?: unknown } | undefined)?.kind);
    return {
      dir,
      folder,
      name: pkg.name,
      kind: "node",
      manifest: json,
      version: pkg.version,
      ...(content ? { content } : {}),
    };
  },
  versionIn: (text) => VERSION.exec(text)?.[2],
  versionLine: '"version"',
  write(root, pkg, version) {
    const path = join(root, pkg.manifest);
    writeFileSync(path, readFileSync(path, "utf8").replace(VERSION, `$1${version}$3`));
    const deno = denoManifest(root, pkg);
    if (!deno) return [];
    const denoText = readFileSync(join(root, deno), "utf8");
    writeFileSync(join(root, deno), denoText.replace(VERSION, `$1${version}$3`));
    return [deno];
  },
  extraFiles: (root, pkg) => {
    const deno = denoManifest(root, pkg);
    return deno ? [deno] : [];
  },
  /** A node package depends on another through a `workspace:` range in a published field. */
  dependencies(root, pkg, all) {
    const names = new Set(all.map((p) => p.name));
    const text = existsSync(join(root, pkg.manifest))
      ? readFileSync(join(root, pkg.manifest), "utf8")
      : "";
    const json = JSON.parse(text) as Record<string, unknown>;
    const deps = PUBLISHED.flatMap((field) =>
      Object.entries((json[field] ?? {}) as Record<string, unknown>)
        .filter(([name, range]) => names.has(name) && String(range).startsWith("workspace:"))
        .map(([name]) => name),
    );
    return {
      name: pkg.name,
      version: pkg.version,
      private: json.private === true,
      deps: [...new Set(deps)],
    };
  },
};
