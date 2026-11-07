import { describe, expect, it } from "vite-plus/test";
import { checkBucketNames, checkSingleModuleFolders } from "../src/rules/index.ts";
import { file, pyWorkspace, workspace } from "./fixtures.ts";

const ws = workspace("packages/feeds");
const py = pyWorkspace("packages/feeds");

describe("bucket-name", () => {
  it("flags container names once per folder or file", () => {
    const found = checkBucketNames([
      file(ws, "src/utils/a.ts"),
      file(ws, "src/utils/b.ts"),
      file(ws, "src/helpers.ts"),
      file(py, "src/demo_feeds/common.py"),
      file(ws, "src/scoring/lexicon.ts"),
    ]);
    expect(found.map((v) => v.path)).toEqual([
      "packages/feeds/src/utils",
      "packages/feeds/src/helpers.ts",
      "packages/feeds/src/demo_feeds/common.py",
    ]);
  });
});

describe("single-module-folder", () => {
  it("flags a folder that wraps one module in an index", () => {
    const found = checkSingleModuleFolders([
      file(ws, "src/index.ts"),
      file(ws, "src/devices/index.ts"),
      file(ws, "src/devices/webgpu.ts"),
    ]);
    expect(found.map((v) => v.path)).toEqual(["packages/feeds/src/devices"]);
  });

  it("allows package roots, folders with several modules, and folders with subfolders", () => {
    const found = checkSingleModuleFolders([
      file(ws, "src/index.ts"),
      file(ws, "src/feeds.ts"),
      file(ws, "src/transfer/index.ts"),
      file(ws, "src/transfer/p2g.ts"),
      file(ws, "src/transfer/g2p.ts"),
      file(ws, "src/scoring/index.ts"),
      file(ws, "src/scoring/score.ts"),
      file(ws, "src/scoring/lexicons/finance.ts"),
      file(py, "src/demo_feeds/__init__.py"),
      file(py, "src/demo_feeds/items.py"),
    ]);
    expect(found).toEqual([]);
  });

  it("allows a CLI's commands/ with its first command (the route table's target)", () => {
    const found = checkSingleModuleFolders([
      file(py, "src/demo_feeds/commands/__init__.py"),
      file(py, "src/demo_feeds/commands/hello.py"),
    ]);
    expect(found).toEqual([]);
  });
});
