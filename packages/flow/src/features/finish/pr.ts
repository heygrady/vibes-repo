import { spawnSync } from "node:child_process";

/** Where a branch's PR stands. `merged` and `closed` are final; the open states are the gate. */
export type PrState = "none" | "open-pending" | "open-red" | "open-green" | "merged" | "closed";

export interface PrFacts {
  readonly state: PrState;
  readonly number?: number;
  readonly url?: string;
  /** GitHub's word: MERGEABLE, CONFLICTING or UNKNOWN. */
  readonly mergeable?: string;
  /** Why gh could not answer (not installed, not signed in); the state is then `none`. */
  readonly error?: string;
}

interface Check {
  readonly status?: string;
  readonly conclusion?: string;
  readonly state?: string;
}

interface GhPr {
  readonly state: string;
  readonly mergeable?: string;
  readonly statusCheckRollup?: readonly Check[] | null;
  readonly number?: number;
  readonly url?: string;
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
  const base = { number: pr.number, url: pr.url, mergeable: pr.mergeable };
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
    ["pr", "view", branch, "--json", "state,mergeable,statusCheckRollup,number,url"],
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
    return prFromGh(JSON.parse(done.stdout) as GhPr);
  } catch {
    return { state: "none", error: "gh printed something that is not JSON" };
  }
}
