import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { RefusalError } from "../../errors.ts";
import { type OpenPr, RELEASE_WORKFLOW, releaseVerdict, type WorkflowRun } from "./steps.ts";

type Env = NodeJS.ProcessEnv;

/** Run `gh` in `root`; throw with its message when it fails. Returns stdout. */
function gh(root: string, args: readonly string[], env: Env = process.env): string {
  const done = spawnSync("gh", args, { cwd: root, encoding: "utf8", env });
  if (done.error) throw new Error(`gh ${args[0]}: ${done.error.message}`);
  if (done.status !== 0) {
    const why = (done.stderr || done.stdout || "").trim();
    throw new Error(`gh ${args.join(" ")} failed${why ? `: ${why}` : ""}`);
  }
  return done.stdout.trim();
}

const parse = <T>(text: string, what: string): T => {
  try {
    return JSON.parse(text || "null") as T;
  } catch {
    throw new Error(`gh printed something that is not JSON for ${what}`);
  }
};

/**
 * `gh pr merge <n> --merge`: a merge commit, nothing else. Never `--admin` or `--auto`: flow
 * merges only around nothing (docs/run.md, the rules).
 */
export function mergePr(root: string, pr: number, env?: Env): void {
  gh(root, ["pr", "merge", String(pr), "--merge"], env);
}

const RUN_FIELDS = "databaseId,status,conclusion,url,workflowName";

/** The release workflow's runs: on one commit, or (`sha` unset) its recent runs on `main`. */
export function releaseRuns(root: string, sha?: string, env?: Env): WorkflowRun[] {
  const where = sha ? ["--commit", sha] : ["--branch", "main"];
  const out = gh(
    root,
    [
      "run",
      "list",
      "--workflow",
      RELEASE_WORKFLOW,
      ...where,
      "--json",
      RUN_FIELDS,
      "--limit",
      "20",
    ],
    env,
  );
  return parse<WorkflowRun[]>(out, "gh run list") ?? [];
}

/** The repo's open PRs (to find the version PR among them). */
export function openPrs(root: string, env?: Env): OpenPr[] {
  const out = gh(
    root,
    ["pr", "list", "--state", "open", "--json", "number,headRefName,url", "--limit", "100"],
    env,
  );
  return parse<OpenPr[]>(out, "gh pr list") ?? [];
}

export interface WatchOptions {
  readonly env?: Env;
  /** Seconds between looks (default 15) and looks before giving up (default 120: 30 minutes). */
  readonly pollSeconds?: number;
  readonly polls?: number;
  /** Looks for the first run to appear after a merge (default 12: 3 minutes). */
  readonly appearPolls?: number;
}

const sleep = (seconds: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);

/** What the watch found: the release workflow's run on the commit, or none to watch. */
export interface Watched {
  readonly state: "green" | "superseded" | "no-workflow";
  readonly url?: string;
  readonly by?: string;
}

/**
 * Wait for the release workflow's run on `sha` (`releaseVerdict`): it must appear (else
 * `ci-timeout`, the workflow never started) and finish green, or be superseded by a newer run on
 * `main` that did. Red refuses (`workflow-failed`) with the run's URL. A repo without
 * `.github/workflows/release.yml` has nothing to watch. Other workflows on `sha` (CI) are not
 * waited for: the release run is what opens the version PR and publishes.
 */
export function watchRelease(root: string, sha: string, o: WatchOptions = {}): Watched {
  const short = sha.slice(0, 7);
  if (!existsSync(join(root, ".github/workflows", RELEASE_WORKFLOW)))
    return { state: "no-workflow" };
  let seen = 0;
  for (let i = 0; i < (o.polls ?? 120); i++) {
    if (i > 0) sleep(o.pollSeconds ?? 15);
    const onSha = releaseRuns(root, sha, o.env);
    const cancelled = onSha.some((r) => (r.conclusion ?? "").toLowerCase() === "cancelled");
    const v = releaseVerdict(onSha, cancelled ? releaseRuns(root, undefined, o.env) : []);
    if (v.state === "red")
      throw new RefusalError(
        ["workflow-failed"],
        `the ${RELEASE_WORKFLOW} run on ${short} ended ${v.conclusion}: ${v.url ?? "?"}`,
      );
    if (v.state === "green" || v.state === "superseded") return v;
    if (v.state === "none" && seen++ >= (o.appearPolls ?? 12))
      throw new RefusalError(
        ["ci-timeout"],
        `the ${RELEASE_WORKFLOW} workflow never started on ${short}; check Actions, then rerun`,
      );
  }
  throw new RefusalError(
    ["ci-timeout"],
    `the ${RELEASE_WORKFLOW} run on ${short} is still running`,
  );
}
