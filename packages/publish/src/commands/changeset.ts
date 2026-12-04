import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { statusReport } from "../status.ts";

/** Kept changesets are gone (ADR 0003): the old command now shows the plan, like `status`. */
export default define({
  args: {
    check: { type: "boolean", description: "Accepted and ignored: nothing is kept to go stale" },
  },
  run: () => {
    console.error(
      "vibes-publish changeset: kept changesets are gone (versions come from git history, ADR 0003); this is `vibes-publish status`",
    );
    const report = statusReport(repoRoot());
    for (const line of report.warnings) console.error(`warning: ${line}`);
    console.log(report.text);
  },
});
