import { findLinks, type Link } from "@heygrady/repo-doctor";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";

/**
 * The repo's cross-repo links as the flow sees them. In a GitHub-mode repo (`vibes.json`
 * `publish.prs`) the standing links to vibes-repo's tools count too: CI cannot resolve a
 * `portal:` to a folder on this machine, so they are pinned for the PR and relinked after.
 * Without PRs nothing reaches CI and they stay exempt.
 */
export function crossRepoLinks(root: string): Link[] {
  const includeStanding = vibesConfigOrUndefined(root)?.publish.prs === true;
  return findLinks(root, undefined, { includeStanding });
}
