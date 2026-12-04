/** Shared setup for the landing tests: feat/x in a GitHub-mode repo and the stub gh that lands it. */
import { sh, stubGh, templated, write } from "../../fixtures.ts";
import { branchWork, green } from "../ceremony/work.ts";

export const watch = { pollSeconds: 0, polls: 3, appearPolls: 0 };
export const ok = (url: string, databaseId = 1) => ({
  databaseId,
  status: "completed",
  conclusion: "success",
  url,
  workflowName: "Release",
});
export const VERSION = "chore/version-packages";
export const versionPr = {
  number: 22,
  headRefName: VERSION,
  url: "https://github.com/o/r/pull/22",
};

/** The version branch CI would push: one commit on main as it was (empty: the bumps are elsewhere). */
function versionBranch(root: string): void {
  const tree = sh(root, "rev-parse", "origin/main^{tree}");
  const c = sh(root, "commit-tree", tree, "-p", "origin/main", "-m", "chore(version): a@0.2.0");
  sh(root, "push", "-q", "origin", `${c}:refs/heads/${VERSION}`);
}

/** feat/x in a GitHub-mode repo with workflows (so the landing watches them), pushed. */
function buildGithubWork() {
  const w = branchWork();
  write(
    w.root,
    "vibes.json",
    JSON.stringify({
      kind: "workbench",
      visibility: "private",
      publish: { strategy: "tags", prs: true },
      environments: { local: {} },
    }),
  );
  write(w.root, ".github/workflows/ci.yml", "on: pull_request\n");
  write(w.root, ".github/workflows/release.yml", "on: push\n");
  sh(w.root, "add", ".");
  sh(w.root, "commit", "-q", "-m", "chore(repo): GitHub mode");
  sh(w.root, "push", "-q", "origin", "feat/x");
  versionBranch(w.root);
  return w;
}

export const githubWork = templated(buildGithubWork);

/** The stub gh for a green PR #21 on feat/x, green runs, and version PR #22 open. */
export const landing = (bare: string, more: object = {}) =>
  stubGh(green, {
    merge: { branch: "feat/x", bare },
    runs: [ok("https://github.com/o/r/actions/runs/1")],
    open: [versionPr],
    views: { 22: { state: "OPEN", number: 22, mergeable: "MERGEABLE", statusCheckRollup: [] } },
    branches: { 22: VERSION },
    ...more,
  });

export const merges = (calls: string[]) => calls.filter((c) => c.startsWith("pr merge"));
