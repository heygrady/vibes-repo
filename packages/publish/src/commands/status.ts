import { define } from "gunshi";
import { repoRoot } from "../git.ts";
import { describePlan, planVersions } from "../version.ts";

/** What the version step would do, read only. */
export function printPlan(root: string): void {
  const plan = planVersions(root);
  console.log(plan.length > 0 ? plan.map(describePlan).join("\n") : "nothing to version");
}

export default define({
  run: () => printPlan(repoRoot()),
});
