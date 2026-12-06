import { spawnSync } from "node:child_process";
import { configuredRemote, rawGit } from "../../git.ts";

/** Where a branch's PR stands. `merged` and `closed` are final; the open states are the gate. */
export type PrState = "none" | "open-pending" | "open-red" | "open-green" | "merged" | "closed";

export interface PrFacts {
  readonly state: PrState;
  readonly number?: number;
  readonly url?: string;
  /** GitHub's word: MERGEABLE, CONFLICTING or UNKNOWN. */
  readonly mergeable?: string;
  /** How many checks the PR has so far (none right after a push). */
  readonly checks?: number;
  /** The URLs of the checks that failed, for a red PR. */
  readonly failing?: readonly string[];
  /**
   * True when the PR's head is not yet the commit last pushed to `<remote>/<branch>`: GitHub has
   * not caught up with the push, so any checks it reports belong to an older commit. The state
   * is then `open-pending`, whatever those older checks say.
   */
  readonly staleHead?: boolean;
  /** The PR's head commit (for a merged PR, the commit that merged). */
  readonly head?: string;
  /** The merge commit of a merged PR. */
  readonly mergeCommit?: string;
  /** A draft PR: it never merges (refusal `draft`). */
  readonly draft?: boolean;
  /** Why gh could not answer (not installed, not signed in); the state is then `none`. */
  readonly error?: string;
}

interface Check {
  readonly status?: string;
  readonly conclusion?: string;
  readonly state?: string;
  readonly name?: string;
  readonly detailsUrl?: string;
  readonly targetUrl?: string;
}

interface GhPr {
  readonly state: string;
  readonly mergeable?: string;
  readonly statusCheckRollup?: readonly Check[] | null;
  readonly number?: number;
  readonly url?: string;
  readonly headRefOid?: string;
  readonly mergeCommit?: { readonly oid?: string } | null;
  readonly isDraft?: boolean;
}

const BAD = new Set([
  "FAILURE",
  "ERROR",
  "CANCELLED",
  "TIMED_OUT",
  "ACTION_REQUIRED",
  "STARTUP_FAILURE",
]);

/** Red wins over pending, pending over green; no checks at all is green. */
export function checksState(
  checks: readonly Check[] | null | undefined,
): "pending" | "red" | "green" {
  let pending = false;
  for (const c of checks ?? []) {
    const verdict = (c.conclusion || c.state || "").toUpperCase();
    if (BAD.has(verdict)) return "red";
    // Check runs carry status + conclusion; commit statuses carry only state.
    if (c.status && c.status.toUpperCase() !== "COMPLETED") pending = true;
    if (!c.status && ["PENDING", "EXPECTED"].includes(verdict)) pending = true;
  }
  return pending ? "pending" : "green";
}

/** The PR state machine over the JSON `gh pr view --json ...` prints. */
export function prFromGh(pr: GhPr): PrFacts {
  const rollup = pr.statusCheckRollup ?? [];
  const failing = rollup
    .filter((c) => BAD.has((c.conclusion || c.state || "").toUpperCase()))
    .map((c) => c.detailsUrl || c.targetUrl || c.name || "(unnamed check)");
  const base = {
    number: pr.number,
    url: pr.url,
    mergeable: pr.mergeable,
    checks: rollup.length,
    ...(failing.length > 0 ? { failing } : {}),
    ...(pr.mergeCommit?.oid ? { mergeCommit: pr.mergeCommit.oid } : {}),
    ...(pr.headRefOid ? { head: pr.headRefOid } : {}),
    ...(pr.isDraft ? { draft: true } : {}),
  };
  const state = pr.state.toUpperCase();
  if (state === "MERGED") return { ...base, state: "merged" };
  if (state === "CLOSED") return { ...base, state: "closed" };
  return { ...base, state: `open-${checksState(pr.statusCheckRollup)}` };
}

/**
 * The PR for a branch, through the `gh` CLI. A branch with no PR is `none`; a `gh` that is
 * missing or fails is `none` with the reason in `error`. Never throws.
 */
export function readPr(
  root: string,
  branch: string,
  env: NodeJS.ProcessEnv = process.env,
): PrFacts {
  const done = spawnSync(
    "gh",
    [
      "pr",
      "view",
      branch,
      "--json",
      "state,mergeable,statusCheckRollup,number,url,headRefOid,mergeCommit,isDraft",
    ],
    { cwd: root, encoding: "utf8", env },
  );
  if (done.error) return { state: "none", error: `gh not available: ${done.error.message}` };
  if (done.status !== 0) {
    const why = done.stderr.trim();
    return /no pull requests? found/i.test(why)
      ? { state: "none" }
      : { state: "none", error: why || "gh failed" };
  }
  try {
    const raw = JSON.parse(done.stdout) as GhPr;
    const facts = prFromGh(raw);
    // A PR asked for by number (`land`) has no tracking ref to compare: only a branch does.
    if (/^\d+$/.test(branch)) return facts;
    const pushed = rawGit(root, [
      "rev-parse",
      "--verify",
      "-q",
      `refs/remotes/${configuredRemote(root)}/${branch}`,
    ]);
    if (
      raw.headRefOid &&
      pushed?.trim() &&
      pushed.trim() !== raw.headRefOid &&
      (facts.state === "open-red" || facts.state === "open-green" || facts.state === "open-pending")
    )
      return { ...facts, state: "open-pending", staleHead: true };
    return facts;
  } catch {
    return { state: "none", error: "gh printed something that is not JSON" };
  }
}
