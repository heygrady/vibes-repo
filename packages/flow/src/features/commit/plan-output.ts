import type { CommitPlan } from "./plan.ts";

/**
 * What `commit --plan` prints, by stream: stdout is the plan JSON alone (what `--apply` reads);
 * every message, such as the slow-test warning, a declared package left out, or a scoped plan's
 * red split inside and outside its scope, is a stderr line (cli-feature skill).
 */
export function planStreams(plan: CommitPlan): { stdout: string; stderr: string[] } {
  const stderr = plan.slow?.length
    ? [`warning: ${plan.slow.length} test(s) over a second (plan "slow"): ${plan.slow.join("; ")}`]
    : [];
  if (plan.scope && plan.groups.length === 0)
    stderr.push(`scoped: nothing to commit in ${plan.scope.length} listed path(s)`);
  if (plan.working?.length)
    stderr.push(
      `working: left out ${plan.working.join(", ")} (declared with vibes-flow working; status says who)`,
    );
  if (plan.ignored?.length)
    stderr.push(
      `ignored: an ignore rule hides ${plan.ignored.map((i) => `${i.path} (${i.rule})`).join(", ")}; git will not commit it (plan "ignored")`,
    );
  for (const g of plan.gates.filter((x) => !x.ok && x.outside && !x.inside))
    stderr.push(
      `${g.command}: red only outside the scope (${g.outside!.join(", ")}): another session's, not this pass's`,
    );
  for (const g of plan.gates.filter((x) => !x.ok && x.inside))
    stderr.push(
      `${g.command}: red inside the scope (${g.inside!.join(", ")})${g.outside ? `; also outside it (${g.outside.join(", ")})` : ""}`,
    );
  return { stdout: JSON.stringify(plan, null, 2), stderr };
}

/**
 * Run `body` with anything written to this process's stdout sent to stderr instead: while a plan
 * is made, stdout is kept for the plan JSON alone, whatever a library or a gate prints (the gates'
 * child processes have their output captured; this covers what runs in-process).
 */
export function stdoutToStderr<T>(body: () => T): T {
  const own = Object.getOwnPropertyDescriptor(process.stdout, "write");
  process.stdout.write = ((...args: Parameters<typeof process.stderr.write>) =>
    process.stderr.write(...args)) as typeof process.stdout.write;
  try {
    return body();
  } finally {
    if (own) Object.defineProperty(process.stdout, "write", own);
    else delete (process.stdout as { write?: unknown }).write;
  }
}
