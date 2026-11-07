import { define } from "gunshi";
import { runCheck, summaryLine } from "../loose.ts";
import { formatViolations } from "../violation.ts";
import { config, gitMessage, refuseMissingRoot, root } from "./args.ts";

export default define({
  args: {
    root,
    config,
    changed: {
      type: "string",
      description: "Only files changed since this ref (its merge-base), plus the working tree",
    },
    staged: { type: "boolean", description: "Only the staged files (for the pre-commit hook)" },
  },
  run: ({ values }) => {
    // The repo being checked is where the command runs (yarn runs bins from the repo root), not
    // where this file lives: customers reach it through a link.
    const dir = values.root ?? process.cwd();
    if (refuseMissingRoot(dir, values.config)) return;
    let report;
    try {
      report = runCheck(dir, {
        config: values.config,
        changed: values.changed,
        staged: values.staged,
      });
    } catch (error) {
      console.error(`code-rules: cannot read the change: ${gitMessage(error)}`);
      process.exitCode = 2;
      return;
    }
    if (report.shown.length > 0) console.log(`${formatViolations(report.shown)}\n`);
    console.log(summaryLine(report));
    if (report.shown.some((v) => v.severity === "error")) process.exitCode = 1;
  },
});
