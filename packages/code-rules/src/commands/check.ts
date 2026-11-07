import { existsSync } from "node:fs";
import { define } from "gunshi";
import { checkRepo } from "../check.ts";
import { formatViolations } from "../violation.ts";

export default define({
  args: {
    root: {
      type: "positional",
      required: false,
      description: "The repo to check (default: where the command runs)",
    },
  },
  run: ({ values }) => {
    // The repo being checked is where the command runs (yarn runs bins from the repo root), not
    // where this file lives: customers reach it through a link.
    const root = values.root ?? process.cwd();
    if (!existsSync(root)) {
      console.error(`code-rules: no such folder: ${root}`);
      process.exitCode = 2;
      return;
    }
    const violations = checkRepo(root).toSorted((a, b) => a.severity.localeCompare(b.severity));
    const errors = violations.filter((v) => v.severity === "error").length;
    const warnings = violations.length - errors;
    if (violations.length === 0) {
      console.log("code rules: ok");
      return;
    }
    console.log(formatViolations(violations));
    console.log(
      `\ncode rules: ${errors} error(s), ${warnings} warning(s). See the code-organization skill.`,
    );
    if (errors > 0) process.exitCode = 1;
  },
});
