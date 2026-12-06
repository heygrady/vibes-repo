/**
 * The landing's steps, in order (`vibes-flow land`, docs/run.md): wait for the feature PR's CI,
 * merge it, watch the release workflow's run on the merge when the PR brings versions (it tags
 * and publishes them), then finish locally. One release run per ceremony: the ceremony versions
 * on the PR, so there is no version PR (publish `docs/ci.md`).
 */
export const LAND_STEPS = ["ci", "merge", "release", "finish"] as const;

export type LandStep = (typeof LAND_STEPS)[number];

export const landLabel = (step: LandStep): string => step;

/**
 * The landing as check boxes: `[x]` done, `[ ]` to do, the command that goes on beside the first
 * open step (`yarn vibes-flow land`, or the ceremony's own command when it runs the landing).
 */
export function landProgress(done: readonly string[], command = "yarn vibes-flow land"): string[] {
  let pointed = false;
  return LAND_STEPS.map((step) => {
    const label = landLabel(step);
    if (done.includes(step)) return `[x] ${label}`;
    if (pointed) return `[ ] ${label}`;
    pointed = true;
    return `[ ] ${label.padEnd(9)} <- next: ${command}`;
  });
}

/** The release workflow's file: `release.yml` runs `vibes-publish ci` on every push to `main`. */
export const RELEASE_WORKFLOW = "release.yml";

/** One run as `gh run list --json databaseId,status,conclusion,url,workflowName` prints it. */
export interface WorkflowRun {
  readonly databaseId?: number;
  readonly status?: string;
  readonly conclusion?: string;
  readonly url?: string;
  readonly workflowName?: string;
}

/**
 * Where the release workflow stands for one commit. `superseded`: its run was cancelled because
 * a newer run of the same workflow on `main` queued (the workflow's concurrency group keeps one
 * pending run), and that newer run succeeded; it saw `main` with this commit in it, so its work
 * covers this one.
 */
export type ReleaseVerdict =
  | { readonly state: "none" }
  | { readonly state: "pending"; readonly url?: string }
  | { readonly state: "green"; readonly url?: string }
  | { readonly state: "superseded"; readonly url?: string; readonly by?: string }
  | { readonly state: "red"; readonly url?: string; readonly conclusion: string };

const BAD = new Set(["failure", "cancelled", "timed_out", "action_required", "startup_failure"]);
const lower = (s?: string) => (s ?? "").toLowerCase();
const id = (r: WorkflowRun) => r.databaseId ?? 0;

/**
 * The release workflow's verdict for a commit, from its runs on that commit (`onSha`) and its
 * recent runs on `main` (`onMain`). The newest run on the commit counts (a rerun keeps its id).
 * A cancelled run is superseded when a newer run on `main` succeeded, pending while a newer one
 * is still going, and red when there is no newer run.
 */
export function releaseVerdict(
  onSha: readonly WorkflowRun[],
  onMain: readonly WorkflowRun[] = [],
): ReleaseVerdict {
  const run = [...onSha].sort((a, b) => id(b) - id(a))[0];
  if (!run) return { state: "none" };
  const url = run.url;
  if (lower(run.status) !== "completed") return { state: "pending", url };
  const conclusion = lower(run.conclusion);
  if (conclusion === "cancelled") {
    const newer = onMain.filter((r) => id(r) > id(run));
    const won = newer.find(
      (r) => lower(r.status) === "completed" && lower(r.conclusion) === "success",
    );
    if (won) return { state: "superseded", url, by: won.url };
    if (newer.some((r) => lower(r.status) !== "completed")) return { state: "pending", url };
  }
  return BAD.has(conclusion) ? { state: "red", url, conclusion } : { state: "green", url };
}
