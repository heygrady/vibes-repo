/**
 * The repo layer's rules: what holds for the repo as a whole (registration, root config, locks,
 * links, hooks, storage, what may be committed). pkg-doctor adds the package layer's and tags both (its `LAYERS`).
 */
export const REPO_RULES = [
  "manifest",
  "folder-name",
  "yarn-workspace",
  "uv-member",
  "uv-root-dependency",
  "uv-source",
  "python-virtual",
  "node-internal-dep",
  "dependency-level",
  "lock-stale",
  "python-source-build",
  "hooks",
  "changesets",
  "ci-workflow",
  "config",
  "vibes-config",
  "vibes-home",
  "yarn-github-scope",
  "age-gate",
  "brand",
  "cross-repo-link",
  "skill-link",
  "repo-doctor-missing",
  "commit-size",
  "devnotes-content",
  "devnotes-layout",
  "storage-bad-record",
  "storage-undesignated",
  "storage-unverified",
  "storage-no-lease",
  "storage-lease-expired",
  "storage-lease-too-long",
  "storage-over-budget",
  "storage-backup-scope",
  "storage-small-files",
  "storage-second-uv-cache",
  "storage-private-yarn-cache",
] as const;

export type RepoRule = (typeof REPO_RULES)[number];

/**
 * One way the repo or a workspace is off policy; `R` is the rule ids a layer may report (the
 * repo layer's here, both layers' in pkg-doctor). `fixable` findings are repaired by `pkg-doctor fix`.
 */
export interface Finding<R extends string = RepoRule> {
  readonly rule: R;
  readonly severity: "error" | "warning";
  /** Repo-relative folder of the workspace, or `.` for the root. */
  readonly path: string;
  readonly message: string;
  readonly fixable: boolean;
  /** Tells this finding apart from others of its rule in the same folder (the baseline keeps `<rule> <key>`). */
  readonly key?: string;
}

/** The findings as both doctors print them; the fixes run from the umbrella, `pkg-doctor fix`. */
export function formatFindings(findings: readonly Finding<string>[]): string {
  return findings
    .map((f) => {
      const tag = f.severity === "error" ? "error" : "warn ";
      // A bare `fix` applies only the errors; a warning's fix is asked for by its rule.
      const command = f.severity === "error" ? "pkg-doctor fix" : `pkg-doctor fix --rule ${f.rule}`;
      const fix = f.fixable ? ` (fixable: ${command})` : "";
      return `${tag} ${f.rule.padEnd(20)} ${f.path}\n${" ".repeat(27)}${f.message}${fix}`;
    })
    .join("\n");
}
