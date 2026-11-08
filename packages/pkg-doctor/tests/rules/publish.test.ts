import { describe, expect, it } from "vite-plus/test";
import { checkPublish } from "../../src/rules/publish.ts";
import type { WorkspaceDir } from "../../src/workspaces.ts";
import { repo } from "../fixtures.ts";

const dir = (path: string): WorkspaceDir => ({
  dir: path,
  hasPackageJson: true,
  hasPyproject: false,
});

const LIBRARY = {
  name: "@demo/lib",
  publishConfig: { access: "restricted" },
  scripts: { build: "vp pack" },
};

const keys = (path: string, pkg: object, strategy: string | null = "registry") =>
  checkPublish(
    repo({ [`${path}/package.json`]: JSON.stringify(pkg) }),
    dir(path),
    strategy ?? undefined,
  ).map((f) => f.key);

describe("checkPublish", () => {
  it("is quiet for a library that is built and configured for the registry", () => {
    expect(keys("packages/lib", LIBRARY)).toEqual([]);
  });

  it("warns on a private library, and on a missing publishConfig or build script", () => {
    expect(keys("tools/x", { name: "x", private: true })).toEqual([
      "private",
      "publishConfig",
      "build",
    ]);
    expect(keys("packages/lib", { ...LIBRARY, scripts: {} })).toEqual(["build"]);
  });

  it("wants an app private, and asks nothing else of it", () => {
    expect(keys("apps/site", { name: "site" })).toEqual(["app-private"]);
    expect(keys("apps/site", { name: "site", private: true })).toEqual([]);
  });

  it("only warns, and only for repos that publish to a registry", () => {
    const found = checkPublish(
      repo({ "packages/lib/package.json": '{"private":true}' }),
      dir("packages/lib"),
      "registry",
    );
    expect(found.every((f) => f.severity === "warning" && f.rule === "publish")).toBe(true);
    expect(keys("packages/lib", { private: true }, "tags")).toEqual([]);
    expect(keys("packages/lib", { private: true }, null)).toEqual([]);
  });

  it("leaves Python members to their tag", () => {
    const py = { dir: "packages/py", hasPackageJson: false, hasPyproject: true };
    expect(checkPublish(repo({}), py, "registry")).toEqual([]);
  });
});
