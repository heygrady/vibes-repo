/** Shared setup for the ceremony tests: a feature branch pushed to a bare remote, and a stub gh. */
import { join } from "node:path";
import type { Shell } from "../../../src/features/ceremony/shell.ts";
import { commit, sh, stubGh, tempRepo, write } from "../../fixtures.ts";

export const now = new Date(2026, 10, 8, 16, 0);
export const ok = { status: "COMPLETED", conclusion: "SUCCESS" };
export const green = {
  state: "OPEN",
  number: 21,
  url: "https://github.com/o/r/pull/21",
  mergeable: "MERGEABLE",
  statusCheckRollup: [ok],
};
export const passing: Shell = () => ({ status: 0, output: "" });
export const fast = { pollSeconds: 0, polls: 3, emptyPolls: 0 };
export const logFile = (root: string) => join(root, ".devnotes/log/2026-11-08.md");

export const TEMPLATE =
  "<!-- note -->\n\n## Summary\n\nWhat this does.\n\n## Changes\n\n- Area: what.\n\n## Validation\n\n- [ ] checks\n\n## Gates touched\n\nNone.\n\n## Artifacts and cross-repo links\n\nNone.\n";

/** feat/x with a BRANCH OPEN line, a PR template, one feature commit, pushed. */
export function branchWork() {
  const { root, bare } = tempRepo();
  write(root, ".github/pull_request_template.md", TEMPLATE);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: template");
  sh(root, "push", "-q", "origin", "main");
  sh(root, "switch", "-q", "-c", "feat/x");
  write(
    root,
    ".devnotes/log/2026-11-08.md",
    "# 2026-11-08\n\n- BRANCH OPEN: feat/x, make the thing, 09:00; agents commit here, release ceremony announced before merge.\n",
  );
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "docs(devnotes): open feat/x");
  commit(root, "a.txt", "a", "feat(a): add the thing");
  sh(root, "push", "-q", "-u", "origin", "feat/x");
  return { root, bare };
}

export const stub = (bare: string, extra: object = {}) =>
  stubGh(undefined, { created: green, merge: { branch: "feat/x", bare }, ...extra });

/** feat/x with a kept changeset that makes @d/a a pending minor bump. */
export function withPending() {
  const w = branchWork();
  write(w.root, "package.json", `{ "name": "demo", "private": true }\n`);
  write(w.root, ".changeset/config.json", "{}\n");
  write(w.root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.1.0" }\n`);
  sh(w.root, "add", ".");
  sh(w.root, "commit", "-q", "-m", "chore: init a");
  commit(w.root, "packages/a/x.ts", "x", "feat(a): add x");
  sh(w.root, "push", "-q", "origin", "feat/x");
  return w;
}
