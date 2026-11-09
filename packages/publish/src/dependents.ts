import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { normalize, pyDeclared } from "@heygrady/repo-doctor";
import type { Versioned } from "./packages.ts";
import { effectiveBump, nextVersion, type Bump } from "./policy.ts";

/**
 * Dependent bumps (docs/policy.md, changesets' `updateInternalDependencies: patch`): Yarn
 * publishes a `workspace:` dependency as the exact version on disk, so a dependent that is not
 * versioned again keeps installing the old one. Every published dependent of a bumped package
 * gets at least a patch, transitively.
 */

/** A workspace in the dependency graph: what it is called and which workspaces it depends on. */
export interface DependencyNode {
  readonly name: string;
  readonly version: string;
  /** Never installed by version (npm's `"private": true`), so nothing cascades into it. */
  readonly private: boolean;
  /** The names of the workspaces its published dependencies name. */
  readonly deps: readonly string[];
}

/** One package's bump once dependents are counted: its bump, next version and the deps that moved. */
export interface Cascaded {
  readonly bump: Bump;
  readonly to: string;
  readonly moved: readonly { readonly name: string; readonly to: string }[];
}

/**
 * The bumps once dependents are counted, dependencies first (so a dependent's version commit and
 * tag come after its dependencies'). `own` is each package's bump from its commits and changeset
 * files; a package already bumping keeps its own bump, a dependent of a bumped one gets a patch
 * (0.0.0 goes to 0.1.0, as a commit's patch would).
 */
export function cascadeBumps(
  nodes: readonly DependencyNode[],
  own: ReadonlyMap<string, Bump>,
): Map<string, Cascaded> {
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const bumps = new Map(own);
  for (let grew = true; grew;) {
    grew = false;
    for (const n of nodes)
      if (!bumps.has(n.name) && !n.private && n.deps.some((d) => bumps.has(d))) {
        bumps.set(n.name, effectiveBump(n.version, "patch"));
        grew = true;
      }
  }
  const to = new Map<string, string>();
  for (const [name, bump] of bumps) {
    const n = byName.get(name);
    if (n) to.set(name, nextVersion(n.version, bump));
  }
  const plan = new Map<string, Cascaded>();
  for (const name of dependencyOrder(nodes)) {
    const bump = bumps.get(name);
    const next = to.get(name);
    if (!bump || !next) continue;
    const deps = byName.get(name)?.deps ?? [];
    const moved = deps.flatMap((d) => (to.has(d) ? [{ name: d, to: to.get(d) ?? "" }] : []));
    plan.set(name, { bump, to: next, moved });
  }
  return plan;
}

/** Every node, each after the nodes it depends on, otherwise in the given order (a cycle is cut). */
export function dependencyOrder(nodes: readonly DependencyNode[]): string[] {
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const seen = new Set<string>();
  const order: string[] = [];
  const visit = (name: string) => {
    if (seen.has(name) || !byName.has(name)) return;
    seen.add(name);
    for (const d of byName.get(name)?.deps ?? []) visit(d);
    order.push(name);
  };
  for (const n of nodes) visit(n.name);
  return order;
}

/** The fields Yarn publishes, with `workspace:` replaced by a version; devDependencies are not. */
const PUBLISHED = ["dependencies", "optionalDependencies", "peerDependencies"] as const;

/**
 * The repo's workspaces as a graph. A node package depends on another through a `workspace:`
 * range in a published field. A uv member depends on another member by naming it in its runtime
 * requirements (`[project]` dependencies and extras; dependency groups are dev): a consumer pins
 * such a set at the dependent's tag (repo-doctor `pinSet`), so the dependent needs a new tag to
 * carry the new dependency, the same as a node package.
 */
export function dependencyGraph(root: string, packages: readonly Versioned[]): DependencyNode[] {
  const names = new Set(packages.map((p) => p.name));
  const python = new Map(
    packages.filter((p) => p.kind === "python").map((p) => [normalize(p.name), p.name]),
  );
  return packages.map((p) => {
    const text = existsSync(join(root, p.manifest))
      ? readFileSync(join(root, p.manifest), "utf8")
      : "";
    if (p.kind === "python") {
      const deps = [...pyDeclared(text).runtime].flatMap((d) => {
        const name = python.get(d);
        return name && name !== p.name ? [name] : [];
      });
      return { name: p.name, version: p.version, private: false, deps };
    }
    const json = JSON.parse(text) as Record<string, unknown>;
    const deps = PUBLISHED.flatMap((field) =>
      Object.entries((json[field] ?? {}) as Record<string, unknown>)
        .filter(([name, range]) => names.has(name) && String(range).startsWith("workspace:"))
        .map(([name]) => name),
    );
    return {
      name: p.name,
      version: p.version,
      private: json.private === true,
      deps: [...new Set(deps)],
    };
  });
}
