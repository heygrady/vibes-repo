/** What the wait reads: GitHub's head commit for the PR and its mergeability. */
export interface PrView {
  readonly head?: string;
  readonly mergeable?: string;
}

const sleep = (seconds: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);

/**
 * Wait until GitHub has caught up with the push: the PR's head is the pushed commit and its
 * mergeability is no longer `UNKNOWN`. Right after a push GitHub may still answer for the old head
 * (MERGEABLE), then recompute, and a merge in that window is refused (seen 2026-12-03, PR #99).
 * Bounded; on giving up the merge runs anyway and GitHub's own refusal is reported. A read every
 * `pauseSeconds` (2); tests pass 0.
 */
export function waitSettled(
  read: () => PrView,
  sha: string,
  settleSeconds = 60,
  pauseSeconds = 2,
): void {
  const until = Date.now() + settleSeconds * 1000;
  for (;;) {
    const pr = read();
    if (pr.head === sha && pr.mergeable !== "UNKNOWN") return;
    if (Date.now() >= until) return;
    sleep(pauseSeconds);
  }
}

/** GitHub's refusals that mean "not yet" rather than "no": a push it has not settled. */
const TRANSIENT = /not mergeable|Base branch was modified/i;

/** Merge, retrying GitHub's "not yet" refusals (above) until `settleSeconds` have passed. */
export function mergeRetrying(merge: () => void, settleSeconds = 60, pauseSeconds = 5): void {
  const until = Date.now() + settleSeconds * 1000;
  for (;;) {
    try {
      merge();
      return;
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      if (!TRANSIENT.test(why) || Date.now() >= until) throw error;
      sleep(pauseSeconds);
    }
  }
}
