import { describe, expect, it } from "vite-plus/test";
import {
  applyVersions,
  ci,
  type CiInputs,
  decideCi,
  planVersions,
  releaseNotes,
  VERSION_BRANCH,
} from "../src/index.ts";
import { commit, remoteRepo, sh, stubGh, write } from "./fixtures.ts";

const run = { run: true } as const;
const base: CiInputs = {
  branch: "main",
  github: run,
  registry: run,
  untagged: [],
  pending: [],
  dispatch: false,
};

describe("the CI decisions", () => {
  it("tags and publishes what a merged PR versioned", () => {
    expect(decideCi({ ...base, untagged: ["web@0.1.0"] })).toEqual({
      version: { run: false, reason: "ciMode is pr-version" },
      tag: run,
      publish: run,
      versionPr: { action: "none", reason: "nothing to version" },
    });
  });

  it("in auto mode, versions pending bumps on main, tags and publishes", () => {
    expect(decideCi({ ...base, ciMode: "auto", pending: ["web 0.0.0 -> 0.1.0"] })).toEqual({
      version: run,
      tag: run,
      publish: run,
      versionPr: { action: "none", reason: "nothing to version" },
    });
    expect(decideCi({ ...base, ciMode: "auto" })).toEqual({
      version: { run: false, reason: "nothing to version" },
      tag: { run: false, reason: "every version is tagged" },
      publish: {
        run: false,
        reason: "nothing new to tag (run the workflow by hand to publish again)",
      },
      versionPr: { action: "none", reason: "nothing to version" },
    });
  });

  it("in manual mode, skips push to main and versions + publishes on workflow_dispatch", () => {
    expect(decideCi({ ...base, ciMode: "manual", pending: ["web 0.0.0 -> 0.1.0"] })).toEqual({
      version: { run: false, reason: "ciMode is manual (run workflow_dispatch to release)" },
      tag: { run: false, reason: "every version is tagged" },
      publish: {
        run: false,
        reason: "nothing new to tag (run the workflow by hand to publish again)",
      },
      versionPr: { action: "none", reason: "nothing to version" },
    });
    expect(
      decideCi({ ...base, ciMode: "manual", dispatch: true, pending: ["web 0.0.0 -> 0.1.0"] }),
    ).toEqual({
      version: run,
      tag: run,
      publish: run,
      versionPr: { action: "none", reason: "nothing to version" },
    });
  });

  it("leaves pending bumps for the next ceremony and opens no version PR", () => {
    expect(decideCi({ ...base, pending: ["web 0.0.0 -> 0.1.0"] }).versionPr).toEqual({
      action: "none",
      reason: "1 bump(s) pending; the next ceremony versions them on its PR",
    });
  });

  it("closes a version PR left open from before, and does nothing else", () => {
    for (const pending of [[], ["web 0.0.0 -> 0.1.0"]]) {
      const p = decideCi({ ...base, pending, versionPr: 7 });
      expect(p.versionPr).toEqual({ action: "close", pr: 7 });
      expect(p.tag.run).toBe(false);
      expect(p.publish).toMatchObject({ run: false, reason: expect.stringContaining("by hand") });
    }
  });

  it("publishes again when run by hand, and follows the registry and github gates", () => {
    expect(decideCi({ ...base, dispatch: true }).publish).toEqual(run);
    const tagsOnly = { run: false, reason: "publish.strategy is tags" } as const;
    expect(decideCi({ ...base, untagged: ["a@1.0.0"], registry: tagsOnly }).publish).toEqual(
      tagsOnly,
    );
    const offline = { run: false, reason: "no upstream" } as const;
    expect(decideCi({ ...base, untagged: ["a@1.0.0"], github: offline })).toMatchObject({
      tag: offline,
      publish: offline,
      versionPr: { action: "none" },
    });
  });

  it("runs on main only", () => {
    expect(() => decideCi({ ...base, branch: "feat/x" })).toThrow(/runs on main/);
  });
});

/** A GitHub-mode repo on main with a bare origin, the vibes.json committed and pushed. */
function githubRepo(strategy = "tags") {
  const w = remoteRepo();
  write(
    w.root,
    "vibes.json",
    JSON.stringify({
      kind: "workbench",
      visibility: "private",
      publish: { strategy, prs: true },
      environments: { local: {} },
    }),
  );
  sh(w.root, "add", ".");
  sh(w.root, "commit", "-q", "-m", "chore(repo): vibes.json");
  sh(w.root, "push", "-q", "origin", "main");
  return w;
}

const quiet = (vars: Record<string, string | undefined>) => ({ vars });

describe("vibes-publish ci, against a bare remote and a stub gh", () => {
  it("with bumps pending on main: opens no version PR, pushes no branch, tags nothing", () => {
    const { root, bare } = githubRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    sh(root, "push", "-q", "origin", "main");
    const before = sh(root, "rev-parse", "HEAD");
    const gh = stubGh();
    expect(ci(root, quiet(gh.vars))).toEqual([
      "tag: no-op: every version is tagged",
      "publish: no-op: publish.strategy is tags",
      "push tags: no-op: nothing was tagged",
      "releases: no-op: nothing was tagged",
      "version PR: no-op: 1 bump(s) pending; the next ceremony versions them on its PR",
    ]);
    expect(sh(root, "rev-parse", "HEAD")).toBe(before);
    expect(sh(bare, "branch", "--list", VERSION_BRANCH)).toBe("");
    expect(sh(bare, "tag", "--list")).toBe("");
    expect(gh.calls().some((c) => c.startsWith("pr create"))).toBe(false);
  });

  it("once a PR that versioned merged: tags its merge commit, publishes, pushes the tags", () => {
    const { root, bare } = githubRepo("registry");
    write(
      root,
      "package.json",
      JSON.stringify({ name: "demo", private: true, scripts: { "release:destinations": "true" } }),
    );
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore(repo): destinations");
    sh(root, "push", "-q", "origin", "main");
    // The ceremony versions on the PR (no tags), and a fix lands on the PR after that.
    sh(root, "switch", "-q", "-c", "feat/a");
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    applyVersions(root, planVersions(root), { tag: false });
    commit(root, "packages/web/a.ts", "a2", "fix(web): fix a");
    sh(root, "switch", "-q", "main");
    sh(root, "merge", "-q", "--no-ff", "-m", "Merge PR", "feat/a");
    sh(root, "push", "-q", "origin", "main");
    const merge = sh(root, "rev-parse", "HEAD");
    const gh = stubGh();
    expect(ci(root, quiet(gh.vars))).toEqual([
      `tag: run (web@0.1.0 at ${merge.slice(0, 7)})`,
      "publish: run (release:destinations)",
      "push tags: run (web@0.1.0 to origin)",
      "releases: run (web@0.1.0 created)",
      "version PR: no-op: nothing to version",
    ]);
    // On the merge commit: the fix after the version step is in the tag, and counts toward no bump.
    expect(sh(bare, "rev-parse", "web@0.1.0^{commit}")).toBe(merge);
    expect(planVersions(root)).toEqual([]);
    expect(gh.calls()).toContain("yarn release:destinations");
    const log = gh.calls().join("\n");
    expect(log).toContain(
      "release create web@0.1.0 --title web@0.1.0 --verify-tag --notes ## 0.1.0 (",
    );
    expect(log).toContain("### Features");
    expect(log).toContain("add a");
    // The tag was pushed before the release was made.
    expect(gh.calls().indexOf("release view web@0.1.0")).toBeLessThan(
      gh.calls().findIndex((c) => c.startsWith("release create")),
    );
  });

  it("a rerun by hand makes no second release; a tag whose release is missing gets one", () => {
    const { root } = githubRepo("tags");
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    commit(root, "packages/store/b.py", "b", "fix(store): fix b");
    applyVersions(root, planVersions(root), { tag: false });
    sh(root, "push", "-q", "origin", "main");
    const first = stubGh();
    ci(root, quiet(first.vars));
    expect(first.calls().filter((c) => c.startsWith("release create"))).toHaveLength(2);
    // Every release exists: nothing is created.
    const again = stubGh({ releases: sh(root, "tag", "--list").split("\n") });
    const done = ci(root, { vars: { ...again.vars, GITHUB_EVENT_NAME: "workflow_dispatch" } });
    expect(done).toContain("releases: no-op: every release exists");
    expect(again.calls().some((c) => c.startsWith("release create"))).toBe(false);
    // One release failed last time: the rerun makes just that one.
    const half = stubGh({ releases: sh(root, "tag", "--list", "store@*").split("\n") });
    const lines = ci(root, { vars: { ...half.vars, GITHUB_EVENT_NAME: "workflow_dispatch" } });
    expect(lines).toContain("releases: run (web@0.1.0 created)");
    expect(half.calls().filter((c) => c.startsWith("release create"))).toHaveLength(1);
  });

  it("makes no release without GitHub mode or when the strategy is none", () => {
    const { root } = githubRepo("none");
    const gh = stubGh();
    expect(ci(root, quiet(gh.vars)).at(-2)).toBe(
      "releases: no-op: publish.strategy does not version",
    );
    expect(gh.calls().some((c) => c.startsWith("release"))).toBe(false);
    const local = remoteRepo();
    sh(local.root, "remote", "remove", "origin");
    const g2 = stubGh();
    const lines = ci(local.root, quiet(g2.vars));
    expect(lines.find((l) => l.startsWith("releases:"))).toMatch(/^releases: no-op: /);
    expect(g2.calls().some((c) => c.startsWith("release"))).toBe(false);
  });

  it("takes a package's notes from its own CHANGELOG, Python included", () => {
    expect(
      releaseNotes(
        "# x\n\n## 1.2.0 (2026-01-02)\n\n### Fixes\n- a\n\n## 1.1.0 (2026-01-01)\n\n- b\n",
        "1.2.0",
      ),
    ).toBe("## 1.2.0 (2026-01-02)\n\n### Fixes\n- a\n");
    expect(releaseNotes("# x\n", "1.2.0")).toBeUndefined();
  });

  it("closes a version PR left open from before", () => {
    const { root } = githubRepo();
    const gh = stubGh({ prList: "7\n" });
    expect(ci(root, quiet(gh.vars)).at(-1)).toBe(
      "version PR: run (closed #7: the next ceremony versions on its PR)",
    );
    expect(gh.calls().some((c) => c.startsWith("pr close 7 --delete-branch"))).toBe(true);
  });

  it("in ciMode auto: versions pending bumps in one [skip ci] commit, tags, publishes, and pushes HEAD + tags", () => {
    const { root, bare } = remoteRepo();
    write(
      root,
      "vibes.json",
      JSON.stringify({
        kind: "library",
        visibility: "public",
        publish: { strategy: "registry", ciMode: "auto", prs: true },
        environments: { local: {} },
      }),
    );
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore(repo): vibes.json auto");
    sh(root, "push", "-q", "origin", "main");
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    commit(root, "packages/store/s.py", "s", "fix(store): fix s");
    sh(root, "push", "-q", "origin", "main");
    const gh = stubGh();
    const lines = ci(root, quiet(gh.vars));
    expect(lines[0]).toMatch(
      /^version: run \(\w+ chore\(release\): publish 2 packages \[skip ci\]\)$/,
    );
    const head = sh(root, "rev-parse", "HEAD");
    expect(sh(bare, "rev-parse", "main")).toBe(head);
    expect(sh(bare, "rev-parse", "web@0.1.0^{commit}")).toBe(head);
    expect(sh(bare, "rev-parse", "store@0.1.0^{commit}")).toBe(head);
    expect(lines).toContain("publish: run (topological npm publish)");
    expect(gh.calls()).toContain(
      "yarn workspaces foreach -Apt --no-private npm publish --tolerate-republish",
    );
    expect(planVersions(root)).toEqual([]);
  });

  it("--dry-run says what it would do and touches nothing", () => {
    const { root, bare } = githubRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    const gh = stubGh();
    expect(ci(root, { ...quiet(gh.vars), dryRun: true })).toEqual([
      "tag: no-op: every version is tagged",
      "publish: no-op: publish.strategy is tags",
      "version PR: no-op: 1 bump(s) pending; the next ceremony versions them on its PR",
    ]);
    expect(sh(bare, "branch", "--list", VERSION_BRANCH)).toBe("");
  });
});
