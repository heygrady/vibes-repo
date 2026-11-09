import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  dropMembers,
  registerBin,
  registerPython,
  stringArray,
  tableKeys,
  unregisterPython,
} from "../src/index.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "repo-doctor-reg-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const pyproject = () => readFileSync(join(root, "pyproject.toml"), "utf8");

describe("Python registration", () => {
  it("adds the member, root dependency and source, and takes them away again", () => {
    writeFileSync(
      join(root, "pyproject.toml"),
      '[project]\nname = "root"\ndependencies = []\n\n[tool.uv.workspace]\nmembers = []\n\n[tool.uv.sources]\n',
    );
    registerPython(root, "packages/py", "py-thing");
    expect(stringArray(pyproject(), "tool.uv.workspace", "members")?.items).toEqual([
      "packages/py",
    ]);
    expect(stringArray(pyproject(), "project", "dependencies")?.items).toEqual(["py-thing"]);
    expect(tableKeys(pyproject(), "tool.uv.sources")).toEqual(["py-thing"]);
    unregisterPython(root, "packages/py", "py-thing");
    expect(stringArray(pyproject(), "tool.uv.workspace", "members")?.items).toEqual([]);
    expect(stringArray(pyproject(), "project", "dependencies")?.items).toEqual([]);
    expect(tableKeys(pyproject(), "tool.uv.sources")).toEqual([]);
  });

  it("writes no [project] into a virtual root", () => {
    writeFileSync(join(root, "pyproject.toml"), "[tool.uv.workspace]\nmembers = []\n");
    registerPython(root, "packages/py", "py-thing");
    expect(pyproject()).not.toContain("[project]");
    expect(stringArray(pyproject(), "tool.uv.workspace", "members")?.items).toEqual([
      "packages/py",
    ]);
  });

  it("drops stale members", () => {
    writeFileSync(
      join(root, "pyproject.toml"),
      '[tool.uv.workspace]\nmembers = ["packages/a", "packages/gone"]\n',
    );
    dropMembers(root, ["packages/gone"]);
    expect(stringArray(pyproject(), "tool.uv.workspace", "members")?.items).toEqual(["packages/a"]);
  });
});

describe("registerBin", () => {
  it("makes the bin runnable from the root, devDependencies sorted", () => {
    writeFileSync(join(root, "package.json"), '{ "devDependencies": { "zed": "1" } }');
    registerBin(root, "@x/tool");
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(Object.entries(pkg.devDependencies)).toEqual([
      ["@x/tool", "workspace:*"],
      ["zed", "1"],
    ]);
  });
});
