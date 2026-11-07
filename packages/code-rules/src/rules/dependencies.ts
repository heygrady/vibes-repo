import type { Violation } from "../violation.ts";
import type { Workspace, WorkspaceKind } from "../workspaces.ts";

/** Who may depend on whom: apps sit on packages; tools on packages and other tools; templates
 * (starting points for `yarn new`) on packages, and nothing on them. */
const ALLOWED: Readonly<Record<WorkspaceKind, readonly WorkspaceKind[]>> = {
  app: ["package"],
  package: ["package"],
  tool: ["package", "tool"],
  template: ["package"],
};

function findCycle(start: Workspace, byName: ReadonlyMap<string, Workspace>): string[] | undefined {
  const stack: string[] = [];
  const visit = (w: Workspace): string[] | undefined => {
    if (stack.includes(w.name)) return [...stack.slice(stack.indexOf(w.name)), w.name];
    stack.push(w.name);
    for (const dep of w.dependsOn) {
      const next = byName.get(dep);
      const cycle = next && visit(next);
      if (cycle) return cycle;
    }
    stack.pop();
    return undefined;
  };
  return visit(start);
}

export function checkDependencies(workspaces: readonly Workspace[]): Violation[] {
  const byName = new Map(workspaces.map((w) => [w.name, w]));
  const violations: Violation[] = [];
  for (const w of workspaces) {
    for (const dep of w.dependsOn) {
      const target = byName.get(dep);
      if (target && !ALLOWED[w.kind].includes(target.kind)) {
        violations.push({
          rule: "dependency-direction",
          severity: "error",
          path: w.dir,
          message: `a ${w.kind} may not depend on the ${target.kind} ${target.name}.`,
          key: target.name,
        });
      }
    }
  }
  const reported = new Set<string>();
  for (const w of workspaces) {
    const cycle = findCycle(w, byName);
    const key = cycle && [...new Set(cycle)].toSorted().join(",");
    if (cycle && key && !reported.has(key)) {
      reported.add(key);
      violations.push({
        rule: "dependency-direction",
        severity: "error",
        path: w.dir,
        message: `dependency cycle: ${cycle.join(" -> ")}.`,
        key: `cycle ${key}`,
      });
    }
  }
  return violations;
}
