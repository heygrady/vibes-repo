import { ecosystemOf } from "./ecosystems/registry.ts";
import type { DependencyNode, Versioned } from "./ecosystems/types.ts";
import { effectiveBump, nextVersion, type Bump } from "./policy.ts";

/**
 * Dependent bumps (docs/policy.md, changesets' `updateInternalDependencies: patch`): Yarn
 * publishes a `workspace:` dependency as the exact version on disk, so a dependent that is not
 * versioned again keeps installing the old one. Every published dependent of a bumped package
 * gets at least a patch, transitively.
 */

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

/**
 * The repo's workspaces as a graph, each node built by its ecosystem (ecosystems/): node through
 * `workspace:` ranges in published fields, uv through runtime requirements that name a member.
 */
export function dependencyGraph(root: string, packages: readonly Versioned[]): DependencyNode[] {
  return packages.map((p) => ecosystemOf(p).dependencies(root, p, packages));
}
