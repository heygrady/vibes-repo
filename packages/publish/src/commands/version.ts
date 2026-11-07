import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { applyVersions, planVersions } from "../version.ts";
import { printPlan } from "./status.ts";

export default define({
  args: {
    "dry-run": { type: "boolean", description: "Show what it would do, like status" },
    commit: {
      type: "boolean",
      negatable: true,
      default: true,
      description: "Make the chore(version) commit and tags (--no-commit: only write the files)",
    },
  },
  run: ({ values }) => {
    const root = repoRoot();
    if (values["dry-run"]) return printPlan(root);
    const plan = planVersions(root);
    console.log(
      plan.length > 0
        ? applyVersions(root, plan, { commit: values.commit }).join("\n")
        : "nothing to version",
    );
  },
});
