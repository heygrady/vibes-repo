import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import type { Host } from "../../src/links/host.ts";
import { linkPy } from "../../src/links/py.ts";
import { repo, ROOT_PYPROJECT } from "../fixtures.ts";

const ALPHA = "packages/alpha/pyproject.toml";
const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

/** A host package in a folder of its own; linkPy reads only its name and folder. */
function host(): Host {
  const root = repo({ "packages/rig-core/pyproject.toml": '[project]\nname = "rig-core"\n' });
  return {
    repo: root,
    dir: join(root, "packages/rig-core"),
    subdirectory: "packages/rig-core",
    folder: "rig-core",
    language: "py",
    name: "rig-core",
    private: false,
    publishes: false,
  };
}

describe("link keeps the comments in the pyprojects it edits", () => {
  it("changes only its own lines: the added dependency, the source, the root's dropped lines", () => {
    const alpha = `[project]\nname = "alpha"\ndependencies = [\n  # storage\n  "numpy>=2",  # arrays\n  "pillow"  # images\n]\n\n[tool.uv.sources]\nrig-core = { path = "../old", editable = true }  # local work\n`;
    const rootToml = ROOT_PYPROJECT.replace(
      'dependencies = ["alpha"]',
      'dependencies = [\n  "alpha",  # the member\n  "rig-core",  # moving\n]',
    ).replace(
      "alpha = { workspace = true }",
      'alpha = { workspace = true }\nrig-core = { path = "../old/rig-core", editable = true }',
    );
    const root = repo({ [ALPHA]: alpha, "pyproject.toml": rootToml });
    linkPy(root, host(), "packages/alpha");
    const got = read(root, ALPHA);
    for (const kept of ["  # storage\n", '  "numpy>=2",  # arrays\n', "# local work"])
      expect(got).toContain(kept);
    expect(got).toContain('  "pillow",  # images\n  "rig-core",\n]');
    expect(got.match(/^rig-core = /gm)).toHaveLength(1);
    expect(got).toMatch(/^rig-core = \{ path = "[^"]*", editable = true \}  # local work$/m);
    const top = read(root, "pyproject.toml");
    expect(top).toContain('  "alpha",  # the member\n]');
    expect(top).not.toContain("rig-core");
  });
});
