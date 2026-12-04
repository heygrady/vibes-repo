import { readFileSync } from "node:fs";
import { define } from "gunshi";
import { usage } from "../errors.ts";
import { RefusalError } from "../errors.ts";
import { messageProblems, withMessages } from "../features/commit/messages.ts";
import { planStreams, stdoutToStderr } from "../features/commit/plan-output.ts";
import { applyPlan, type CommitPlan, makePlan } from "../features/commit/plan.ts";
import { scopeFrom } from "../features/commit/scope.ts";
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
    message: {
      type: "string",
      multiple: true,
      description:
        "With --apply: <group>=<message> for a group (its id or scope; repeatable), so the plan file is never edited",
    },
    trailer: {
      type: "string",
      description:
        "With --apply: a trailer for every message (Committed-by: <model> (<effort>), commit pass)",
    },
    check: {
      type: "boolean",
      description: "With --apply: check every group's message and commit nothing",
    },
    push: {
      type: "boolean",
      negatable: true,
      description:
        "With --apply: push after the commits (default: only when vibes.json opts in; --no-push never)",
    },
    wait: {
      type: "boolean",
      description:
        "With --plan: while a ceremony holds the tree, wait for it to end, then plan on the branch the tree is on then",
    },
    paths: {
      type: "string",
      multiple: true,
      description:
        "With --plan: plan only this path or folder (repeatable); every other dirty file is left alone",
    },
    "paths-from": {
      type: "string",
      description:
        "With --plan: plan only the paths in this file: a worker's result-<n>.json (this repo's changed_by_repo), a JSON list, or one per line",
    },
    json: { type: "boolean", description: "Print the result as JSON (--plan always does)" },
  },
  run: ({ values }) =>
    run((root) => {
      if (Boolean(values.plan) === Boolean(values.apply))
        throw usage("give exactly one of --plan or --apply <plan.json>");
      if (values.wait && !values.plan) throw usage("--wait goes with --plan");
      const from = values["paths-from"];
      if ((values.paths?.length || from) && !values.plan)
        throw usage("--paths and --paths-from go with --plan");
      if (values.plan) {
        const say = (line: string) => console.error(line);
        let paths: string[] | undefined;
        if (values.paths?.length || from) {
          try {
            paths = [...(values.paths ?? []), ...(from ? scopeFrom(root, String(from)) : [])];
          } catch (error) {
            throw usage(`cannot read the paths: ${(error as Error).message}`);
          }
        }
        const plan = stdoutToStderr(() => makePlan(root, { wait: values.wait, say, paths }));
        const { stdout, stderr } = planStreams(plan);
        for (const line of stderr) console.error(line);
        return console.log(stdout);
      }
      let plan: CommitPlan;
      try {
        plan = JSON.parse(readFileSync(String(values.apply), "utf8")) as CommitPlan;
      } catch (error) {
        throw usage(`cannot read the plan ${values.apply}: ${(error as Error).message}`);
      }
      if (values.message?.length || values.trailer)
        plan = withMessages(plan, values.message ?? [], values.trailer);
      if (values.check) {
        const problems = messageProblems(plan, root);
        if (problems.length > 0) throw new RefusalError(["plan-invalid"], problems.join("; "));
        return console.log(
          `ready: ${plan.groups.length} groups, every message a conventional header`,
        );
      }
      const r = applyPlan(root, plan, values.push === undefined ? {} : { push: values.push });
      if (values.json) return console.log(JSON.stringify(r));
      for (const c of r.committed) console.log(`${c.commit} ${c.group}`);
      for (const s of r.skipped) console.log(`skipped ${s}: nothing left to commit`);
      if (r.leftover.length) console.log(`left for the next pass: ${r.leftover.join(", ")}`);
      console.log(`${r.pushed ? "pushed HEAD with tags" : "not pushed"} (${r.pushWhy})`);
    }),
});
