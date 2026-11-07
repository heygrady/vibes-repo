/**
 * One finding at one path. Errors are always wrong (they fail `yarn check`); warnings are drift
 * from a convention that a person may have a good reason for (printed, never failing).
 */
export interface Violation {
  readonly rule: string;
  readonly severity: "error" | "warning";
  /** Repo-relative path of the file, folder or workspace. */
  readonly path: string;
  readonly message: string;
}

export function formatViolations(violations: readonly Violation[]): string {
  return violations
    .map((v) => {
      const label = `${v.severity === "error" ? "error" : "warn "} ${v.rule}`;
      return `${label.padEnd(26)} ${v.path}\n${" ".repeat(27)}${v.message}`;
    })
    .join("\n");
}
