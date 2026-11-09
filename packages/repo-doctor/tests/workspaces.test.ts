import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  findWorkspaceDirs,
  isDenoOnly,
  manifestsOf,
  missingFolders,
  moduleName,
} from "../src/index.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "repo-doctor-ws-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(path: string, text: string): void {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
}

describe("findWorkspaceDirs", () => {
  it("finds every folder under apps, packages and tools, named from its manifest", () => {
    write("packages/ts/package.json", '{ "name": "@x/ts" }');
    write("packages/py/pyproject.toml", '[project]\nname = "py-thing"\n');
    write("tools/deno/deno.json", '{ "name": "@x/deno" }');
    mkdirSync(join(root, "apps/bare"), { recursive: true });
    mkdirSync(join(root, "packages/.hidden"), { recursive: true });
    write("packages/file.txt", "");
    expect(findWorkspaceDirs(root)).toEqual([
      {
        dir: "apps/bare",
        hasPackageJson: false,
        hasPyproject: false,
        hasDenoJson: false,
        name: undefined,
      },
      {
        dir: "packages/py",
        hasPackageJson: false,
        hasPyproject: true,
        hasDenoJson: false,
        name: "py-thing",
      },
      {
        dir: "packages/ts",
        hasPackageJson: true,
        hasPyproject: false,
        hasDenoJson: false,
        name: "@x/ts",
      },
      {
        dir: "tools/deno",
        hasPackageJson: false,
        hasPyproject: false,
        hasDenoJson: true,
        name: "@x/deno",
      },
    ]);
  });

  it("finds nothing in a repo with no workspace folders", () => {
    expect(findWorkspaceDirs(root)).toEqual([]);
  });
});

describe("the small helpers", () => {
  it("names a module, a Deno member, the manifests and the missing folders", () => {
    expect(moduleName("block-store.v2")).toBe("block_store_v2");
    const deno = { dir: "tools/d", hasPackageJson: false, hasPyproject: false, hasDenoJson: true };
    expect(isDenoOnly(deno)).toBe(true);
    expect(isDenoOnly({ ...deno, hasPackageJson: true })).toBe(false);
    expect(manifestsOf({ ...deno, hasPackageJson: true })).toEqual(["package.json", "deno.json"]);
    mkdirSync(join(root, "packages/here"), { recursive: true });
    expect(missingFolders(root, ["packages/here", "packages/typo"])).toEqual(["packages/typo"]);
  });
});
