import { vibesConfigOrUndefined } from "@heygrady/vibes-config";

/**
 * GitHub mode (`vibes.json` `publish.prs`): CI on `main` versions into a version PR and publishes
 * when it merges, and `vibes-flow land` lands a PR end to end. Outside it the ceremony keeps the
 * local path: version on the branch, the CI wait and the `--merge` checkpoint.
 */
export const githubMode = (root: string): boolean =>
  vibesConfigOrUndefined(root)?.publish.prs === true;
