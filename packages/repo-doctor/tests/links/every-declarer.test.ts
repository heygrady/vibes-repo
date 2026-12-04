import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { findLinks, link, pinLatest, pinNamed } from "../../src/links/index.ts";
import { repo, ROOT_PACKAGE } from "../fixtures.ts";
import { git, host, read, REMOTE } from "./hosts.ts";
import { tempDir } from "../temp.ts";
import { symlinkSync, writeFileSync } from "node:fs";

/** Four workspaces declare rig-core in four layouts; each has its own idea of where the source sits. */
const WORKSPACES: Record<string, string> = {
  "packages/a/pyproject.toml": `[project]\nname = "a"\ndependencies = ["rig-core>=0.1"]\n\n[tool.uv.sources]\nrig-core = { git = "${REMOTE}", tag = "rig-core@0.1.0", subdirectory = "packages/rig-core" }\n`,
  "packages/b/pyproject.toml": `[project]\nname = "b"\ndependencies = []\n\n[project.optional-dependencies]\nrig = ["rig-core"]\n\n[tool.uv.sources]\n"rig-core" = { git = "${REMOTE}", tag = "rig-core@0.1.0", subdirectory = "packages/rig-core" } # pinned\n`,
  "packages/c/pyproject.toml": `[project]\nname = "c"\ndependencies = ["other"]\n\n[dependency-groups]\ndev = ["rig-core"]\n\n[tool.uv.sources]\nother = { workspace = true }\nrig-core = { git = "${REMOTE}", tag = "rig-core@0.1.0", subdirectory = "packages/rig-core" }\n\n[tool.ruff]\nline-length = 100\n`,
  "packages/d/pyproject.toml": `[project]\nname = "d"\ndependencies = ["rig-core"]\n`,
};

const consumerRepo = () =>
  repo({
    "package.json": ROOT_PACKAGE,
    "pyproject.toml": `[project]\nname = "root"\nversion = "0"\n\n[tool.uv.workspace]\nmembers = ["packages/*"]\n\n[tool.uv.sources]\nrig-core = { git = "${REMOTE}", tag = "rig-core@0.1.0", subdirectory = "packages/rig-core" }\n`,
    ...WORKSPACES,
  });

const tags = (root: string) =>
  ["a", "b", "c", "d"].map(
    (m) => /rig-core@\d+\.\d+\.\d+/.exec(read(root, `packages/${m}/pyproject.toml`))?.[0],
  );

/** Member d declares it but takes the root source, so it holds no tag of its own. */
const WANT = (tag: string) => [tag, tag, tag, undefined];

describe("every workspace that declares a package", () => {
  it("pin --tag moves all four layouts", () => {
    const root = consumerRepo();
    const done = pinNamed(root, "rig-core", { tag: "rig-core@0.2.0" }, tempDir("no-projects-"));
    expect(typeof done).not.toBe("string");
    expect(tags(root)).toEqual(["rig-core@0.2.0", "rig-core@0.2.0", "rig-core@0.2.0", undefined]);
    expect(read(root, "pyproject.toml")).toContain("rig-core@0.2.0");
    expect(read(root, "packages/b/pyproject.toml")).toContain("# pinned");
  });

  it("link rewrites every declaring workspace and the shared root source", () => {
    const root = consumerRepo();
    const from = host({ remote: REMOTE });
    expect(typeof link(root, join(from, "packages/rig-core"))).not.toBe("string");
    for (const m of ["a", "b", "c"])
      expect(read(root, `packages/${m}/pyproject.toml`)).toContain("editable = true");
    expect(findLinks(root).filter((l) => l.state === "linked").length).toBeGreaterThanOrEqual(3);
    expect(read(root, "packages/d/pyproject.toml")).not.toContain("git =");
  });

  it("pin --latest sees a tag published after the pin, in every declaring workspace", () => {
    const dir = tempDir("projects-");
    const from = host({ remote: REMOTE });
    symlinkSync(from, join(dir, "rig"));
    const root = consumerRepo();
    expect(pinLatest(root, dir, tempDir("no-standard-"))).not.toEqual([]);
    expect(tags(root)).toEqual(WANT("rig-core@0.2.0"));
    // a newly published tag
    writeFileSync(
      join(from, "packages/rig-core/pyproject.toml"),
      '[project]\nname = "rig-core"\nversion = "0.3.0"\n',
    );
    git(from, "add", ".");
    git(from, "commit", "-q", "-m", "three");
    git(from, "tag", "-a", "rig-core@0.3.0", "-m", "x");
    const again = pinLatest(root, dir, tempDir("no-standard-"));
    expect(typeof again).not.toBe("string");
    expect(tags(root)).toEqual(WANT("rig-core@0.3.0"));
  });
});
