import type { CiMode } from "@heygrady/vibes-config";
import type { Gate } from "./release-facts.ts";
import { MAIN } from "./release-facts.ts";

/**
 * The version PR's branch, from before ADR 0004: CI on `main` opened one per ceremony. Nothing
 * opens it now; a run on `main` that finds one open closes it.
 */
export const VERSION_BRANCH = "chore/version-packages";

/** What the release workflow's step on `main` reads before it does anything (`ci.ts`). */
export interface CiInputs {
  /** The branch CI is on (`main` on a push to it). */
  readonly branch: string;
  /** `"pr-version"` (default, ADR 0004) or `"auto"` (version & publish on push to main). */
  readonly ciMode?: CiMode;
  /** The GitHub stage's gate (an upstream, not opted out, pushing): `release-facts.ts`. */
  readonly github: Gate;
  /** The registry step's gate (`strategy: "registry"` and GitHub gate met). */
  readonly registry: Gate;
  /** `<folder>@<version>` for each version with no tag yet: a merged PR versioned these. */
  readonly untagged: readonly string[];
  /** One line per package git history on `main` would bump (`describePlan`). */
  readonly pending: readonly string[];
  /** A version PR left open from before (closed: replaced by pr-version / auto). */
  readonly versionPr?: number;
  /** A run by hand (`workflow_dispatch`): publish again even with nothing new to tag. */
  readonly dispatch: boolean;
}

export type VersionPrAction =
  | { readonly action: "close"; readonly pr: number }
  | { readonly action: "none"; readonly reason: string };

/** What the step does, in its order: version (auto only), tag, publish, push, then close leftover version PR. */
export interface CiPlan {
  readonly version: Gate;
  readonly tag: Gate;
  readonly publish: Gate;
  readonly versionPr: VersionPrAction;
}

const yes: Gate = { run: true };
const no = (reason: string): Gate => ({ run: false, reason });

/**
 * The decisions, pure:
 * - `pr-version` (default, ADR 0004): untagged versions came from a PR that versioned locally;
 *   tag them on the merge commit and publish. Pending bumps wait for the next ceremony.
 * - `auto`: pending bumps on `main` are versioned in one `[skip ci]` commit, tagged, published,
 *   and pushed back to `main` with their tags. Nothing pending and nothing untagged is a no-op.
 */
export function decideCi(i: CiInputs): CiPlan {
  if (i.branch !== MAIN) throw new Error(`vibes-publish ci runs on ${MAIN}, not ${i.branch}`);
  if (!i.github.run) {
    const off = no(i.github.reason);
    return {
      version: off,
      tag: off,
      publish: off,
      versionPr: { action: "none", reason: i.github.reason },
    };
  }
  const mode = i.ciMode ?? "pr-version";
  const version =
    mode === "auto"
      ? i.pending.length > 0
        ? yes
        : no("nothing to version")
      : mode === "manual"
        ? i.dispatch && i.pending.length > 0
          ? yes
          : no(
              i.dispatch
                ? "nothing to version"
                : "ciMode is manual (run workflow_dispatch to release)",
            )
        : no("ciMode is pr-version");
  const willTag = i.untagged.length > 0 || version.run;
  const tag = willTag ? yes : no("every version is tagged");
  const publish = !i.registry.run
    ? i.registry
    : willTag || i.dispatch
      ? yes
      : no("nothing new to tag (run the workflow by hand to publish again)");
  const versionPr: VersionPrAction =
    i.versionPr !== undefined
      ? { action: "close", pr: i.versionPr }
      : {
          action: "none",
          reason:
            mode !== "pr-version" || i.pending.length === 0
              ? "nothing to version"
              : `${i.pending.length} bump(s) pending; the next ceremony versions them on its PR`,
        };
  return { version, tag, publish, versionPr };
}
