import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { externalDeps } from "../../src/deps/external.ts";
import { tempDir } from "../temp.ts";

function write(root: string, dir: string, json: object): void {
  mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, dir, "package.json"), JSON.stringify(json));
}

describe("externalDeps", () => {
  it("names the registry @heygrady deps, not the repo's own workspaces or workspace: ranges", () => {
    const root = tempDir("external-");
    write(root, "", { name: "root", private: true, workspaces: ["packages/*"] });
    write(root, "packages/x", {
      name: "@heygrady/x",
      dependencies: { "@heygrady/vibes-repo-skills": "^1.2.0", "@other/y": "^1.0.0" },
    });
    write(root, "packages/y", {
      name: "@heygrady/y",
      dependencies: { "@heygrady/x": "workspace:*" },
      devDependencies: { "@heygrady/repo-doctor": "^0.4.0", "@heygrady/z": "workspace:^" },
    });
    expect(externalDeps(root, "@heygrady")).toEqual([
      "@heygrady/repo-doctor",
      "@heygrady/vibes-repo-skills",
    ]);
  });

  it("is empty when every scoped dependency is a workspace", () => {
    const root = tempDir("external-");
    write(root, "", { name: "root", workspaces: ["packages/*"] });
    write(root, "packages/x", { name: "@heygrady/x" });
    write(root, "packages/y", { name: "@heygrady/y", dependencies: { "@heygrady/x": "*" } });
    expect(externalDeps(root, "@heygrady")).toEqual([]);
  });
});
