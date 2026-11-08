import { describe, expect, it } from "vite-plus/test";
import { homedir } from "node:os";
import { join } from "node:path";
import { findLinks, findStandardRoot, githubScopes } from "../../src/links/index.ts";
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

  it("lists the standing links with includeStanding, but never links inside the repo itself", () => {
    const root = repo({
      ".yarnrc.yml": YARNRC,
      "package.json": JSON.stringify({
        resolutions: { "@heygrady/code-rules": "portal:/std/packages/code-rules" },
        devDependencies: { "@heygrady/code-rules": "*" },
      }),
    });
    expect(
      findLinks(root, "/std", { includeStanding: true }).map((l) => `${l.state} ${l.name}`),
    ).toEqual(["linked @heygrady/code-rules"]);
    // vibes-repo itself: its own tools sit inside the root, so they are not links.
    const own = repo({
      "package.json": JSON.stringify({ resolutions: { "@heygrady/x": "portal:packages/x" } }),
    });
    expect(findLinks(own, "/std", { includeStanding: true })).toEqual([]);
  });

  it("never lists the standard's own tools pinned from GitHub Packages", () => {
    const root = repo({
      ".yarnrc.yml": YARNRC,
      "package.json": JSON.stringify({ devDependencies: { "@heygrady/code-rules": "^0.1.0" } }),
    });
    expect(findLinks(root, "/std")).toEqual([]);
  });
});

describe("findStandardRoot", () => {
  it("finds the vibes-repo checkout above a module, or falls back to ~/projects/vibes-repo", () => {
    const std = repo({ "package.json": JSON.stringify({ name: "@heygrady/vibes-repo" }) });
    expect(findStandardRoot(join(std, "packages/pkg-doctor/dist"))).toBe(std);
    const elsewhere = repo({ "package.json": JSON.stringify({ name: "consumer" }) });
    expect(findStandardRoot(join(elsewhere, "node_modules/@heygrady/pkg-doctor/dist"))).toBe(
      join(homedir(), "projects/vibes-repo"),
    );
  });
});
