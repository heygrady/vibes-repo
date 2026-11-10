import type { Gate } from "./release-facts.ts";
import { MAIN } from "./release-facts.ts";

/**
 * The version PR's branch: one fixed name, so every run on `main` updates the same PR. CI
 * rewrites it from `main` each time (force-push), so nothing on it is kept but the bumps.
 */
export const VERSION_BRANCH = "chore/version-packages";
export const VERSION_TITLE = "chore(version): version packages";

/** What the release workflow's step on `main` reads before it does anything (`ci.ts`). */
export interface CiInputs {
  /** The branch CI is on (`main` on a push to it). */
  readonly branch: string;
  /** The GitHub stage's gate (an upstream, not opted out, pushing): `release-facts.ts`. */
  readonly github: Gate;
  /** The registry step's gate (`strategy: "registry"` and a `release:destinations` script). */
  readonly registry: Gate;
  /** `<folder>@<version>` for each version with no tag yet: a merged version PR left these. */
  readonly untagged: readonly string[];
  /** One line per package the changesets on `main` would bump (`describePlan`). */
  readonly pending: readonly string[];
  /** The open version PR's number, if there is one. */
  readonly versionPr?: number;
  /** A run by hand (`workflow_dispatch`): publish again even with nothing new to tag. */
  readonly dispatch: boolean;
}

export type VersionPrAction =
  | { readonly action: "open" }
  | { readonly action: "update"; readonly pr: number }
  | { readonly action: "close"; readonly pr: number }
  | { readonly action: "none"; readonly reason: string };

/** What the step does, in its order: tag, publish, push the tags, then the version PR. */
export interface CiPlan {
  readonly tag: Gate;
  readonly publish: Gate;
  readonly versionPr: VersionPrAction;
}

const yes: Gate = { run: true };
const no = (reason: string): Gate => ({ run: false, reason });

/**
 * The decisions, pure. Untagged versions mean a version PR merged: tag them and publish (the tags
 * are pushed only after the registry step, so a failed publish is retried by a rerun). Pending
 * changesets open the version PR, or update the open one; with nothing pending an open one is
 * closed. Both can happen in one run (a feature merged right behind the version PR).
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
    i.pending.length > 0
      ? i.versionPr === undefined
        ? { action: "open" }
        : { action: "update", pr: i.versionPr }
      : i.versionPr === undefined
        ? { action: "none", reason: "no changesets pending" }
        : { action: "close", pr: i.versionPr };
  return { tag, publish, versionPr };
}

/** The version PR's description: what it bumps, and what merging it does. */
export function versionPrBody(pending: readonly string[]): string {
  return [
    "Versions from the changesets on `main`, made by `vibes-publish ci` (the release workflow).",
    "Merging it releases: CI tags each `<folder>@<version>` on its version commit and publishes.",
    "",
    ...pending.map((line) => `- ${line}`),
    "",
    "The workflow's token opened this PR, so CI does not run on it; the bumps are deterministic.",
    "`vibes-flow land` merges it (or `gh pr merge --merge`). CI rewrites this branch on every push",
    "to `main` while changesets are pending.",
    "",
  ].join("\n");
}
