import { readFileSync } from "node:fs";
import { define } from "gunshi";
import { usage } from "../errors.ts";
import { applyPlan, type CommitPlan, makePlan } from "../features/commit/plan.ts";
import { run } from "./run.ts";

export default define({
  args: {
    plan: {
      type: "boolean",
      description: "Format, check, test, then print the changed paths grouped by package as JSON",
    },
    apply: {
      type: "string",
      description:
        "Commit each group of this plan file (every group with a message), then push if the repo opts in",
    },
    "no-push": { type: "boolean", description: "With --apply: commit but do not push" },
    json: { type: "boolean", description: "Print the result as JSON (--plan always does)" },
  },
  run: ({ values }) =>
    run((root) => {
      if (Boolean(values.plan) === Boolean(values.apply))
        throw usage("give exactly one of --plan or --apply <plan.json>");
      if (values.plan) return console.log(JSON.stringify(makePlan(root), null, 2));
      let plan: CommitPlan;
      try {
        plan = JSON.parse(readFileSync(String(values.apply), "utf8")) as CommitPlan;
      } catch (error) {
        throw usage(`cannot read the plan ${values.apply}: ${(error as Error).message}`);
      }
      const r = applyPlan(root, plan, values["no-push"] ? { push: false } : {});
      if (values.json) return console.log(JSON.stringify(r));
      for (const c of r.committed) console.log(`${c.commit} ${c.group}`);
      for (const s of r.skipped) console.log(`skipped ${s}: nothing left to commit`);
      if (r.leftover.length) console.log(`left for the next pass: ${r.leftover.join(", ")}`);
      console.log(r.pushed ? "pushed HEAD with tags" : "not pushed");
    }),
});
