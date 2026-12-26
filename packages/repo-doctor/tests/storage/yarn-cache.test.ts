import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vite-plus/test";
import { yarnCacheFindings } from "../../src/storage/yarn-cache.ts";
import { tempDir } from "../temp.ts";

const PRIVATE = "enableGlobalCache: false\n";

function found(rc: string, ignored: string): readonly { message: string }[] {
  const repo = tempDir("repo-doctor-yarn-cache-");
  const files = { ".yarnrc.yml": rc, ".gitignore": ignored, ".yarn/cache/a.zip": "x" };
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, rel)), { recursive: true });
    writeFileSync(join(repo, rel), text);
  }
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["add", "-A"], { cwd: repo });
  return yarnCacheFindings(repo, () => 2 ** 30);
}

it("names a private yarn cache git does not hold, and the setting that makes it", () => {
  const [one, ...rest] = found(PRIVATE, ".yarn/cache\n");
  expect(rest).toEqual([]);
  expect(one?.message).toContain("take `enableGlobalCache: false` out of .yarnrc.yml");
});

it("says nothing about a committed cache, or the shared one", () => {
  expect(found(PRIVATE, "")).toEqual([]);
  expect(found("nodeLinker: node-modules\n", ".yarn/cache\n")).toEqual([]);
});
