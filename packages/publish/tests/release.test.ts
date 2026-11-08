import { describe, expect, it } from "vite-plus/test";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { release, releaseFacts } from "../src/index.ts";
import { commit, NODE_MANIFEST, sh, tempRepo, write } from "./fixtures.ts";

/** A bare repo as the upstream ("a fake remote"), added as `origin`. */
function withRemote(root: string): string {
  const bare = mkdtempSync(join(tmpdir(), "vibes-publish-remote-"));
  sh(bare, "init", "-q", "--bare", "-b", "main");
  sh(root, "remote", "add", "origin", bare);
  sh(root, "push", "-q", "origin", "main");
  return bare;
}

/**
 * A stub `gh` on PATH: logs its arguments, lists one workflow run (`run`), watches it with
 * `watchExit`, has no PR open, and "merges" a PR by merging the branch into main on the bare
 * remote.
 */
function stubGh(remote: string, run = "42", watchExit = "0") {
  const bin = mkdtempSync(join(tmpdir(), "vibes-publish-gh-"));
  const log = join(bin, "gh.log");
  writeFileSync(log, "");
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh
echo "$*" >> "${log}"
case "$1 $2" in
  "run list") echo "${run}"; exit 0;;
  "run watch") exit ${watchExit};;
  "pr view") exit 1;;
  "pr create") echo "https://github.com/demo/demo/pull/1";;
  "pr checks") exit 0;;
  "pr merge") d=$(mktemp -d); git clone -q "${remote}" "$d" && cd "$d" && git -c user.email=t@e -c user.name=T merge -q --no-ff "origin/$3" -m merge && git push -q origin HEAD:main;;
esac
`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  const vars: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    VIBES_HOOKS: "off",
  };
  delete vars.CI;
  delete vars.GITHUB_ACTIONS;
  delete vars.VIBES_ENV;
  return { vars, calls: () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean) };
}

function vibes(root: string, publish: object, extra: object = {}): void {
  write(
    root,
    "vibes.json",
    JSON.stringify({
      kind: "workbench",
      visibility: "private",
      publish,
      environments: { local: {} },
      ...extra,
    }),
  );
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore(repo): vibes.json");
}

const quiet = { vars: { PATH: process.env.PATH, VIBES_HOOKS: "off" }, polls: 1, pollSeconds: 0 };

describe("the local stage", () => {
  it("tags an untagged version on the commit that set it, once; github and web host no-op", () => {
    const root = tempRepo();
    const set = commit(
      root,
      "packages/web/package.json",
      NODE_MANIFEST.replace("0.0.0", "0.2.0"),
      "chore(version): web@0.2.0",
    );
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    expect(release(root, quiet)).toEqual([
      "local: run",
      "  committed: run (clean tree)",
      "  build: no-op: no root build script",
      "  branch: no-op: on main",
      `  tags: run (tagged web@0.2.0 at ${set.slice(0, 7)})`,
      "  finish: no-op: no local branch to finish",
      "github: no-op: no upstream (git remote origin is not set)",
      "web host: no-op: no app deployment target (vibes.json apps)",
    ]);
    expect(sh(root, "rev-list", "-n1", "web@0.2.0")).toBe(set);
    expect(release(root, quiet)).toContain("  tags: no-op: every version is tagged");
  });

  it("refuses a tree that is not fully committed", () => {
    const root = tempRepo();
    write(root, "loose.txt", "x");
    expect(() => release(root, quiet)).toThrow(/not fully committed/);
  });

  it("with no upstream, merges the branch into main and finishes it", () => {
    const root = tempRepo();
    sh(root, "switch", "-q", "-c", "feat/a");
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    const lines = release(root, quiet);
    expect(lines).toContain("  branch: run (merged feat/a into main)");
    expect(lines).toContain("  finish: run (deleted feat/a)");
    expect(sh(root, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(sh(root, "branch", "--list", "feat/a")).toBe("");
  });
});

describe("the github stage", () => {
  it("is a no-op when vibes.json opts out (publish.remote none), even with a remote", () => {
    const root = tempRepo();
    withRemote(root);
    vibes(root, { strategy: "tags", remote: "none" });
    expect(release(root, quiet)).toContain(
      "github: no-op: vibes.json publish.remote is none: this repo opted out of GitHub",
    );
    expect(releaseFacts(root, true).github.run).toBe(false);
  });

  it("is a no-op without vibes.json unless --push, and with --no-push", () => {
    const root = tempRepo();
    withRemote(root);
    expect(releaseFacts(root).github).toEqual({
      run: false,
      reason: "no vibes.json: no push without --push",
    });
    expect(releaseFacts(root, true).github.run).toBe(true);
    vibes(root, { strategy: "tags" });
    expect(releaseFacts(root).github.run).toBe(true);
    expect(releaseFacts(root, false).github).toEqual({ run: false, reason: "--no-push" });
  });

  it("on main: pushes HEAD and tags, waits for CI, resyncs; CI deploys the web host", () => {
    const root = tempRepo();
    const bare = withRemote(root);
    write(root, ".github/workflows/deploy.yml", "on: push\n");
    vibes(root, { strategy: "tags" }, { apps: { "apps/www": { host: "firebase" } } });
    commit(
      root,
      "packages/web/package.json",
      NODE_MANIFEST.replace("0.0.0", "0.1.0"),
      "chore(version): web@0.1.0",
    );
    const gh = stubGh(bare);
    const lines = release(root, { ...quiet, vars: gh.vars });
    expect(lines).toEqual([
      "local: run",
      "  committed: run (clean tree)",
      "  build: no-op: no root build script",
      "  branch: no-op: on main",
      expect.stringMatching(/^ {2}tags: run \(tagged web@0\.1\.0 at /),
      "github: run (upstream origin)",
      "  pr: no-op: no PR (on main, or the repo does not use PRs)",
      "  push: run (HEAD and tags to origin)",
      "  ci: run (watched 1 run(s), green)",
      "  registry: no-op: publish.strategy is tags",
      "  resync: run (main matches origin)",
      "  finish: no-op: no local branch to finish",
      "web host: run (CI deploys apps/www -> firebase; the github stage waited for it)",
    ]);
    const head = sh(root, "rev-parse", "HEAD");
    expect(sh(bare, "rev-parse", "main")).toBe(head);
    expect(sh(bare, "tag", "--list")).toBe("web@0.1.0");
    expect(gh.calls()).toEqual([
      `run list --commit ${head} --json databaseId --jq .[].databaseId`,
      "run watch 42 --exit-status",
    ]);
  });

  it("stops when CI is red, after the push", () => {
    const root = tempRepo();
    const bare = withRemote(root);
    write(root, ".github/workflows/ci.yml", "on: push\n");
    vibes(root, { strategy: "tags" });
    const gh = stubGh(bare, "7", "1");
    expect(() => release(root, { ...quiet, vars: gh.vars })).toThrow(/gh run watch 7/);
    expect(sh(bare, "rev-parse", "main")).toBe(sh(root, "rev-parse", "HEAD"));
  });

  it("does not wait on itself in CI", () => {
    const root = tempRepo();
    const bare = withRemote(root);
    write(root, ".github/workflows/ci.yml", "on: push\n");
    vibes(root, { strategy: "tags" });
    const gh = stubGh(bare);
    const lines = release(root, { ...quiet, vars: { ...gh.vars, GITHUB_ACTIONS: "true" } });
    expect(lines).toContain("  ci: no-op: running in CI");
    expect(lines).toContain("  resync: no-op: running in CI");
    expect(gh.calls()).toEqual([]);
  });

  it("from a branch in a PR repo: push, PR, CI, merge, resync main, finish the branch", () => {
    const root = tempRepo();
    const bare = withRemote(root);
    write(root, ".github/workflows/ci.yml", "on: pull_request\n");
    vibes(root, { strategy: "tags", prs: true });
    sh(root, "push", "-q", "origin", "main");
    sh(root, "switch", "-q", "-c", "feat/b");
    commit(root, "packages/web/b.ts", "b", "feat(web): b");
    const gh = stubGh(bare);
    expect(release(root, { ...quiet, vars: gh.vars })).toEqual([
      "local: run",
      "  committed: run (clean tree)",
      "  build: no-op: no root build script",
      "  branch: no-op: feat/b goes through its PR (github)",
      "  tags: no-op: tagged on main after the PR merges (github)",
      "github: run (upstream origin)",
      "  push: run (feat/b to origin)",
      "  pr: run (opened https://github.com/demo/demo/pull/1)",
      "  ci: run (checks green)",
      "  merge: run (merge commit)",
      "  resync: run (main pulled from origin)",
      "  finish: run (deleted feat/b)",
      "  tags: no-op: no version commit came with the PR",
      "  registry: no-op: nothing was tagged",
      "web host: no-op: no app deployment target (vibes.json apps)",
    ]);
    expect(sh(root, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "main"));
    expect(sh(root, "log", "-1", "--format=%s", "HEAD^2")).toBe("feat(web): b");
  });

  it("refuses a PR branch that holds a link to another repo", () => {
    const root = tempRepo();
    const bare = withRemote(root);
    write(root, ".github/workflows/ci.yml", "on: pull_request\n");
    vibes(root, { strategy: "tags", prs: true });
    write(
      root,
      "package.json",
      JSON.stringify({ name: "demo", resolutions: { x: "portal:/elsewhere/x" } }),
    );
    sh(root, "add", "-A");
    sh(root, "commit", "-q", "-m", "chore(repo): link");
    sh(root, "push", "-q", "origin", "main");
    sh(root, "switch", "-q", "-c", "feat/c");
    const gh = stubGh(bare);
    expect(() => release(root, { ...quiet, vars: gh.vars })).toThrow(/pin first.*x -> portal:/s);
  });

  it("after the merge, pushes the version tags that rode in the PR", () => {
    const root = tempRepo();
    const bare = withRemote(root);
    write(root, ".github/workflows/ci.yml", "on: pull_request\n");
    vibes(root, { strategy: "tags", prs: true });
    sh(root, "push", "-q", "origin", "main");
    sh(root, "switch", "-q", "-c", "feat/d");
    commit(root, "packages/web/d.ts", "d", "chore(version): web@0.1.0");
    sh(root, "tag", "-a", "web@0.1.0", "-m", "web@0.1.0");
    const gh = stubGh(bare);
    const lines = release(root, { ...quiet, vars: gh.vars });
    expect(lines).toContain("  tags: run (web@0.1.0)");
    expect(lines).toContain("  push tags: run (1 to origin)");
    expect(sh(bare, "tag", "--list")).toBe("web@0.1.0");
  });

  it("reports tags pushed before the PR as such, not as nothing to tag", () => {
    const root = tempRepo();
    const bare = withRemote(root);
    write(root, ".github/workflows/ci.yml", "on: pull_request\n");
    write(root, ".github/workflows/publish.yml", "on:\n  push:\n    tags: ['*@*']\n");
    write(
      root,
      "package.json",
      JSON.stringify({ name: "demo", scripts: { "release:destinations": "true" } }),
    );
    vibes(root, { strategy: "registry", prs: true });
    sh(root, "push", "-q", "origin", "main");
    sh(root, "switch", "-q", "-c", "feat/e");
    commit(root, "packages/web/e.ts", "e", "chore(version): web@0.1.0");
    sh(root, "tag", "-a", "web@0.1.0", "-m", "web@0.1.0");
    sh(root, "push", "-q", "origin", "feat/e", "--follow-tags");
    const gh = stubGh(bare);
    const lines = release(root, { ...quiet, vars: gh.vars });
    expect(lines).toContain("  tags: no-op: already pushed before the PR (web@0.1.0)");
    expect(lines).toContain("  registry: no-op: CI publishes on the tag push");
    expect(lines.join("\n")).not.toContain("no version commit came with the PR");
  });
});
