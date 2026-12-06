/** The status check `main` requires: `ci.yml`'s one job (the work loop's CI contract). */
export const REQUIRED_CHECK = "check-test";

/** The GitHub App token action the release workflow mints the version PR's token with. */
export const APP_TOKEN_ACTION = "actions/create-github-app-token";

/** A workflow's text without its comments, so a job or step named only in prose does not count. */
export function stripComments(text: string): string {
  return text
    .split("\n")
    .map((l) => l.replace(/(^|\s)#.*$/, ""))
    .join("\n");
}

/** A workflow that mints a GitHub App token (`actions/create-github-app-token`). */
export const mintsAppToken = (text: string): boolean =>
  stripComments(text).includes(`${APP_TOKEN_ACTION}@`);

/** A workflow that runs on pull requests and has a `check-test` job. */
const runsCheckOnPrs = (text: string): boolean => {
  const t = stripComments(text);
  return /\bpull_request\b/.test(t) && new RegExp(`^ {2}${REQUIRED_CHECK}:\\s*$`, "m").test(t);
};

export interface WantedChecks {
  /** The status checks the "main by PR only" ruleset requires. */
  readonly checks: readonly string[];
  /** Why none is required, when none is. */
  readonly why?: string;
}

/**
 * The checks `main` requires, from the repo's workflows: `check-test` when a workflow runs it on
 * pull requests. Where a version PR comes (`changesets/action`; GitHub mode has none since ADR
 * 0004: the ceremony versions on its own PR), only when a workflow mints a GitHub App token for
 * it: a PR opened with `GITHUB_TOKEN` never runs its checks, so a required one would block it for
 * good.
 */
export function wantedChecks(ctx: {
  readonly prs: boolean;
  readonly versionPr: boolean;
  readonly workflows: ReadonlyMap<string, string>;
}): WantedChecks {
  const texts = [...ctx.workflows.values()];
  if (!texts.some(runsCheckOnPrs))
    return { checks: [], why: `no workflow runs a ${REQUIRED_CHECK} job on pull requests` };
  if (ctx.versionPr && !texts.some(mintsAppToken))
    return {
      checks: [],
      why: `the version PR is opened with GITHUB_TOKEN (no ${APP_TOKEN_ACTION} step), so its checks never run`,
    };
  return { checks: [REQUIRED_CHECK] };
}
