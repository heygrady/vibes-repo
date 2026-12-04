import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { applyVersions, describePlans, planVersions } from "../version.ts";

export default define({
  args: {
    "dry-run": { type: "boolean", description: "Show what it would do, like status" },
    commit: {
      type: "boolean",
      negatable: true,
      default: true,
      description: "Make the chore(version) commit and tags (--no-commit: only write the files)",
    },
    tag: {
      type: "boolean",
      negatable: true,
      default: true,
      description: "Tag each version commit (--no-tag: commit them, make no tags)",
    },
  },
  run: ({ values }) => {
    const root = repoRoot();
    const plan = planVersions(root);
    if (values["dry-run"] || plan.length === 0) return console.log(describePlans(plan));
    console.log(
      applyVersions(root, plan, {
        commit: values.commit,
        tag: values.tag,
      }).join("\n"),
    );
  },
});
