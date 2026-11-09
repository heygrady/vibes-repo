import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { join } from "node:path";
import { RefusalError } from "../../errors.ts";
import { git, tryGit } from "../../git.ts";
import { realShell, type Shell, tail } from "../ceremony/shell.ts";
import { changedFiles, refuseMidOperation } from "./changes.ts";
import { type Group, groupChanges } from "./groups.ts";
import { messageProblems } from "./messages.ts";
import { durationEnv, pytestSlow, slowLines, vitestSlow } from "./slow.ts";

export interface GateResult {
  readonly command: string;
  readonly ok: boolean;
  /** The end of the output of a failing gate; red is reported, not blocking (commit-everything). */
  readonly output?: string;
}

/** What `commit --plan` prints and `--apply` reads back (with a `message` on every group). */
export interface CommitPlan {
  readonly version: 1;
  readonly head: string;
  readonly gates: readonly GateResult[];
  /** Fast-tier tests over a second, slowest first: a warning to name, never red (test-doctor). */
  readonly slow?: readonly string[];
  readonly groups: readonly Group[];
}

export interface PlanOptions {
  readonly shell?: Shell;
  /** Skip fmt, check and the tests (for a quick plan). */
  readonly gates?: boolean;
  readonly env?: NodeJS.ProcessEnv;
}

const GATES: readonly (readonly string[])[] = [["fmt"], ["check"], ["test"]];

/**
 * Format (always safe), check and test, then the changed paths grouped for the commit agent.
 * Red is reported in `gates` and does not stop the plan: red work is committed as it is.
 */
export function makePlan(root: string, o: PlanOptions = {}): CommitPlan {
  refuseMidOperation(root);
  const shell = o.shell ?? realShell(o.env);
  const gates: GateResult[] = [];
  let slow: string[] | undefined;
  if (o.gates ?? true)
    for (const args of GATES) {
      const timed = args[0] === "test" ? timedTest(root, shell, o.env ?? process.env) : undefined;
      const done = timed?.done ?? shell(root, "yarn", args);
      if (timed) slow = timed.slow;
      gates.push({
        command: `yarn ${args.join(" ")}`,
        ok: done.status === 0,
        ...(done.status === 0 ? {} : { output: tail(done.output) }),
      });
    }
  const head = tryGit(root, ["rev-parse", "--short", "HEAD"]) ?? "";
  const groups = groupChanges(root, changedFiles(root));
  return { version: 1, head, gates, ...(slow ? { slow } : {}), groups };
}

/** `yarn test`, asking pytest and vitest for their durations, and the tests over a second. */
function timedTest(root: string, shell: Shell, env: NodeJS.ProcessEnv) {
  const dir = mkdtempSync(join(tmpdir(), "vibes-flow-durations-"));
  const report = join(dir, "vitest.json");
  try {
    const done = shell(root, "yarn", ["test"], durationEnv(env, report));
    let json: unknown = {};
    try {
      json = JSON.parse(readFileSync(report, "utf8"));
    } catch {
      // no report: the root vite.config.ts does not write one, or vitest did not run
    }
    return { done, slow: slowLines([...pytestSlow(done.output), ...vitestSlow(json, root)]) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * `git commit -- <paths>`. On a case-insensitive checkout git refuses a pathspec commit of a
 * case-only rename ("will not add file alias"); then a plain commit is right, but only when
 * nothing outside the group is staged.
 */
function commitPaths(root: string, message: string, paths: readonly string[]): void {
  try {
    git(root, ["commit", "-q", "-m", message, "--", ...paths]);
  } catch (error) {
    if (!/will not add file alias/.test((error as Error).message)) throw error;
    const mine = new Set(paths.map((p) => p.toLowerCase()));
    const staged = (tryGit(root, ["diff", "--cached", "--name-only"]) ?? "")
      .split("\n")
      .filter(Boolean);
    if (staged.some((p) => !mine.has(p.toLowerCase()))) throw error;
    git(root, ["commit", "-q", "-m", message]);
  }
}

export interface ApplyOptions {
  /** Push HEAD with tags after the commits; by default only when the repo opts in (`pushDecision`). */
  readonly push?: boolean;
}

/**
 * Whether the repo asks its commit pass to push (work-loop `references/choices.md`), and the key
 * that decided it: `vibes.json` `publish.push: true`, or GitHub mode (`publish.prs: true`), unless
 * `publish.remote: "none"` or `publish.push: false` opts out. No `vibes.json`, no push.
 */
export function pushDecision(root: string): { push: boolean; why: string } {
  const publish = vibesConfigOrUndefined(root)?.publish;
  if (!publish) return { push: false, why: "no vibes.json" };
  if (publish.remote === "none") return { push: false, why: 'vibes.json publish.remote "none"' };
  if (publish.push === false) return { push: false, why: "vibes.json publish.push false" };
  if (publish.push === true) return { push: true, why: "vibes.json publish.push" };
  if (publish.prs === true) return { push: true, why: "vibes.json publish.prs (GitHub mode)" };
  return { push: false, why: "vibes.json sets neither publish.push nor publish.prs" };
}

/** The push for this pass: `--push` / `--no-push` when given, else the repo's `pushDecision`. */
export function pushChoice(root: string, flag?: boolean): { push: boolean; why: string } {
  if (flag === undefined) return pushDecision(root);
  return { push: flag, why: flag ? "--push" : "--no-push" };
}

export interface ApplyResult {
  readonly committed: readonly { group: string; commit: string }[];
  /** Groups whose paths had no changes left (a hook or another agent committed them). */
  readonly skipped: readonly string[];
  /** Changed paths that were not in the plan: left for the next pass. */
  readonly leftover: readonly string[];
  readonly pushed: boolean;
  /** Why it pushed or not: the deciding `vibes.json` key, `--push` or `--no-push`. */
  readonly pushWhy: string;
}

/**
 * One `git commit -m <message> -- <paths>` per group, then push HEAD `--follow-tags` when the
 * repo opts in. Hook
 * commits that follow are fine. A path that no longer has changes is dropped from its group, and
 * a changed path the plan does not know is left alone.
 */
export function applyPlan(root: string, plan: CommitPlan, o: ApplyOptions = {}): ApplyResult {
  refuseMidOperation(root);
  const problems = messageProblems(plan);
  if (problems.length > 0) throw new RefusalError(["plan-invalid"], problems.join("; "));
  const committed: { group: string; commit: string }[] = [];
  const skipped: string[] = [];
  for (const g of plan.groups) {
    const live = new Set(changedFiles(root).flatMap((c) => (c.from ? [c.path, c.from] : [c.path])));
    const paths = g.paths.filter((p) => live.has(p));
    if (paths.length === 0) {
      skipped.push(g.id);
      continue;
    }
    // -A so deletions and the old side of a rename are staged; a bare `git add` fails on them.
    // The old side of a staged rename is in neither the index nor the tree: `add` would fail on it.
    const addable = paths.filter(
      (p) => existsSync(join(root, p)) || tryGit(root, ["ls-files", "--", p]),
    );
    git(root, ["add", "-A", "--", ...addable]);
    commitPaths(root, g.message!, paths);
    committed.push({ group: g.id, commit: tryGit(root, ["rev-parse", "--short", "HEAD"]) ?? "" });
  }
  const known = new Set(plan.groups.flatMap((g) => g.paths));
  const leftover = changedFiles(root)
    .map((c) => c.path)
    .filter((p) => !known.has(p));
  const decision = pushChoice(root, o.push);
  let pushed = false;
  if (decision.push) {
    if (tryGit(root, ["remote", "get-url", "origin"]) === undefined)
      throw new Error("no remote named origin to push to (the commits are made)");
    git(root, ["push", "-q", "origin", "HEAD", "--follow-tags"]);
    pushed = true;
  }
  return { committed, skipped, leftover, pushed, pushWhy: decision.why };
}
