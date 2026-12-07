import { existsSync } from "node:fs";
import { join } from "node:path";
import { RefusalError } from "../../errors.ts";
import { type PrFacts, readPr } from "./pr.ts";

/** `draft`: refused outright, before any wait or merge (a draft never merges). */
export function refuseDraft(n: number | undefined): never {
  throw new RefusalError(["draft"], `PR #${n ?? "?"} is a draft; drafts never merge`);
}

export interface WaitOptions {
  readonly env?: NodeJS.ProcessEnv;
  /** Seconds between looks (default 15) and how many looks before giving up (default 240: an hour). */
  readonly pollSeconds?: number;
  readonly polls?: number;
  /** Looks to wait for the first check to be reported after a push (default 12). */
  readonly emptyPolls?: number;
  /** Seconds to let GitHub settle after the done-line push before and while merging (default 60). */
  readonly settleSeconds?: number;
  /** Said after the failing checks on red: how to fix and resume (the landing's). */
  readonly redHint?: string;
}

const sleep = (seconds: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);

/**
 * Wait for the PR's checks. A draft refuses at once (`draft`). Green returns; red refuses naming each failing check's URL; a PR
 * that merged or closed meanwhile is an error. A repo with workflows and no checks yet is given a
 * few looks (right after a push GitHub has not registered them). A PR whose head is not yet the
 * pushed commit (`staleHead`) is waited on, bounded the same way, never read for its old checks.
 */
export function waitForChecks(root: string, branch: string, o: WaitOptions = {}): PrFacts {
  const workflows = existsSync(join(root, ".github/workflows"));
  let empty = 0;
  let stale = 0;
  for (let i = 0; i < (o.polls ?? 240); i++) {
    const pr = readPr(root, branch, o.env);
    if (pr.error) throw new Error(`cannot read the PR: ${pr.error}`);
    if (pr.draft && pr.state.startsWith("open")) refuseDraft(pr.number);
    // GitHub still shows the head before our push: its checks are the old commit's. Wait, bounded.
    if (pr.staleHead && stale++ >= (o.emptyPolls ?? 12))
      throw new RefusalError(
        ["ci-timeout"],
        "GitHub still shows the PR at an older commit than the one pushed",
      );
    if (pr.staleHead) {
      sleep(o.pollSeconds ?? 15);
      continue;
    }
    if (pr.state === "open-red")
      throw new RefusalError(
        ["red-ci"],
        `failing: ${(pr.failing ?? []).join(", ")}${o.redHint ? `; ${o.redHint}` : ""}`,
      );
    if (pr.state === "merged" || pr.state === "closed" || pr.state === "none")
      throw new Error(`the PR for ${branch} is ${pr.state}, not open`);
    if (
      pr.state === "open-green" &&
      !(workflows && pr.checks === 0 && empty++ < (o.emptyPolls ?? 12))
    )
      return pr;
    sleep(o.pollSeconds ?? 15);
  }
  throw new RefusalError(["ci-timeout"]);
}
