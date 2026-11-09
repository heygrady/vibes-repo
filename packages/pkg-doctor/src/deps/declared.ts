import { readText } from "@heygrady/repo-doctor";

/** A package.json's dependency fields, as pkg-doctor reads them. */
export interface NodeManifest {
  readonly name?: string;
  readonly scripts?: Record<string, string>;
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
  readonly optionalDependencies?: Record<string, string>;
}

export function readNodeManifest(root: string, path: string): NodeManifest {
  return JSON.parse(readText(root, path) || "{}") as NodeManifest;
}

/** Every package a node manifest declares, in any dependency field. */
export function nodeDeclared(pkg: NodeManifest): Set<string> {
  return new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}),
    ...Object.keys(pkg.optionalDependencies ?? {}),
  ]);
}
