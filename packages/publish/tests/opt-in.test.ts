import { rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { describePlan, planVersions, statusReport, versioning } from "../src/index.ts";
import { commit, tempRepo, write } from "./fixtures.ts";

const vibes = (strategy: string) =>
  JSON.stringify({
    kind: "library",
    visibility: "private",
    publish: { strategy },
    environments: { local: {} },
  });

/** The fixture's repo moved to the new layout: the opt-in in vibes.json, no changesets config. */
function migrated(strategy = "tags"): string {
  const root = tempRepo();
  rmSync(join(root, ".changeset/config.json"));
  write(root, "vibes.json", vibes(strategy));
  return root;
}

describe("the opt-in (vibes.json publish.strategy)", () => {
  it("versions with tags or registry, from git history alone", () => {
    const root = migrated();
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    expect(versioning(root)).toEqual({
      on: true,
      why: "vibes.json publish.strategy tags",
      warnings: [],
    });
    expect(planVersions(root).map(describePlan)).toEqual([
      "web 0.0.0 -> 0.1.0 (minor) from 1 commit(s) since the start",
    ]);
  });

  it("plans nothing with strategy none, and status says why", () => {
    const root = migrated("none");
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    expect(planVersions(root)).toEqual([]);
    expect(statusReport(root).text).toBe("versioning is off (vibes.json publish.strategy none)");
  });

  it("falls back to .changeset/config.json without a vibes.json, and says to move it", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    const v = versioning(root);
    expect(v.on).toBe(true);
    expect(v.warnings[0]).toMatch(/old opt-in: set vibes.json publish.strategy/);
    expect(planVersions(root)).toHaveLength(1);
  });

  it("is off with neither", () => {
    const root = tempRepo();
    rmSync(join(root, ".changeset/config.json"));
    expect(versioning(root).on).toBe(false);
  });

  it("warns on a leftover config's fixed, linked, ignore and pre mode, and on python/", () => {
    const root = migrated();
    write(
      root,
      ".changeset/config.json",
      JSON.stringify({ fixed: [["a", "b"]], linked: [], ignore: ["c"], access: "restricted" }),
    );
    write(root, ".changeset/pre.json", "{}");
    write(root, ".changeset/python/store.md", "---\nstore: patch\n---\n\nx\n");
    expect(versioning(root).warnings).toEqual([
      ".changeset/config.json sets fixed, ignore: vibes-publish does not honour them (every package versions on its own; ADR 0003)",
      ".changeset/pre.json: changesets pre mode is not supported; versions are plain x.y.z",
      ".changeset/python/ is the old layout: move override files up into .changeset/ (one flat folder for every language)",
    ]);
  });
});

describe("status", () => {
  it("names a counted commit whose header the strict check refuses now", () => {
    const root = migrated();
    const sha = commit(root, "packages/web/a.ts", "a", "feat:loose");
    const report = statusReport(root);
    expect(report.text).toBe("web 0.0.0 -> 0.1.0 (minor) from 1 commit(s) since the start");
    expect(report.warnings).toEqual([
      `${sha.slice(0, 7)} "feat:loose" (web) is counted as feat, but its header is not Conventional Commits 1.0`,
    ]);
  });

  it("writes Markdown for the PR (body or CI job summary)", () => {
    const root = migrated();
    commit(root, "packages/store/a.py", "a", "fix(store): a");
    expect(statusReport(root, { markdown: true }).text).toBe(
      [
        "### Pending versions",
        "",
        "What `vibes-publish` versions from git history once this merges (`vibes-publish status`; ADR 0003).",
        "",
        "- store 0.0.0 -> 0.1.0 (minor) from 1 commit(s) since the start",
        "",
      ].join("\n"),
    );
  });
});
