import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { loadConfig, type RanGate, recordGates, recordSlowTests } from "@heygrady/git-hooks";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { join } from "node:path";
import { RefusalError } from "../../errors.ts";
import { configuredRemote, currentBranch, git, tryGit, withGitMemo } from "../../git.ts";
import { respectLock } from "../ceremony/lock.ts";
import { realShell, type Shell, tail } from "../ceremony/shell.ts";
import {
  type Change,
  changedFiles,
  ignoredInWorkspaces,
  type IgnoredPath,
  refuseMidOperation,
} from "./changes.ts";
import { liveWorking } from "../working/working.ts";
import { gateBlame } from "./blame.ts";
import { type Group, groupChanges } from "./groups.ts";
import { messageProblems } from "./messages.ts";
import { refuseDeadBranch } from "./push-guard.ts";
import { inScope } from "./scope.ts";
import { durationEnv, pytestSlow, slowLines, vitestSlow } from "./slow.ts";

export interface GateResult {
  readonly command: string;
  readonly ok: boolean;
  /** The end of the output of a failing gate; red is reported, not blocking (commit-everything). */
  readonly output?: string;
  /** A scoped plan's failing gate: the files its output names inside the scope. */
  readonly inside?: readonly string[];
  /** A scoped plan's failing gate: the files its output names outside the scope (not this pass's). */
  readonly outside?: readonly string[];
}

/** What `commit --plan` prints and `--apply` reads back (with a `message` on every group). */
export interface CommitPlan {
  readonly version: 1;
  readonly head: string;
  /** The branch it was planned on; `--apply` on another branch is refused (a plan from before a ceremony). */
  readonly branch?: string;
  readonly gates: readonly GateResult[];
  /** Fast-tier tests over a second, slowest first: a warning to name, never red (test-doctor). */
  readonly slow?: readonly string[];
  /** A scoped plan's paths and folders (`--paths`, `--paths-from`): nothing outside them is planned. */
  readonly scope?: readonly string[];
  /** A whole-tree plan: packages left out because someone declared work in them (`vibes-flow working`). */
  readonly working?: readonly string[];
  /** New files under a workspace that an ignore rule hides: git will not commit them (a warning). */
  readonly ignored?: readonly IgnoredPath[];
  readonly groups: readonly Group[];
}

export interface PlanOptions {
  readonly shell?: Shell;
  /** Skip fmt, check and the tests (for a quick plan). */
  readonly gates?: boolean;
  readonly env?: NodeJS.ProcessEnv;
  /** While another process's ceremony holds the tree, wait for it instead of refusing (`--wait`). */
  readonly wait?: boolean;
  /** Seconds between looks while waiting (default 5). */
  readonly pollSeconds?: number;
  /** Minutes before a gate is stopped (default 4 with `paths`, 20 without). */
  readonly gateMinutes?: number;
  /** Progress on stderr: the wait, and each gate as it starts and ends. */
  readonly say?: (line: string) => void;
  /** Plan only these repo-relative paths and folders (`scope.ts`); every other change is left alone. */
  readonly paths?: readonly string[];
}

const GATES: readonly (readonly string[])[] = [["fmt"], ["check"], ["test"]];
/** Check and test run in the ci environment class, as the pre-commit hook runs them (git-hooks). */
const CI = { VIBES_ENV: "ci" } as const;
/**
 * Minutes a gate may run before it is stopped and reported red. A scoped plan's two gates fit in
 * the ten minutes a relay's shell call may take (a stuck test once held a relay for 25 minutes
 * with no output); a whole-tree plan leaves room for a slow repo.
 */
const GATE_MINUTES = { scoped: 4, whole: 20 } as const;

/**
 * Format (always safe), check and test, then the changed paths grouped for the commit agent.
 * Red is reported in `gates` and does not stop the plan: red work is committed as it is. Check
 * and test are recorded as pre-commit's result for this tree (`recordGates`), so `--apply`'s
 * commits do not run them again while the tree is unchanged. Refused while another process's
 * ceremony holds the tree; `wait` blocks until it ends, then plans the tree as it is then, on
 * whatever branch that is. With `paths`, only the changes they name are grouped (either side of a
 * rename) and formatted; check and test still run on the whole tree, as the hooks will, and a
 * failing one names the files its output blames inside and outside the scope (`blame.ts`).
 * Without `paths`, the packages someone declared work in (`vibes-flow working`) are left out.
 */
export function makePlan(root: string, o: PlanOptions = {}): CommitPlan {
  return withGitMemo(() => planCommits(root, o));
}

function planCommits(root: string, o: PlanOptions): CommitPlan {
  refuseMidOperation(root);
  respectLock(root, { wait: o.wait, pollSeconds: o.pollSeconds, say: o.say });
  const shell = o.shell ?? realShell(o.env);
  const scope = o.paths;
  const inPlan = (c: { path: string; from?: string }) =>
    !scope || inScope(scope, c.path) || (c.from !== undefined && inScope(scope, c.from));
  const gates: GateResult[] = [];
  let slow: string[] | undefined;
  const ran: RanGate[] = [];
  const minutes = o.gateMinutes ?? (scope ? GATE_MINUTES.scoped : GATE_MINUTES.whole);
  let stopped = false;
  if (o.gates ?? true) {
    if (scope) gates.push(...formatScope(root, shell, changedFiles(root).filter(inPlan)));
    for (const args of scope ? GATES.slice(1) : GATES) {
      const command = `yarn ${args.join(" ")}`;
      o.say?.(`${command}: running (stopped after ${minutes} min)`);
      const start = performance.now();
      const limit = minutes * 60_000;
      const timed =
        args[0] === "test" ? timedTest(root, shell, o.env ?? process.env, limit) : undefined;
      const done =
        timed?.done ?? shell(root, "yarn", args, args[0] === "fmt" ? undefined : CI, limit);
      if (timed) {
        slow = timed.slow;
        recordSlowTests(root, timed.slow);
      }
      const seconds = (performance.now() - start) / 1000;
      const verdict = done.timedOut
        ? `stopped at ${minutes} min`
        : done.status === 0
          ? "ok"
          : "red";
      o.say?.(`${command}: ${verdict} (${seconds.toFixed(0)} s)`);
      stopped ||= done.timedOut === true;
      ran.push({ command, ok: done.status === 0, output: done.output, seconds });
      gates.push({
        command,
        ok: done.status === 0,
        ...(done.status === 0
          ? {}
          : {
              output: `${done.timedOut ? `stopped at its ${minutes} min limit; the last output:\n` : ""}${tail(done.output)}`,
              ...(scope ? gateBlame(root, scope, done.output) : {}),
            }),
      });
    }
    // a stopped gate has no verdict to reuse
    if (!stopped) seedHookCache(root, ran);
  }
  const head = tryGit(root, ["rev-parse", "--short", "HEAD"]) ?? "";
  const all = groupChanges(root, changedFiles(root).filter(inPlan));
  // A whole-tree pass leaves out the packages someone declared work in; a scope says its own.
  const declared = scope ? [] : liveWorking(root).map((w) => w.pkg);
  const groups = all.filter((g) => !declared.includes(g.id));
  const left = all.filter((g) => declared.includes(g.id)).map((g) => g.id);
  const branch = currentBranch(root);
  const ignored = ignoredInWorkspaces(
    root,
    findWorkspaceDirs(root).map((d) => d.dir),
  ).filter((i) => !scope || inScope(scope, i.path.replace(/\/$/, "")));
  return {
    version: 1,
    head,
    ...(branch ? { branch } : {}),
    gates,
    ...(slow ? { slow } : {}),
    ...(scope ? { scope } : {}),
    ...(left.length ? { working: left } : {}),
    ...(ignored.length ? { ignored } : {}),
    groups,
  };
}

/**
 * A scoped plan formats only its own paths, with the pre-commit hook's formatters (git-hooks
 * `loadConfig`), never `yarn fmt` over others' files. One gate entry per formatter used.
 */
function formatScope(root: string, shell: Shell, changes: readonly Change[]): GateResult[] {
  const present = changes.map((c) => c.path).filter((p) => existsSync(join(root, p)));
  const out: GateResult[] = [];
  for (const { pattern, command } of loadConfig(root).format) {
    const re = new RegExp(pattern);
    const files = present.filter((f) => re.test(f));
    const [cmd, ...args] = command;
    if (!cmd || files.length === 0) continue;
    const done = shell(root, cmd, [...args, ...files]);
    out.push({
      command: `${command.join(" ")} (${files.length} in scope)`,
      ok: done.status === 0,
      ...(done.status === 0 ? {} : { output: tail(done.output) }),
    });
  }
  return out;
}

/**
 * The gate-cache decision (ticket 261204-publish-history-only-versioning, option b): the plan
 * just ran the hook's gates on this tree, so pre-commit reuses them. Best effort: a repo whose
 * hook runs other gates, or a run over its time budget, records nothing and pre-commit runs
 * them as before.
 */
function seedHookCache(root: string, ran: readonly RanGate[]): void {
  try {
    recordGates(root, loadConfig(root), ran);
  } catch {
    // never fails a plan: pre-commit runs the gates itself
  }
}

/** `yarn test`, asking pytest and vitest for their durations, and the tests over a second. */
function timedTest(root: string, shell: Shell, env: NodeJS.ProcessEnv, limit: number) {
  const dir = mkdtempSync(join(tmpdir(), "vibes-flow-durations-"));
  const report = join(dir, "vitest.json");
  try {
    const done = shell(root, "yarn", ["test"], { ...durationEnv(env, report), ...CI }, limit);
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
  /** The environment gh runs in (the merged-PR backstop); tests put a stub first on PATH. */
  readonly env?: NodeJS.ProcessEnv;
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
 * a changed path the plan does not know is left alone (a scoped plan reports as left over only
 * those inside its scope). Before anything is committed: refused
 * while another process's ceremony holds the tree, when the tree has left the plan's branch, and
 * when the push would strand the commits (`push-guard.ts`).
 */
export function applyPlan(root: string, plan: CommitPlan, o: ApplyOptions = {}): ApplyResult {
  return withGitMemo(() => applyCommits(root, plan, o));
}

function applyCommits(root: string, plan: CommitPlan, o: ApplyOptions): ApplyResult {
  refuseMidOperation(root);
  respectLock(root, {
    fix: "plan again once it ends: vibes-flow commit --plan --wait (the tree may be on another branch then)",
  });
  const problems = messageProblems(plan, root);
  if (problems.length > 0) throw new RefusalError(["plan-invalid"], problems.join("; "));
  const here = currentBranch(root);
  if (plan.branch && here !== plan.branch)
    throw new RefusalError(
      ["plan-invalid"],
      `planned on ${plan.branch}, the tree is on ${here ?? "a detached HEAD"} now: plan again`,
    );
  const decision = pushChoice(root, o.push);
  if (decision.push) refuseDeadBranch(root, o.env);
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
  // A declared package's paths, its lockfile included, were left out on purpose: not left over.
  const declared = new Set(
    plan.working?.length
      ? groupChanges(root, changedFiles(root))
          .filter((g) => plan.working!.includes(g.id))
          .flatMap((g) => g.paths)
      : [],
  );
  const leftover = changedFiles(root)
    .map((c) => c.path)
    .filter((p) => !known.has(p) && !declared.has(p) && (!plan.scope || inScope(plan.scope, p)));
  let pushed = false;
  if (decision.push) {
    const remote = configuredRemote(root);
    if (tryGit(root, ["remote", "get-url", remote]) === undefined)
      throw new Error(`no remote named ${remote} to push to (the commits are made)`);
    git(root, ["push", "-q", remote, "HEAD", "--follow-tags"]);
    pushed = true;
  }
  return { committed, skipped, leftover, pushed, pushWhy: decision.why };
}
