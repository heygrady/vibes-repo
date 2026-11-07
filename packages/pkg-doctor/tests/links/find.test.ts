import { describe, expect, it } from "vite-plus/test";
import { findLinks, githubScopes } from "../../src/links/index.ts";
import { repo } from "../fixtures.ts";

const YARNRC = `nodeLinker: node-modules

npmScopes:
  heygrady:
    npmAlwaysAuth: true
    npmRegistryServer: "https://npm.pkg.github.com"
  other:
    npmRegistryServer: "https://registry.example.com"
`;

describe("findLinks", () => {
  it("reads the scopes .yarnrc.yml routes to GitHub Packages", () => {
    expect(githubScopes(repo({ ".yarnrc.yml": YARNRC }))).toEqual(["heygrady"]);
  });

  it("lists registry pins in those scopes and uv git sources, not third-party or workspace deps", () => {
    const root = repo({
      ".yarnrc.yml": YARNRC,
      "package.json": JSON.stringify({
        dependencies: {
          "@heygrady/rig-ts": "^0.2.0",
          "@other/x": "^1.0.0",
          "@heygrady/own": "workspace:*",
        },
      }),
      "pyproject.toml": `[tool.uv.sources]\nrig-core = { git = "ssh://git@github.com/heygrady/rig.git", tag = "rig-core@0.2.0", subdirectory = "packages/rig-core" }\nlocal = { workspace = true }\n`,
    });
    expect(
      findLinks(root).map((l) => `${l.language} ${l.state} ${l.name} ${l.tag ?? l.target}`),
    ).toEqual(["ts pinned @heygrady/rig-ts ^0.2.0", "py pinned rig-core rig-core@0.2.0"]);
  });

  it("leaves out the standing links into the standard's checkout", () => {
    const root = repo({
      ".yarnrc.yml": YARNRC,
      "package.json": JSON.stringify({
        resolutions: { "@heygrady/code-rules": "portal:/std/packages/code-rules" },
        devDependencies: { "@heygrady/code-rules": "*" },
      }),
    });
    expect(findLinks(root, "/std")).toEqual([]);
  });
});
