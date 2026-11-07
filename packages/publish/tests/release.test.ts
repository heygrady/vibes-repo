import { describe, expect, it } from "vite-plus/test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { release, releaseOptions } from "../src/index.ts";
import { commit, NODE_MANIFEST, sh, tempRepo } from "./fixtures.ts";

describe("the release step", () => {
  it("tags an untagged version on the commit that set it, once", () => {
    const root = tempRepo();
    const set = commit(
      root,
      "packages/web/package.json",
      NODE_MANIFEST.replace("0.0.0", "0.2.0"),
      "chore(version): web@0.2.0",
    );
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    expect(release(root)).toEqual([`tagged web@0.2.0 at ${set.slice(0, 7)}`]);
    expect(sh(root, "rev-list", "-n1", "web@0.2.0")).toBe(set);
    expect(release(root)).toEqual(["nothing to release: every version is tagged"]);
  });

  it("pushes by the repo's vibes.json unless --push or --no-push says otherwise", () => {
    const root = tempRepo();
    expect(releaseOptions(root)).toEqual({ push: false, remote: undefined });
    writeFileSync(
      join(root, "vibes.json"),
      JSON.stringify({
        kind: "workbench",
        visibility: "private",
        publish: { strategy: "tags", push: true, remote: "backup" },
        environments: { local: {} },
      }),
    );
    expect(releaseOptions(root)).toEqual({ push: true, remote: "backup" });
    expect(releaseOptions(root, false)).toEqual({ push: false, remote: "backup" });
  });
});
