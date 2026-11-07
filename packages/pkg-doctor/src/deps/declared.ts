import { requirementName, sectionText, stringArray, tableKeys } from "../toml.ts";
import { readText } from "../workspaces.ts";
import { normalize } from "./py-dists.ts";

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

/** The requirement strings of every array in a table (`[project.optional-dependencies]`, `[dependency-groups]`); inline tables (`{ include-group = "x" }`) are skipped. */
function tableRequirements(toml: string, sectionName: string): string[] {
  const body = sectionText(toml, sectionName).replaceAll(/\{[^}]*\}/g, "");
  return [...body.matchAll(/"([^"\n]+)"/g)].map((m) => m[1] ?? "");
}

/** A uv member's (or the root's) declared distributions, normalized: `[project].dependencies`, its extras and its dependency groups. */
export function pyDeclared(toml: string): {
  runtime: Set<string>;
  dev: Set<string>;
} {
  const names = (items: readonly string[]) => items.map((r) => normalize(requirementName(r)));
  return {
    runtime: new Set([
      ...names(stringArray(toml, "project", "dependencies")?.items ?? []),
      ...names(tableRequirements(toml, "project.optional-dependencies")),
    ]),
    dev: new Set(names(tableRequirements(toml, "dependency-groups"))),
  };
}

/** The `[tool.uv.sources]` entries that are not `{ workspace = true }`: path, git, url and index sources. */
export function externalSources(toml: string): string[] {
  const body = sectionText(toml, "tool.uv.sources");
  return tableKeys(toml, "tool.uv.sources").filter((name) => {
    const line = new RegExp(`^"?${name.replaceAll(".", "\\.")}"?\\s*=\\s*(.*)$`, "m").exec(body);
    return !/workspace\s*=\s*true/.test(line?.[1] ?? "");
  });
}
