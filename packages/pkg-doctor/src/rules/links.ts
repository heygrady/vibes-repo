import type { Finding } from "../finding.ts";
import { findLinks } from "@heygrady/repo-doctor";

/**
 * `cross-repo-link`, a warning that never fails: one per dependency linked to a folder in
 * another repo, so the plan to pin it (`pkg-doctor pin <name>`) stays in view. Links are fine
 * while developing (cross-repo skill); the standard's own tools in vibes-repo are left out.
 */
export function checkLinks(root: string, standard?: string): Finding[] {
  return findLinks(root, standard)
    .filter((l) => l.state === "linked")
    .map((l) => ({
      rule: "cross-repo-link",
      severity: "warning",
      path: ".",
      key: `link ${l.name}`,
      fixable: false,
      message: `${l.name} is linked to ${l.target} (${l.manifest}). Fine while developing; \`pkg-doctor pin ${l.name}\` switches to the published version once the host publishes. A repo with collaborators or GitHub workflows keeps links off main (cross-repo skill).`,
    }));
}
