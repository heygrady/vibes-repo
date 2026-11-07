import { describe, expect, it } from "vite-plus/test";
import { STANDARD_ROOT, checkCrossRepoLinks } from "../src/rules/index.ts";
import { tempRepo } from "./fixtures.ts";

const MANIFESTS = [
  "package.json",
  "pyproject.toml",
  "packages/a/package.json",
  "packages/b/pyproject.toml",
];

/** The findings for a repo with these files, as `<path> <key>`. */
function found(files: Record<string, string>): string[] {
  return checkCrossRepoLinks(tempRepo(files), MANIFESTS).map((v) => `${v.path} ${v.key}`);
}

describe("cross-repo-link", () => {
  it("warns and never fails", () => {
    const root = tempRepo({
      "package.json": JSON.stringify({ resolutions: { "@x/y": "portal:/elsewhere/y" } }),
    });
    expect(checkCrossRepoLinks(root, ["package.json"]).map((v) => v.severity)).toEqual(["warning"]);
  });

  it("lists a yarn link portal and a link: dependency that point outside the repo", () => {
    expect(
      found({
        "package.json": JSON.stringify({
          resolutions: { "@heygrady/rig-core": "portal:/elsewhere/rig/packages/rig-core" },
          devDependencies: { "@heygrady/rig-core": "^0.2.0" },
        }),
        "packages/a/package.json": JSON.stringify({
          dependencies: { "@x/y": "link:../../../other/packages/y" },
        }),
      }),
    ).toEqual(["package.json link @heygrady/rig-core", "packages/a/package.json link @x/y"]);
  });

  it("lists a uv path source outside the repo, editable or not", () => {
    expect(
      found({
        "packages/b/pyproject.toml": [
          "[project]",
          'name = "b"',
          'dependencies = ["rig-core"]',
          "",
          "[tool.uv.sources]",
          'rig-core = { path = "../../../data-labelling-skill/packages/rig-core", editable = true }',
          "inside = { workspace = true }",
          "",
        ].join("\n"),
      }),
    ).toEqual(["packages/b/pyproject.toml link rig-core"]);
  });

  it("passes links inside the repo, published versions and git sources", () => {
    expect(
      found({
        "package.json": JSON.stringify({
          resolutions: { "@demo/a": "portal:./packages/a" },
          dependencies: { "@heygrady/rig-core": "^0.2.0", "@demo/a": "workspace:*" },
        }),
        "pyproject.toml": [
          "[tool.uv.sources]",
          "b = { workspace = true }",
          'rig-core = { git = "ssh://git@github.com/heygrady/x.git", tag = "rig-core@0.2.0", subdirectory = "packages/rig-core" }',
          'local = { path = "packages/b", editable = true }',
          "",
        ].join("\n"),
      }),
    ).toEqual([]);
  });

  it("passes the standing links to the standard's own tools", () => {
    expect(
      found({
        "package.json": JSON.stringify({
          resolutions: { "@heygrady/code-rules": `portal:${STANDARD_ROOT}/packages/code-rules` },
        }),
      }),
    ).toEqual([]);
  });
});
