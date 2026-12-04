import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { applyVersions, describePlan, planVersions } from "../src/index.ts";
import { commit, read, sh, tempRepo, write } from "./fixtures.ts";

const DATE = { date: "2026-11-06" };

describe("the version step", () => {
  it("plans each package's next version from its commits and changeset files", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "fix(web): a");
    commit(
      root,
      ".changeset/python/brave.md",
      "---\nstore: patch\n---\n\nHand note.\n",
      "docs: add a changeset",
    );
    expect(planVersions(root).map(describePlan)).toEqual([
      "store 0.0.0 -> 0.0.1 (patch) from 1 changeset file(s)",
      "web 0.0.0 -> 0.1.0 (minor) from 1 commit(s) since the start",
    ]);
  });

  it("applies a hand-written override in the flat folder, whatever the language or its name", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "fix(web): a");
    // Named as an old kept file would be, but hand-written: it is read (ADR 0003).
    write(root, ".changeset/web.md", '---\n"@demo/web": major\n---\n\nWeb goes to 1.0.0.\n');
    write(root, ".changeset/store-one.md", "---\nstore: minor\n---\n\nStore note.\n");
    expect(planVersions(root).map(describePlan)).toEqual([
      "store 0.0.0 -> 0.1.0 (minor) from 1 changeset file(s)",
      "web 0.0.0 -> 1.0.0 (major) from 1 commit(s) since the start, 1 changeset file(s)",
    ]);
  });

  it("refuses a changeset for a package that does not exist", () => {
    const root = tempRepo();
    write(root, ".changeset/odd.md", '---\n"@demo/nope": patch\n---\n\nx\n');
    expect(() => planVersions(root)).toThrow(/no workspace is named @demo\/nope/);
  });

  it("bumps, writes the CHANGELOG, uses up the changesets, commits and tags each package", () => {
    const root = tempRepo();
    const a = commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    // A kept changeset the old post-commit hook committed (a branch from before ADR 0003).
    commit(
      root,
      ".changeset/web.md",
      `---\n"@demo/web": minor\n---\n\nCommits to packages/web since the start, kept by vibes-publish:\n\n- feat(web): add a (${a.slice(0, 7)})\n`,
      "chore(web): update changeset",
    );
    commit(root, "packages/store/s.py", "s", "fix(store): s");
    const lines = applyVersions(root, planVersions(root), DATE);
    expect(lines.map((l) => l.replace(/^\w+ /, ""))).toEqual([
      "chore(version): store@0.1.0, tagged",
      "chore(version): web@0.1.0, tagged",
    ]);
    expect(read(root, "packages/web/package.json")).toContain('"version": "0.1.0"');
    expect(read(root, "packages/store/pyproject.toml")).toContain(
      'version = "0.1.0"\n\n[tool.x]\nversion = "9"',
    );
    expect(read(root, "packages/web/CHANGELOG.md")).toBe(
      `# @demo/web\n\n## 0.1.0 (2026-11-06)\n\n### Features\n\n- feat(web): add a (${a.slice(0, 7)})\n`,
    );
    expect(existsSync(join(root, ".changeset/web.md"))).toBe(false);
    expect(sh(root, "tag", "--list")).toBe("store@0.1.0\nweb@0.1.0");
    expect(sh(root, "show", "--name-only", "--format=%s", "web@0.1.0^{commit}")).toBe(
      "chore(version): web@0.1.0\n\n.changeset/web.md\npackages/web/CHANGELOG.md\npackages/web/package.json",
    );
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(planVersions(root)).toEqual([]);
  });

  it("patches the published dependents of a bumped package and says which dependency moved", () => {
    const root = tempRepo();
    const manifest = (name: string, deps: string) =>
      `{\n  "name": "@demo/${name}",\n  "version": "1.2.3",\n  ${deps}\n}\n`;
    write(
      root,
      "packages/cli/package.json",
      manifest("cli", `"dependencies": { "@demo/web": "workspace:*" }`),
    );
    write(
      root,
      "packages/kit/package.json",
      manifest("kit", `"peerDependencies": { "@demo/cli": "workspace:^" }`),
    );
    write(
      root,
      "packages/dev/package.json",
      manifest("dev", `"devDependencies": { "@demo/web": "workspace:*" }`),
    );
    write(
      root,
      "packages/lab/pyproject.toml",
      `[project]\nname = "lab"\nversion = "0.3.0"\ndependencies = ["store>=0.1"]\n`,
    );
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore: more packages");
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    commit(root, "packages/store/s.py", "s", "fix(store): s");
    expect(planVersions(root).map(describePlan)).toEqual([
      "web 0.0.0 -> 0.1.0 (minor) from 1 commit(s) since the start",
      "cli 1.2.3 -> 1.2.4 (patch) from dependency bumps: web 0.1.0",
      "kit 1.2.3 -> 1.2.4 (patch) from dependency bumps: cli 1.2.4",
      "store 0.0.0 -> 0.1.0 (minor) from 1 commit(s) since the start",
      "lab 0.3.0 -> 0.3.1 (patch) from dependency bumps: store 0.1.0",
    ]);
    applyVersions(root, planVersions(root), DATE);
    expect(read(root, "packages/kit/CHANGELOG.md")).toBe(
      "# @demo/kit\n\n## 1.2.4 (2026-11-06)\n\n### Notes\n\n- Dependency bumps: cli 1.2.4\n",
    );
    expect(sh(root, "tag", "--list").split("\n")).toEqual([
      "cli@1.2.4",
      "kit@1.2.4",
      "lab@0.3.1",
      "store@0.1.0",
      "web@0.1.0",
    ]);
    expect(sh(root, "merge-base", "--is-ancestor", "web@0.1.0", "cli@1.2.4")).toBe("");
    expect(planVersions(root)).toEqual([]);
  });

  it("refuses to write over uncommitted work", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    write(root, "packages/web/package.json", read(root, "packages/web/package.json") + "\n");
    expect(() => applyVersions(root, planVersions(root), DATE)).toThrow(
      /run the commit pass first/,
    );
  });

  it("writes without committing or tagging for CI", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "fix(web): a");
    applyVersions(root, planVersions(root), { ...DATE, commit: false });
    expect(read(root, "packages/web/package.json")).toContain('"version": "0.1.0"');
    expect(sh(root, "tag", "--list")).toBe("");
    expect(sh(root, "log", "-1", "--format=%s")).toBe("fix(web): a");
  });

  it("keeps a package's deno.json version in step and commits it", () => {
    const root = tempRepo();
    commit(
      root,
      "packages/web/deno.json",
      '{ "name": "@demo/web", "version": "0.0.0" }\n',
      "chore(web): deno",
    );
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    applyVersions(root, planVersions(root), DATE);
    expect(read(root, "packages/web/deno.json")).toContain('"version": "0.1.0"');
    expect(sh(root, "status", "--porcelain")).toBe("");
  });
});
