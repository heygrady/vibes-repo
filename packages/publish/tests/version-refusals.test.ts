import { describe, expect, it } from "vite-plus/test";
import { applyVersions, planVersions } from "../src/index.ts";
import { commit, sh, tempRepo, write } from "./fixtures.ts";

const DATE = { date: "2026-11-06" };

/** A second workspace whose folder is also named `web`, under apps/. */
function twinWeb(root: string) {
  write(root, "apps/web/package.json", `{ "name": "@demo/web-app", "version": "0.0.0" }\n`);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: app");
}

describe("the version step plans every tag before it commits", () => {
  it("refuses two workspaces with one folder name, naming both, and commits nothing", () => {
    const root = tempRepo();
    twinWeb(root);
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    commit(root, "packages/store/s.py", "s", "fix(store): s");
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => applyVersions(root, planVersions(root), DATE)).toThrow(
      /folder name web is shared by apps\/web, packages\/web/,
    );
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
    expect(sh(root, "tag", "--list")).toBe("");
  });

  it("names every tag that already exists, before any commit", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    commit(root, "packages/store/s.py", "s", "feat(store): s");
    sh(root, "tag", "web@0.1.0");
    sh(root, "tag", "store@0.1.0");
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => applyVersions(root, planVersions(root), DATE)).toThrow(
      /tags already exist: store@0\.1\.0, web@0\.1\.0/,
    );
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
  });

  it("resumes cleanly: a package already versioned drops out of the next plan", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    commit(root, "packages/store/s.py", "s", "fix(store): s");
    const plan = planVersions(root);
    applyVersions(root, plan.slice(0, 1), DATE); // as if it stopped after the first package
    expect(planVersions(root).map((v) => v.pkg.folder)).toEqual(
      plan.slice(1).map((v) => v.pkg.folder),
    );
  });
});
