import { RefusalError, usage } from "../../errors.ts";
import {
  currentBranch,
  flowRemote,
  git,
  headInMain,
  inLinkedWorktree,
  mainRef,
  tryGit,
  withGitMemo,
} from "../../git.ts";
import { respectLock } from "../ceremony/lock.ts";
import { branchOpenLine, clockOf } from "../ceremony/log.ts";
import { commitOwnLine } from "../ceremony/own-commit.ts";
import { branchNameProblem } from "./name.ts";
import { openBranchesElsewhere } from "./open-elsewhere.ts";

export interface BranchResult {
  readonly action: "joined" | "opened";
  readonly branch: string;
  /** Modified tracked files that came along from main (opened only). */
  readonly carried: number;
  /** The day log the BRANCH OPEN line went into (opened only). */
  readonly logFile?: string;
  /** The commit holding that line alone, pushed with the branch when there is a remote (opened only). */
  readonly commit?: string;
}

/** Tracked files with changes; untracked files are not counted (they never block a switch). */
function modifiedTracked(root: string): number {
  const out = tryGit(root, ["status", "--porcelain", "--untracked-files=no"]);
  return out ? out.split("\n").filter(Boolean).length : 0;
}

/**
 * Open or join (work-loop). On a feature branch: join it and change nothing, never switching. On
 * `main`: fetch, cut the branch from `<remote>/main`, commit the BRANCH OPEN line alone
 * (`commitOwnLine`: `docs(devnotes): open <branch>`, trailer `Vibes-Flow: open <branch>`; other
 * sessions' uncommitted lines in the day file stay theirs), then push `-u`. Local-only (no remote,
 * `git.ts` `flowRemote`): cut from the local `main`, no fetch, no push.
 * Refused while another process's ceremony holds the tree (`ceremony/lock.ts`), and on `main`
 * while another hot branch is open (`open-elsewhere.ts`): commit there instead, or pass `force`
 * for a deliberate second branch.
 */
export function openBranch(
  root: string,
  name: string,
  what: string,
  now = new Date(),
  o: { readonly force?: boolean } = {},
): BranchResult {
  return withGitMemo(() => cutBranch(root, name, what, now, o.force === true));
}

function cutBranch(
  root: string,
  name: string,
  what: string,
  now: Date,
  force: boolean,
): BranchResult {
  const problem = branchNameProblem(name);
  if (problem) throw usage(problem);
  if (!what.trim())
    throw usage('say what the branch is for: vibes-flow branch <type>/<slug> "<what>"');
  respectLock(root, {
    fix: "wait for it to end, then rerun: the tree may be on another branch by then",
  });
  const here = currentBranch(root);
  // A linked worktree finishes a landing on a detached main (finish/to-main.ts): that is the
  // start of the next branch, so long as HEAD holds nothing main lacks.
  const fresh = here === undefined && inLinkedWorktree(root) && headInMain(root);
  if (here === undefined && !fresh) throw new RefusalError(["on-main"], "HEAD is detached");
  if (here !== undefined && here !== "main") return { action: "joined", branch: here, carried: 0 };
  if (tryGit(root, ["rev-parse", "-q", "--verify", `refs/heads/${name}`]))
    throw new RefusalError(["branch-exists"], name);
  const remote = flowRemote(root);
  if (remote) git(root, ["fetch", "-q", "--prune", remote]);
  const others = force ? [] : openBranchesElsewhere(root, mainRef(root), remote);
  if (others.length > 0) throw new RefusalError(["branch-open"], others.join(", "));
  const carried = modifiedTracked(root);
  git(root, ["switch", "-q", "-c", name, "--no-track", remote ? `${remote}/main` : "main"]);
  const own = commitOwnLine(
    root,
    branchOpenLine(name, what.trim(), clockOf(now)),
    `docs(devnotes): open ${name}`,
    "open",
    name,
    now,
  );
  if (remote) git(root, ["push", "-q", "-u", remote, name]);
  return { action: "opened", branch: name, carried, logFile: own.logFile, commit: own.sha };
}
