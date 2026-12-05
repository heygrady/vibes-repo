import { vibesConfigOrUndefined } from "@heygrady/vibes-config";

/**
 * GitHub mode (`vibes.json` `publish.prs`): CI on `main` versions into a version PR and publishes
 * when it merges, and `vibes-flow land` lands a PR end to end. Outside it the ceremony keeps the
 * local path: version on the branch, the CI wait and the merge.
 */
export const githubMode = (root: string): boolean =>
  vibesConfigOrUndefined(root)?.publish.prs === true;

/**
 * The ceremony's default mode outside GitHub mode: it goes through, unless the repo asks for the
 * ready-to-merge checkpoint (`vibes.json` `publish.checkpoint`).
 */
export const defaultMode = (root: string): "through" | "checkpoint" =>
  vibesConfigOrUndefined(root)?.publish.checkpoint === true ? "checkpoint" : "through";
