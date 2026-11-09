import type { Finding } from "../finding.ts";
import { findLinks } from "../links/find.ts";
import { partialLinks } from "../links/ts-set.ts";

/**
 * `cross-repo-link`, a warning that never fails: one per dependency linked to a folder in
 * another repo, so the plan to pin it (`repo-doctor pin <name>`) stays in view. Links are fine
 * while developing (cross-repo skill); the standard's own tools in vibes-repo are left out.
 * Also one per TS link (standing links included) whose `workspace:` dependencies from the same
 * checkout are not linked with it, naming the `link` that links the set.
 */
export function checkLinks(root: string, standard?: string): Finding[] {
  const linked: Finding[] = findLinks(root, standard)
    .filter((l) => l.state === "linked")
    .map((l) => ({
      rule: "cross-repo-link",
      severity: "warning",
      path: ".",
      key: `link ${l.name}`,
      fixable: false,
      message: `${l.name} is linked to ${l.target} (${l.manifest}). Fine while developing; \`repo-doctor pin ${l.name}\` switches to the published version once the host publishes. A repo with collaborators or GitHub workflows keeps links off main (cross-repo skill).`,
    }));
  const partial: Finding[] = partialLinks(root).map((p) => ({
    rule: "cross-repo-link",
    severity: "warning",
    path: ".",
    key: `link-set ${p.name}`,
    fixable: false,
    message: `${p.name} is linked, but its workspace dependencies from the same checkout are not: ${p.missing.join(", ")}. \`yarn\` stops with "Workspace not found"; \`repo-doctor link ${p.dir}\` links the set.`,
  }));
  return [...linked, ...partial];
}
