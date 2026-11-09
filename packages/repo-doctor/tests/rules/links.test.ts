import { describe, expect, it } from "vite-plus/test";
import { checkLinks } from "../../src/rules/index.ts";
import { repo } from "../fixtures.ts";

describe("cross-repo-link", () => {
  it("warns once per linked package, never as an error, and leaves pins and standing links alone", () => {
    const root = repo({
      "package.json": JSON.stringify({
        resolutions: {
          "@heygrady/rig-ts": "portal:/elsewhere/rig/packages/rig-ts",
          "@heygrady/code-rules": "portal:/std/packages/code-rules",
        },
      }),
      "pyproject.toml":
        '[tool.uv.sources]\nrig-core = { path = "../rig/packages/rig-core", editable = true }\npinned = { git = "ssh://git@github.com/heygrady/rig.git", tag = "pinned@0.1.0" }\n',
    });
    expect(checkLinks(root, "/std").map((f) => `${f.severity} ${f.key}`)).toEqual([
      "warning link @heygrady/rig-ts",
      "warning link rig-core",
    ]);
  });
});
