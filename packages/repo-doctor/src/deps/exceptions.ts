import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";

/** The dependency rules an exception may name (`docs/dependencies.md`). */
export const DEPENDENCY_RULES: readonly string[] = [
  "dependency-unused",
  "dependency-undeclared",
  "dependency-level",
];

/**
 * One calibrated false positive, kept in `pkg-doctor.json` under `dependencies.exceptions`:
 * a package (a name, or a glob with `*`) a rule is wrong about, where, and why.
 */
export interface DependencyException {
  readonly package: string;
  readonly rule: string;
  /** Workspace folders (globs with `*`, `.` for the root); none means everywhere. */
  readonly paths?: readonly string[];
  readonly reason: string;
}

function glob(pattern: string): RegExp {
  const body = pattern.split("*").map((p) => p.replaceAll(/[.+?^${}()|[\]\\/]/g, "\\$&"));
  return new RegExp(`^${body.join(".*")}$`);
}

/** The exceptions in `pkg-doctor.json`, and a `config` finding for each entry that is off its shape. */
export function readExceptions(root: string): {
  exceptions: DependencyException[];
  problems: Finding[];
} {
  const path = join(root, "pkg-doctor.json");
  if (!existsSync(path)) return { exceptions: [], problems: [] };
  const raw = JSON.parse(readFileSync(path, "utf8")) as {
    dependencies?: { exceptions?: unknown };
  };
  const list = raw.dependencies?.exceptions;
  if (list === undefined) return { exceptions: [], problems: [] };
  const problem = (message: string): Finding => ({
    rule: "config",
    severity: "error",
    path: "pkg-doctor.json",
    message,
    fixable: false,
  });
  if (!Array.isArray(list))
    return { exceptions: [], problems: [problem("dependencies.exceptions is not a list.")] };
  const exceptions: DependencyException[] = [];
  const problems: Finding[] = [];
  list.forEach((entry: Partial<DependencyException>, i) => {
    const at = `dependencies.exceptions[${i}]`;
    if (typeof entry.package !== "string" || !entry.package)
      problems.push(problem(`${at} has no package.`));
    else if (typeof entry.rule !== "string" || !DEPENDENCY_RULES.includes(entry.rule))
      problems.push(
        problem(`${at} (${entry.package}): rule must be one of ${DEPENDENCY_RULES.join(", ")}.`),
      );
    else if (typeof entry.reason !== "string" || !entry.reason.trim())
      problems.push(problem(`${at} (${entry.package}): every exception says why (reason).`));
    else if (entry.paths !== undefined && !Array.isArray(entry.paths))
      problems.push(problem(`${at} (${entry.package}): paths is a list of folders.`));
    else exceptions.push(entry as DependencyException);
  });
  return { exceptions, problems };
}

/** True when an exception covers `rule` for `name` in the workspace folder `dir`. */
export function excepted(
  exceptions: readonly DependencyException[],
  rule: string,
  name: string,
  dir: string,
): boolean {
  return exceptions.some(
    (e) =>
      e.rule === rule &&
      glob(e.package).test(name) &&
      (e.paths === undefined || e.paths.some((p) => glob(p.replace(/\/+$/, "")).test(dir))),
  );
}
