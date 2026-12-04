import { lenientCommits } from "./commits.ts";
import { versioning } from "./opt-in.ts";
import { describePlan, describePlans, planVersions, type PlannedVersion } from "./version.ts";

export interface StatusReport {
  /** The plan, one line per package (or a Markdown section). */
  readonly text: string;
  /** For stderr: the leftover changesets layout, and commits counted under the old loose parse. */
  readonly warnings: readonly string[];
  readonly plan: readonly PlannedVersion[];
}

/**
 * `vibes-publish status`: what the version step would do, read only. Off when the repo does not
 * version (`versioning`). It also names any commit history counts whose header the strict check
 * refuses now (made before the commit-msg hook was on): it still bumps, so nothing is lost.
 */
export function statusReport(root: string, o: { markdown?: boolean } = {}): StatusReport {
  const opt = versioning(root);
  const warnings = [...opt.warnings];
  if (!opt.on) {
    const text = `versioning is off (${opt.why})`;
    return { text: o.markdown ? `### Pending versions\n\n${text}.\n` : text, warnings, plan: [] };
  }
  const plan = planVersions(root);
  for (const v of plan)
    for (const c of lenientCommits(v.pending?.commits ?? []))
      warnings.push(
        `${c.sha.slice(0, 7)} "${c.header}" (${v.pkg.folder}) is counted as ${c.type}, but its header is not Conventional Commits 1.0`,
      );
  if (!o.markdown) return { text: describePlans(plan), warnings, plan };
  const lines = [
    "### Pending versions",
    "",
    "What `vibes-publish` versions from git history once this merges (`vibes-publish status`; ADR 0003).",
    "",
    ...(plan.length > 0 ? plan.map((v) => `- ${describePlan(v)}`) : ["Nothing to version."]),
    ...(warnings.length > 0 ? ["", ...warnings.map((w) => `> warning: ${w}`)] : []),
  ];
  return { text: `${lines.join("\n")}\n`, warnings, plan };
}
