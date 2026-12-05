import { spawnSync } from "node:child_process";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { createWorkspace } from "../src/index.ts";
import { repo, ROOT_PACKAGE } from "./fixtures.ts";

/** vibes-repo's own packages/store, which the generated package depends on as a workspace member. */
const STORE = join(import.meta.dirname, "../../store");

const ROOT_PYPROJECT = `[project]
name = "demo"
version = "0.0.0"
requires-python = ">=3.12,<3.14"
dependencies = ["vibes-store"]

[tool.uv]
package = false

[tool.uv.workspace]
members = ["packages/store"]

[tool.uv.sources]
vibes-store = { workspace = true }

[dependency-groups]
dev = ["pytest>=8", "pyarrow>=21"]

[tool.pytest.ini_options]
addopts = ["--import-mode=importlib"]
`;

const uv = spawnSync("uv", ["--version"]).status === 0;

/**
 * Slow, because it needs `uv sync` (the network or uv's cache): the generated store passes its own
 * tests on day one. The toy dataset is written as a version, the catalog conforms, a bad write and
 * an unknown schema version are refused, the reader returns only what is asked, the boundary test
 * runs, and the CLI commands exit 0, 1 and 2.
 */
describe.skipIf(!uv)("a generated py-store, end to end", () => {
  it("installs and passes its own tests", () => {
    const root = repo({ "package.json": ROOT_PACKAGE, "pyproject.toml": ROOT_PYPROJECT });
    cpSync(STORE, join(root, "packages/store"), {
      recursive: true,
      filter: (path) => !path.includes("__pycache__") && !path.includes("/tests"),
    });
    createWorkspace(root, "py-store", "packages/toy-store", "Toy readings.");
    const { VIRTUAL_ENV: _active, ...env } = process.env; // never the caller's venv
    const sync = spawnSync("uv", ["sync", "--quiet"], { cwd: root, env, encoding: "utf8" });
    expect(sync.status === 0 ? "" : sync.stderr).toBe("");
    const test = spawnSync("uv", ["run", "pytest", "packages/toy-store", "-q"], {
      cwd: root,
      env,
      encoding: "utf8",
    });
    expect(test.status === 0 ? "" : test.stdout + test.stderr).toBe("");
    expect(test.stdout).toMatch(/\d+ passed/);
    expect(test.stdout).not.toMatch(/failed|error/i);
  }, 300_000);
});
