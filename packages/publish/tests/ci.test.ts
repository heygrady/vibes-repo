import { describe, expect, it } from "vite-plus/test";
import { ci, type CiInputs, decideCi, releaseNotes, VERSION_BRANCH } from "../src/index.ts";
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
  it("tags and publishes what a merged version PR left untagged", () => {
    expect(decideCi({ ...base, untagged: ["web@0.1.0"] })).toEqual({
      tag: run,
      publish: run,
      versionPr: { action: "none", reason: "nothing to version" },
    });
  });

  it("opens the version PR for pending changesets, or updates the open one", () => {
    expect(decideCi({ ...base, pending: ["web 0.0.0 -> 0.1.0"] }).versionPr).toEqual({
      action: "open",
    });
    expect(decideCi({ ...base, pending: ["web 0.0.0 -> 0.1.0"], versionPr: 7 }).versionPr).toEqual({
      action: "update",
      pr: 7,
    });
  });

  it("closes an open version PR when nothing is pending, and does nothing else", () => {
    const p = decideCi({ ...base, versionPr: 7 });
    expect(p.versionPr).toEqual({ action: "close", pr: 7 });
    expect(p.tag.run).toBe(false);
    expect(p.publish).toMatchObject({ run: false, reason: expect.stringContaining("by hand") });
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
  it("rewrites the version branch from main and opens its PR; main and the tags are untouched", () => {
    const { root, bare } = githubRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    sh(root, "push", "-q", "origin", "main");
    const before = sh(root, "rev-parse", "HEAD");
    const gh = stubGh();
    const lines = ci(root, quiet(gh.vars));
    expect(lines).toEqual([
      "tag: no-op: every version is tagged",
      "publish: no-op: publish.strategy is tags",
      "push tags: no-op: nothing was tagged",
      "releases: no-op: nothing was tagged",
      "version PR: run (opened https://github.com/demo/demo/pull/1: 1 version commit(s))",
    ]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(before);
    expect(sh(bare, "log", "-1", "--format=%s", VERSION_BRANCH)).toBe("chore(version): web@0.1.0");
    expect(sh(bare, "tag", "--list")).toBe("");
    expect(sh(root, "tag", "--list")).toBe("");
    const create = gh.calls().find((c) => c.startsWith("pr create"));
    expect(create).toContain(`--head ${VERSION_BRANCH}`);
    expect(create).toContain("--base main");
  });

  it("updates the open version PR rather than opening another", () => {
    const { root, bare } = githubRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    const gh = stubGh({ prList: "7\n" });
    expect(ci(root, quiet(gh.vars)).at(-1)).toBe(
      "version PR: run (updated #7: 1 version commit(s))",
    );
    expect(gh.calls().some((c) => c.startsWith("pr create"))).toBe(false);
    expect(gh.calls().some((c) => c.startsWith("pr edit 7"))).toBe(true);
    expect(sh(bare, "log", "-1", "--format=%s", VERSION_BRANCH)).toBe("chore(version): web@0.1.0");
  });

  it("once the version PR merged: tags the version commit, publishes, pushes the tags", () => {
    const { root, bare } = githubRepo("registry");
    write(
      root,
      "package.json",
      JSON.stringify({ name: "demo", private: true, scripts: { "release:destinations": "true" } }),
    );
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore(repo): destinations");
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    sh(root, "push", "-q", "origin", "main");
    ci(root, quiet(stubGh().vars));
    // The owner merges the version PR (a merge commit, as gh pr merge --merge makes).
    sh(root, "fetch", "-q", "origin");
    sh(root, "merge", "-q", "--no-ff", "-m", "Merge version PR", `origin/${VERSION_BRANCH}`);
    sh(root, "push", "-q", "origin", "main");
    const versionCommit = sh(root, "rev-parse", "HEAD^2");
    const gh = stubGh();
    const lines = ci(root, quiet(gh.vars));
    expect(lines).toEqual([
      `tag: run (web@0.1.0 at ${versionCommit.slice(0, 7)})`,
      "publish: run (release:destinations)",
      "push tags: run (web@0.1.0 to origin)",
      "releases: run (web@0.1.0 created)",
      "version PR: no-op: nothing to version",
    ]);
    expect(sh(bare, "rev-parse", "web@0.1.0^{commit}")).toBe(versionCommit);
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
    sh(root, "push", "-q", "origin", "main");
    ci(root, quiet(stubGh().vars));
    sh(root, "fetch", "-q", "origin");
    sh(root, "merge", "-q", "--no-ff", "-m", "Merge version PR", `origin/${VERSION_BRANCH}`);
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

  it("closes a version PR left open with nothing pending", () => {
    const { root } = githubRepo();
    const gh = stubGh({ prList: "7\n" });
    expect(ci(root, quiet(gh.vars)).at(-1)).toBe("version PR: run (closed #7: nothing to version)");
    expect(gh.calls().some((c) => c.startsWith("pr close 7 --delete-branch"))).toBe(true);
  });

  it("--dry-run says what it would do and touches nothing", () => {
    const { root, bare } = githubRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    const gh = stubGh();
    expect(ci(root, { ...quiet(gh.vars), dryRun: true })).toEqual([
      "tag: no-op: every version is tagged",
      "publish: no-op: publish.strategy is tags",
      "version PR: run (open it)",
    ]);
    expect(sh(bare, "branch", "--list", VERSION_BRANCH)).toBe("");
  });
});
