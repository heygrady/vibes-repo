import type { CommitPlan } from "./plan.ts";

/**
 * What `commit --plan` prints, by stream: stdout is the plan JSON alone (what `--apply` reads);
 * every message, such as the slow-test warning, is a stderr line (cli-feature skill).
 */
export function planStreams(plan: CommitPlan): { stdout: string; stderr: string[] } {
  const stderr = plan.slow?.length
    ? [`warning: ${plan.slow.length} test(s) over a second (plan "slow"): ${plan.slow.join("; ")}`]
    : [];
  return { stdout: JSON.stringify(plan, null, 2), stderr };
}
