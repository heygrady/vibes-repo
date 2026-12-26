import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  applyBackupScope,
  backupScope,
  backupScopeFindings,
  type BackupRunner,
  excludeRebuilt,
  rebuiltFolders,
  scopeOf,
} from "../../src/storage/backup-scope.ts";
import { checkStorage } from "../../src/storage/check.ts";
import { tempDir } from "../temp.ts";

const TABLE = [
  "| Path | Designation | Record | Verified | Budget | Rebuild | Lease |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  "| `.local/store` | keep | this | | | | |",
  "| `.local/cache/*` | cache | | | | `yarn x` (free) | |",
  "| `.local/layers/*` | cache | | | | `yarn y` (free) | |",
  "| `.local/work/*` | family | | | | | |",
].join("\n");

function repo(files: Record<string, string>): string {
  const dir = tempDir("backup-scope-");
  const put = (p: string, c: string) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), c);
  };
  put("docs/storage.md", `${TABLE}\n`);
  for (const [p, c] of Object.entries(files)) put(p, c);
  return dir;
}

const scratch = JSON.stringify({ designation: "scratch", lease: { until: "2026-12-01" } });
const keep = JSON.stringify({ designation: "keep", record: "this" });

/** A fake tmutil: a set of excluded absolute paths. */
function fake(excluded: string[] = [], available = true): BackupRunner & { added: string[] } {
  const set = new Set(excluded);
  const added: string[] = [];
  return {
    available,
    added,
    excluded: (paths) => new Set(paths.filter((p) => set.has(p))),
    exclude: (paths) => {
      for (const p of paths) {
        set.add(p);
        added.push(p);
      }
    },
  };
}

const files = {
  ".local/store/blocks.sqlite": "x",
  ".local/cache/uv/f": "x",
  ".local/layers/a/f": "x",
  ".local/work/a/asset.json": scratch,
  ".local/work/b/asset.json": scratch,
  "node_modules/x": "x",
  "packages/p/.venv/f": "x",
  "packages/p/package.json": "{}",
  ".venv/f": "x",
};

describe("backup scope", () => {
  it("excludes caches, scratch, venvs and node_modules at the coarsest folder; keeps the store", () => {
    const dir = repo(files);
    const report = checkStorage(dir, { roots: [".local"], sizeOf: () => 0 });
    const scope = scopeOf(dir, report);
    expect(scope).toEqual([
      ".local/cache",
      ".local/layers",
      ".local/work",
      ".venv",
      "node_modules",
      "packages/p/.venv",
    ]);
    expect(scope).not.toContain(".local/store");
  });

  it("falls back to the members when a folder holds a keep", () => {
    const dir = repo({ ...files, ".local/work/c/asset.json": keep });
    const report = checkStorage(dir, { roots: [".local"], sizeOf: () => 0 });
    const scope = scopeOf(dir, report);
    expect(scope).toContain(".local/work/a");
    expect(scope).toContain(".local/work/b");
    expect(scope).not.toContain(".local/work");
    expect(scope).not.toContain(".local/work/c");
  });

  it("never excludes a folder that holds an undesignated path", () => {
    const scope = backupScope({
      assets: [{ path: ".local/cache/a", source: "table", designation: "cache" }],
      undesignated: [".local/cache/loose.txt"],
      exists: (p) => p.startsWith(".local/"),
    });
    expect(scope).toEqual([".local/cache/a"]);
  });

  it("a kept folder marked `backup: no` stays out, and does not hold its neighbours in", () => {
    const profile = JSON.stringify({ designation: "keep", record: "this", backup: false });
    const dir = repo({ ...files, ".local/work/profile/asset.json": profile });
    const report = checkStorage(dir, { roots: [".local"], sizeOf: () => 0 });
    expect(scopeOf(dir, report)).toContain(".local/work");
  });

  it("knows a tool's cache by its CACHEDIR.TAG, the declared fetch cache and a private yarn cache", () => {
    const dir = repo({
      "target/CACHEDIR.TAG": "",
      "src/main.rs": "",
      "packages/p/package.json": "{}",
      "packages/p/.ruff_cache/CACHEDIR.TAG": "",
      ".yarn/cache/a.zip": "",
      ".local/archive/f": "x",
      "storage/homes.json": JSON.stringify({ cache: { dir: ".local/archive" } }),
    });
    expect(rebuiltFolders(dir).toSorted()).toEqual([
      ".local/archive",
      ".yarn/cache",
      "packages/p/.ruff_cache",
      "target",
    ]);
  });

  it("covers a folder made anew, and says nothing when nothing was", () => {
    const dir = repo(files);
    const runner = fake([join(dir, "packages/p/.venv"), join(dir, "node_modules")]);
    expect(excludeRebuilt(dir, runner)).toEqual([".venv"]);
    expect(excludeRebuilt(dir, runner)).toEqual([]);
  });

  it("reports only what is not yet excluded, as warnings", () => {
    const dir = repo(files);
    const report = checkStorage(dir, { roots: [".local"], sizeOf: () => 0 });
    const runner = fake([join(dir, ".venv"), join(dir, ".local/cache")]);
    const found = backupScopeFindings(dir, report, runner);
    expect(found.map((f) => f.path)).not.toContain(".venv");
    expect(found.map((f) => f.path)).toContain(".local/layers");
    expect(found.every((f) => f.rule === "storage-backup-scope" && f.severity === "warning")).toBe(
      true,
    );
  });

  it("applies once and is idempotent", () => {
    const dir = repo(files);
    const runner = fake();
    const first = applyBackupScope(dir, runner, { roots: [".local"] });
    expect(first.length).toBeGreaterThan(0);
    expect(runner.added).toHaveLength(first.length);
    expect(applyBackupScope(dir, runner, { roots: [".local"] })).toEqual([]);
  });

  it("does nothing without a backup tool", () => {
    const dir = repo(files);
    const runner = fake([], false);
    const report = checkStorage(dir, { roots: [".local"], sizeOf: () => 0 });
    expect(backupScopeFindings(dir, report, runner)).toEqual([]);
    expect(applyBackupScope(dir, runner)).toEqual([]);
    expect(runner.added).toEqual([]);
  });
});
