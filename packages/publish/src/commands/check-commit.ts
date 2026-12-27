import { existsSync, readFileSync } from "node:fs";
import { define } from "gunshi";
import { messageProblems } from "../commits.ts";
import { repoRoot } from "../git.ts";
import { commitScopes } from "../scopes.ts";

export default define({
  args: {
    file: {
      type: "positional",
      required: true,
      description: "Path to the commit message file (as passed to git's commit-msg hook)",
    },
    "no-scope-check": {
      type: "boolean",
      description: "Skip validating scopes against the repo's workspaces",
    },
  },
  run: ({ values }) => {
    const file = String(values.file);
    if (!existsSync(file)) {
      console.error(`vibes-publish check-commit: file not found: ${file}`);
      process.exitCode = 1;
      return;
    }
    const text = readFileSync(file, "utf8");
    const scopes = values["no-scope-check"] ? undefined : commitScopes(repoRoot());
    const problems = messageProblems(text, { scopes });
    if (problems.length === 0) return;
    for (const p of problems) console.error(`commit-msg: ${p}`);
    process.exitCode = 1;
  },
});
