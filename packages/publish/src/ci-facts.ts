import type { Gate } from "./release-facts.ts";
import { MAIN } from "./release-facts.ts";

/**
 * The version PR's branch, from before the ceremony versioned on its own PR (2026-12-06): CI on
 * `main` opened one per ceremony and rewrote it from `main`. Nothing opens it now; a run on
 * `main` that finds one open closes it, and `vibes-flow land` still merges one left from before.
 */
export const VERSION_BRANCH = "chore/version-packages";

/** What the release workflow's step on `main` reads before it does anything (`ci.ts`). */
export interface CiInputs {
  /** The branch CI is on (`main` on a push to it). */
  readonly branch: string;
  /** The GitHub stage's gate (an upstream, not opted out, pushing): `release-facts.ts`. */
  readonly github: Gate;
  /** The registry step's gate (`strategy: "registry"` and a `release:destinations` script). */
  readonly registry: Gate;
  /** `<folder>@<version>` for each version with no tag yet: a merged PR versioned these. */
  readonly untagged: readonly string[];
  /** One line per package git history on `main` would bump (`describePlan`). */
  readonly pending: readonly string[];
  /** A version PR left open from before (closed: the ceremony versions on its own PR). */
  readonly versionPr?: number;
  /** A run by hand (`workflow_dispatch`): publish again even with nothing new to tag. */
  readonly dispatch: boolean;
}

export type VersionPrAction =
  | { readonly action: "close"; readonly pr: number }
  | { readonly action: "none"; readonly reason: string };

/** What the step does, in its order: tag, publish, push the tags, then close a leftover version PR. */
export interface CiPlan {
  readonly tag: Gate;
  readonly publish: Gate;
  readonly versionPr: VersionPrAction;
}

const yes: Gate = { run: true };
const no = (reason: string): Gate => ({ run: false, reason });

/**
 * The decisions, pure. Untagged versions mean a PR that versioned (the ceremony's version step,
 * on the PR) merged: tag them and publish (the tags are pushed only after the registry step, so a
 * failed publish is retried by a rerun). Bumps still pending on `main` (a PR merged without a
 * ceremony, e.g. Dependabot's) wait for the next ceremony, which versions them on its PR: one
 * release run per ceremony, no version PR. A version PR left open from before is closed.
 */
export function decideCi(i: CiInputs): CiPlan {
  if (i.branch !== MAIN) throw new Error(`vibes-publish ci runs on ${MAIN}, not ${i.branch}`);
  if (!i.github.run) {
    const off = no(i.github.reason);
    return { tag: off, publish: off, versionPr: { action: "none", reason: i.github.reason } };
  }
  const tag = i.untagged.length > 0 ? yes : no("every version is tagged");
  const publish = !i.registry.run
    ? i.registry
    : i.untagged.length > 0 || i.dispatch
      ? yes
      : no("nothing new to tag (run the workflow by hand to publish again)");
  const versionPr: VersionPrAction =
    i.versionPr !== undefined
      ? { action: "close", pr: i.versionPr }
      : {
          action: "none",
          reason:
            i.pending.length > 0
              ? `${i.pending.length} bump(s) pending; the next ceremony versions them on its PR`
              : "nothing to version",
        };
  return { tag, publish, versionPr };
}
