/** One way a workspace is off policy. `fixable` findings are repaired by `pkg-doctor fix`. */
export interface Finding {
  readonly rule: string;
  readonly severity: "error" | "warning";
  /** Repo-relative folder of the workspace, or `.` for the root. */
  readonly path: string;
  readonly message: string;
  readonly fixable: boolean;
  /** Tells this finding apart from others of its rule in the same folder (the baseline keeps `<rule> <key>`). */
  readonly key?: string;
}

export function formatFindings(findings: readonly Finding[]): string {
  return findings
    .map((f) => {
      const tag = f.severity === "error" ? "error" : "warn ";
      const fix = f.fixable ? " (fixable: pkg-doctor fix)" : "";
      return `${tag} ${f.rule.padEnd(20)} ${f.path}\n${" ".repeat(27)}${f.message}${fix}`;
    })
    .join("\n");
}
